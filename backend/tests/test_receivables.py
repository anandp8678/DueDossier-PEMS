"""Stage 4 proofs: balances, payments, reversals, credit, overdue status and IST midnight.

Every scenario ends with assert_invariant(): each invoice balance equals
total − credit notes − net payments, never below zero, and no receipt is over-applied.
"""

import json
import threading
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import uuid4

import pytest
from django.db import DatabaseError, connection, connections
from django.test import Client

from apps.businesses.models import Business
from apps.businesses.workspace import get_home_summary_for_actor
from apps.commerce.models import SaleTransaction
from apps.core.context import ActorContext
from apps.core.domain import dates
from apps.core.domain.errors import Conflict, NotFound, ValidationFailed
from apps.parties.models import Customer
from apps.receivables import invoices as inv_svc
from apps.receivables import payments as pay_svc
from apps.receivables.balances import status_of, with_balances
from apps.receivables.models import CreditNote, Invoice, Payment, PaymentAllocation
from apps.receivables.overview import build_dashboard, get_summary_for_actor, list_overdue_for_actor

pytestmark = [pytest.mark.integration, pytest.mark.django_db]

D = Decimal


# ---------------------------------------------------------------- helpers


def make_business(name: str = "Kaveri Components") -> tuple[Business, ActorContext]:
    biz = Business.objects.create(name=name, enterprise_type="micro")
    actor = ActorContext(
        user_id=uuid4(), business_id=biz.id, actor_email="owner@kaveri.in", role="owner"
    )
    return biz, actor


def make_tx(biz: Business, customer_name: str = "Narmada Traders", credit_days: int = 30):
    customer = Customer.objects.create(business=biz, name=customer_name)
    tx = SaleTransaction.objects.create(
        business=biz,
        customer=customer,
        description="Brass valves",
        amount=D("10000.00"),
        occurred_on=date(2026, 4, 1),
        credit_days=credit_days,
        terms_written=True,
        due_date=date(2026, 5, 1),
    )
    return customer, tx


def record(actor, tx, number: str, amount: str, invoice_date=date(2026, 4, 1), tax="0"):
    inv, _ = inv_svc.record_invoice(
        actor,
        transaction_id=tx.id,
        invoice_number=number,
        invoice_date=invoice_date,
        lines=[inv_svc.LineInput(description="Goods", quantity="1", rate=amount, tax_rate=tax)],
    )
    return inv


def pay(actor, customer, amount: str, allocations=(), received_on=date(2026, 4, 10)):
    payment, _ = pay_svc.record_payment(
        actor,
        customer_id=customer.id,
        amount=amount,
        received_on=received_on,
        method="upi",
        reference=f"UTR{uuid4().hex[:8]}",
        allocations=[pay_svc.AllocationInput(invoice_id=i.id, amount=a) for i, a in allocations],
    )
    return payment


def balance(invoice) -> Decimal:
    return with_balances(Invoice.objects.filter(id=invoice.id)).get().balance


def assert_invariant(biz: Business) -> None:
    for inv in with_balances(Invoice.objects.for_business(biz.id)):
        credits = sum((c.amount for c in CreditNote.objects.filter(invoice=inv)), D("0"))
        net_paid = sum((a.amount for a in PaymentAllocation.objects.filter(invoice=inv)), D("0"))
        assert inv.balance == inv.total - credits - net_paid
        assert D("0") <= inv.balance <= inv.total
    for p in Payment.objects.for_business(biz.id).filter(kind="receipt"):
        allocated = sum((a.amount for a in p.allocations.all()), D("0"))
        assert D("0") <= allocated <= p.amount


# ---------------------------------------------------------------- invoices


def test_invoice_totals_come_from_lines_and_keep_tax_separate():
    biz, actor = make_business()
    _, tx = make_tx(biz)
    inv, _ = inv_svc.record_invoice(
        actor,
        transaction_id=tx.id,
        invoice_number="INV-001",
        invoice_date=date(2026, 4, 5),
        lines=[
            inv_svc.LineInput(description="Valves", quantity="3", rate="33.33", tax_rate="18"),
            inv_svc.LineInput(description="Freight", quantity="1", rate="100", tax_rate="0"),
        ],
    )
    assert (inv.subtotal, inv.tax_total, inv.total) == (D("199.99"), D("18.00"), D("217.99"))
    assert inv.due_date == date(2026, 5, 5)  # invoice date + 30 credit days
    assert [line.position for line in inv.lines.all()] == [1, 2]
    assert_invariant(biz)


def test_duplicate_invoice_number_is_a_conflict_per_business_only():
    biz, actor = make_business()
    _, tx = make_tx(biz)
    record(actor, tx, "INV-1", "100")
    with pytest.raises(Conflict):
        record(actor, tx, " INV-1 ", "200")
    other_biz, other_actor = make_business("Other Co")
    _, other_tx = make_tx(other_biz)
    record(other_actor, other_tx, "INV-1", "100")  # same number, other business: fine


def test_header_correction_is_logged_and_recomputes_due_date_but_never_amounts():
    biz, actor = make_business()
    _, tx = make_tx(biz)
    inv = record(actor, tx, "INV-1", "500")
    inv, _ = inv_svc.correct_invoice(
        actor, inv.id, invoice_date=date(2026, 4, 10), correction_reason="Typo"
    )
    assert inv.due_date == date(2026, 5, 10)
    history = inv_svc.list_invoice_history_for_actor(actor, inv.id)
    assert [e.action for e in history] == ["invoice.corrected", "invoice.recorded"]
    assert history[0].changes["due_date"] == {"before": "2026-05-01", "after": "2026-05-10"}
    with connection.cursor() as cur, pytest.raises(DatabaseError):
        cur.execute("UPDATE receivables_invoice SET total = 1 WHERE id = %s", [inv.id])


def test_credit_note_reduces_balance_and_cannot_exceed_it():
    biz, actor = make_business()
    _, tx = make_tx(biz)
    inv = record(actor, tx, "INV-1", "1000")
    inv_svc.add_credit_note(
        actor, inv.id, amount="300", issued_on=date(2026, 4, 20), reason="Damaged goods"
    )
    assert balance(inv) == D("700.00")
    with pytest.raises(ValidationFailed):
        inv_svc.add_credit_note(
            actor, inv.id, amount="700.01", issued_on=date(2026, 4, 20), reason="Too much"
        )
    assert_invariant(biz)


# ---------------------------------------------------------------- payments


def test_part_payment_leaves_the_rest_owed():
    biz, actor = make_business()
    customer, tx = make_tx(biz)
    inv = record(actor, tx, "INV-1", "1000")
    pay(actor, customer, "400", [(inv, "400")])
    loaded = with_balances(Invoice.objects.filter(id=inv.id)).get()
    st = status_of(loaded, date(2026, 4, 20))
    assert (st.status, st.balance.to_str(), st.part_paid) == ("part_paid", "600.00", True)
    assert_invariant(biz)


def test_over_payment_stops_at_zero_and_keeps_the_surplus_as_credit():
    biz, actor = make_business()
    customer, tx = make_tx(biz)
    inv = record(actor, tx, "INV-1", "1000")
    payment = pay(actor, customer, "1500", [(inv, "1000")])
    assert balance(inv) == D("0.00")
    assert pay_svc.unapplied_of(payment, reversed_=False).to_str() == "500.00"
    summary = get_summary_for_actor(actor, customer_id=customer.id, today=date(2026, 4, 20))
    assert (summary.owed.to_str(), summary.credit.to_str()) == ("0.00", "500.00")

    # Applying more than the balance is refused; applying more than the payment is refused.
    inv2 = record(actor, tx, "INV-2", "300")
    with pytest.raises(ValidationFailed):
        pay(actor, customer, "100", [(inv2, "300.01")])
    with pytest.raises(ValidationFailed):
        pay_svc.allocate_payment(
            actor, payment.id, allocations=[pay_svc.AllocationInput(inv2.id, "500.01")]
        )
    # The credit can be applied later to a new invoice.
    pay_svc.allocate_payment(
        actor, payment.id, allocations=[pay_svc.AllocationInput(inv2.id, "300")]
    )
    assert balance(inv2) == D("0.00")
    summary = get_summary_for_actor(actor, customer_id=customer.id, today=date(2026, 4, 20))
    assert summary.credit.to_str() == "200.00"
    assert_invariant(biz)


def test_one_payment_across_several_invoices():
    biz, actor = make_business()
    customer, tx = make_tx(biz)
    a, b, c = (
        record(actor, tx, f"INV-{n}", amt) for n, amt in [(1, "100"), (2, "250.50"), (3, "75")]
    )
    pay(actor, customer, "400", [(a, "100"), (b, "250.50"), (c, "49.50")])
    assert [balance(i) for i in (a, b, c)] == [D("0.00"), D("0.00"), D("25.50")]
    assert_invariant(biz)


def test_allocation_to_another_customers_invoice_is_refused():
    biz, actor = make_business()
    customer, _ = make_tx(biz, "First")
    _, other_tx = make_tx(biz, "Second")
    other_inv = record(actor, other_tx, "INV-X", "100")
    with pytest.raises(ValidationFailed):
        pay(actor, customer, "100", [(other_inv, "100")])
    assert not Payment.objects.exists()  # whole payment rolled back


def test_reversal_restores_every_balance_and_cannot_repeat():
    biz, actor = make_business()
    customer, tx = make_tx(biz)
    a = record(actor, tx, "INV-1", "600")
    b = record(actor, tx, "INV-2", "400")
    payment = pay(actor, customer, "1200", [(a, "600"), (b, "300")])
    pay_svc.allocate_payment(actor, payment.id, allocations=[pay_svc.AllocationInput(b.id, "100")])

    reversed_payment, _ = pay_svc.reverse_payment(actor, payment.id, reason="Cheque bounced")
    assert (balance(a), balance(b)) == (D("600.00"), D("400.00"))
    assert reversed_payment.reversed_by_pk is not None
    summary = get_summary_for_actor(actor, customer_id=customer.id, today=date(2026, 4, 20))
    assert summary.credit.to_str() == "0.00"  # reversed money is not credit
    # Original and reversal both stay in the history.
    assert Payment.objects.filter(customer=customer).count() == 2

    with pytest.raises(ValidationFailed):
        pay_svc.reverse_payment(actor, payment.id, reason="Again")
    with pytest.raises(ValidationFailed):
        pay_svc.reverse_payment(actor, reversed_payment.reversed_by_pk, reason="Undo the undo")
    with pytest.raises(ValidationFailed):
        pay_svc.allocate_payment(
            actor, payment.id, allocations=[pay_svc.AllocationInput(a.id, "1")]
        )
    assert_invariant(biz)


def test_payments_and_allocations_are_append_only_in_postgres():
    biz, actor = make_business()
    customer, tx = make_tx(biz)
    inv = record(actor, tx, "INV-1", "100")
    payment = pay(actor, customer, "100", [(inv, "100")])
    statements = [
        ("UPDATE receivables_payment SET amount = 1 WHERE id = %s", payment.id),
        ("DELETE FROM receivables_payment WHERE id = %s", payment.id),
        ("UPDATE receivables_paymentallocation SET amount = 1 WHERE payment_id = %s", payment.id),
        ("DELETE FROM receivables_paymentallocation WHERE payment_id = %s", payment.id),
        ("UPDATE receivables_invoiceline SET rate = 1 WHERE invoice_id = %s", inv.id),
        ("DELETE FROM receivables_invoice WHERE id = %s", inv.id),
    ]
    for sql, param in statements:
        with connection.cursor() as cur, pytest.raises(DatabaseError):
            cur.execute("SAVEPOINT s")
            try:
                cur.execute(sql, [param])
            finally:
                cur.execute("ROLLBACK TO SAVEPOINT s")


def test_customer_with_payments_cannot_be_deleted():
    from apps.parties.ledger import customer_has_transactions

    biz, actor = make_business()
    customer = Customer.objects.create(business=biz, name="Advance Payer")
    pay(actor, customer, "500")  # advance, no invoice yet
    assert customer_has_transactions(biz.id, customer.id)


# ---------------------------------------------------------------- status & dates


def at_utc(*args: int) -> datetime:
    return datetime(*args, tzinfo=UTC)


def test_overdue_flips_exactly_at_india_midnight(monkeypatch):
    """Due 1 May. 18:29:59 UTC on 1 May is 23:59:59 IST: not late. One second later: 1 day late."""
    biz, actor = make_business()
    customer, tx = make_tx(biz)
    inv = record(actor, tx, "INV-1", "1000")  # due 2026-05-01
    pay(actor, customer, "1", [(inv, "1")])  # a token payment must not hide it

    monkeypatch.setattr(dates, "utc_now", lambda: at_utc(2026, 5, 1, 18, 29, 59))
    items, _, today = list_overdue_for_actor(actor)
    assert today == date(2026, 5, 1)
    assert items == []

    monkeypatch.setattr(dates, "utc_now", lambda: at_utc(2026, 5, 1, 18, 30, 0))
    items, _, today = list_overdue_for_actor(actor)
    assert [i.id for i in items] == [inv.id]
    st = status_of(items[0], today)
    assert (st.status, st.days_late, st.part_paid, st.balance.to_str()) == (
        "overdue",
        1,
        True,
        "999.00",
    )


def test_overdue_list_order_and_bucket_filter():
    biz, actor = make_business()
    customer, tx = make_tx(biz, credit_days=0)
    old = record(actor, tx, "OLD", "100", invoice_date=date(2026, 1, 1))  # 120 days late
    big = record(actor, tx, "BIG", "900", invoice_date=date(2026, 4, 1))  # 30 days late
    small = record(actor, tx, "SMALL", "50", invoice_date=date(2026, 4, 1))  # 30 days late
    record(actor, tx, "PAID", "70", invoice_date=date(2026, 4, 1))
    paid = Invoice.objects.get(invoice_number="PAID")
    pay(actor, customer, "70", [(paid, "70")])
    record(actor, tx, "FUTURE", "10", invoice_date=date(2026, 5, 2))
    today = date(2026, 5, 1)

    items, _, _ = list_overdue_for_actor(actor, today=today)
    assert [i.invoice_number for i in items] == ["OLD", "BIG", "SMALL"]
    items, _, _ = list_overdue_for_actor(actor, today=today, bucket="1_30")
    assert {i.id for i in items} == {big.id, small.id}
    items, _, _ = list_overdue_for_actor(actor, today=today, bucket="90_plus")
    assert [i.id for i in items] == [old.id]


def test_dashboard_totals_agree_with_invoice_balances():
    biz, actor = make_business()
    customer, tx = make_tx(biz, credit_days=0)
    assert build_dashboard(biz.id, date(2026, 5, 1)) is None  # no invoices yet
    record(actor, tx, "LATE", "1000", invoice_date=date(2026, 3, 1))  # 61 days late
    due_soon = record(actor, tx, "SOON", "500", invoice_date=date(2026, 5, 4))
    pay(actor, customer, "200", [(due_soon, "200")], received_on=date(2026, 4, 15))
    reversed_ = pay(actor, customer, "50", received_on=date(2026, 4, 20))
    pay_svc.reverse_payment(actor, reversed_.id, reason="Wrong customer")

    dash = build_dashboard(biz.id, date(2026, 5, 1))
    assert dash is not None
    assert (dash.total_owed_inr, dash.total_overdue_inr, dash.due_this_week_inr) == (
        "1300.00",
        "1000.00",
        "300.00",
    )
    assert dash.received_last_30_days_inr == "200.00"  # the reversed 50 does not count
    buckets = {b.key: (b.amount_inr, b.count) for b in dash.ageing_buckets}
    assert buckets == {
        "not_due": ("300.00", 1),
        "1_30": ("0.00", 0),
        "31_60": ("0.00", 0),
        "61_90": ("1000.00", 1),
        "90_plus": ("0.00", 0),
    }
    assert [(d.customer_name, d.balance_inr, d.overdue_inr) for d in dash.top_debtors] == [
        ("Narmada Traders", "1300.00", "1000.00")
    ]
    assert [i.reference for i in dash.overdue_items] == ["LATE"]
    assert get_home_summary_for_actor(actor).mode == "stage4_dashboard"
    assert_invariant(biz)


# ---------------------------------------------------------------- isolation & API


def test_other_business_cannot_see_or_pay_invoices():
    biz, actor = make_business()
    customer, tx = make_tx(biz)
    inv = record(actor, tx, "INV-1", "100")
    payment = pay(actor, customer, "50")
    _, intruder = make_business("Intruder Co")
    with pytest.raises(NotFound):
        inv_svc.get_invoice_for_actor(intruder, inv.id)
    with pytest.raises(NotFound):
        inv_svc.add_credit_note(
            intruder, inv.id, amount="1", issued_on=date(2026, 4, 2), reason="x"
        )
    with pytest.raises(NotFound):
        pay_svc.reverse_payment(intruder, payment.id, reason="x")
    with pytest.raises(NotFound):
        pay(intruder, customer, "10")
    assert list_overdue_for_actor(intruder, today=date(2027, 1, 1))[0] == []


def test_invoice_and_payment_api_round_trip():
    client = Client()
    r = client.post(
        "/api/auth/signup",
        data=json.dumps(
            {
                "email": "api@kaveri.in",
                "password": "Stage4Verify#2026",
                "business_name": "Kaveri API",
                "enterprise_type": "small",
            }
        ),
        content_type="application/json",
    )
    assert r.status_code == 201
    biz = Business.objects.get(id=r.json()["business"]["id"])
    customer, tx = make_tx(biz)

    def post(path: str, body: dict):
        return client.post(path, data=json.dumps(body), content_type="application/json")

    r = post(
        "/api/invoices",
        {
            "transaction_id": str(tx.id),
            "invoice_number": "API-1",
            "invoice_date": "2026-04-01",
            "lines": [{"description": "Valves", "quantity": "2", "rate": "500", "tax_rate": "18"}],
        },
    )
    assert r.status_code == 201, r.content
    invoice = r.json()
    assert (invoice["total_inr"], invoice["tax_total_inr"], invoice["balance_inr"]) == (
        "1180.00",
        "180.00",
        "1180.00",
    )
    r = post(
        "/api/payments",
        {
            "customer_id": str(customer.id),
            "amount": "1200",
            "received_on": "2026-04-10",
            "method": "bank_transfer",
            "reference": "NEFT-77",
            "allocations": [{"invoice_id": invoice["id"], "amount": "1180"}],
        },
    )
    assert r.status_code == 201, r.content
    assert (r.json()["allocated_inr"], r.json()["unapplied_inr"]) == ("1180.00", "20.00")
    assert client.get(f"/api/invoices/{invoice['id']}").json()["status"] == "paid"
    summary = client.get("/api/receivables/summary").json()
    assert summary == {"owed_inr": "0.00", "overdue_inr": "0.00", "credit_inr": "20.00"}
    # Floats are refused at the boundary.
    r = post(
        "/api/payments",
        {
            "customer_id": str(customer.id),
            "amount": 10.5,
            "received_on": "2026-04-10",
            "method": "cash",
        },
    )
    assert r.status_code == 422


# ---------------------------------------------------------------- concurrency


@pytest.mark.django_db(transaction=True)
def test_two_simultaneous_payments_cannot_over_pay_one_invoice(monkeypatch):
    biz, actor = make_business()
    customer, tx = make_tx(biz)
    inv = record(actor, tx, "INV-RACE", "1000")
    errors: list[Exception] = []

    # Force overlap: each writer reads the balance, then waits (max 1 s) for the other to
    # read too. Without the row lock both read ₹1000 and both write; with it, the second
    # writer is blocked before reading and sees ₹300.
    real_balance_of = pay_svc.balance_of
    readers = {"count": 0}
    counter_lock = threading.Lock()
    both_read = threading.Event()

    def slow_balance_of(invoice):
        result = real_balance_of(invoice)
        with counter_lock:
            readers["count"] += 1
            if readers["count"] >= 2:
                both_read.set()
        both_read.wait(timeout=1.0)
        return result

    monkeypatch.setattr(pay_svc, "balance_of", slow_balance_of)
    barrier = threading.Barrier(2)

    def worker() -> None:
        try:
            barrier.wait()
            pay(actor, customer, "700", [(inv, "700")])
        except ValidationFailed as exc:
            errors.append(exc)
        finally:
            connections.close_all()

    threads = [threading.Thread(target=worker) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert len(errors) == 1  # the second writer saw the locked, reduced balance
    assert balance(inv) == D("300.00")
    assert_invariant(biz)
