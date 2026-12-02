"""Payments received, applied to invoices, and reversed. Never edited or deleted."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from uuid import UUID

from django.db import transaction
from django.db.models import OuterRef, Q, QuerySet, Subquery

from apps.businesses.models import Business
from apps.businesses.services import get_business_for_actor
from apps.commerce.services import parse_positive_money
from apps.core.audit import record_audit_event
from apps.core.context import ActorContext
from apps.core.domain.dates import ist_today
from apps.core.domain.errors import NotFound, ValidationFailed
from apps.core.domain.identifiers import normalize_optional_text, normalize_required_name
from apps.core.domain.money import Money
from apps.parties.models import Customer
from apps.receivables.balances import balance_of
from apps.receivables.models import (
    Invoice,
    Payment,
    PaymentAllocation,
    PaymentKind,
    PaymentMethod,
)

MAX_REFERENCE_LEN = 100
MAX_NOTES_LEN = 500
MAX_REASON_LEN = 200
MAX_ALLOCATIONS = 100


@dataclass(frozen=True, slots=True)
class AllocationInput:
    invoice_id: UUID
    amount: str


def _fail(field: str, msg: str) -> ValidationFailed:
    return ValidationFailed(msg, details={"fields": {field: msg}})


def _parse_allocations(raw: list[AllocationInput]) -> list[tuple[UUID, Money]]:
    if len(raw) > MAX_ALLOCATIONS:
        raise _fail("allocations", f"At most {MAX_ALLOCATIONS} invoices per payment")
    seen: set[UUID] = set()
    parsed = []
    for i, a in enumerate(raw):
        if a.invoice_id in seen:
            raise _fail(f"allocations.{i}.invoice_id", "Each invoice can appear only once")
        seen.add(a.invoice_id)
        parsed.append(
            (a.invoice_id, parse_positive_money(a.amount, field=f"allocations.{i}.amount"))
        )
    return parsed


def _with_reversal(qs: QuerySet[Payment]) -> QuerySet[Payment]:
    """Annotate `reversed_by_pk` without a query per payment."""
    return qs.annotate(
        reversed_by_pk=Subquery(Payment.objects.filter(reverses=OuterRef("pk")).values("id")[:1])
    )


def allocated_total(payment: Payment) -> Money:
    """Σ allocations of a payment (uses prefetched rows when present)."""
    return sum((Money(a.amount) for a in payment.allocations.all()), Money.zero())


def unapplied_of(payment: Payment, *, reversed_: bool) -> Money:
    """Customer credit left on a receipt. A reversed receipt leaves none."""
    if payment.kind != PaymentKind.RECEIPT or reversed_:
        return Money.zero()
    return Money(payment.amount) - allocated_total(payment)


def _apply_allocations(
    biz: Business,
    payment: Payment,
    allocations: list[tuple[UUID, Money]],
) -> list[tuple[Invoice, Money, Money]]:
    """Lock invoices (sorted, so two writers never deadlock), check balances, write rows.

    Returns (invoice, amount, balance_before) for the diary.
    """
    ids = sorted(inv_id for inv_id, _ in allocations)
    invoices = {
        inv.id: inv
        for inv in Invoice.objects.select_for_update()
        .filter(business_id=biz.id, id__in=ids)
        .order_by("id")
    }
    applied = []
    for i, (inv_id, amount) in enumerate(allocations):
        invoice = invoices.get(inv_id)
        if invoice is None:
            raise NotFound("Record not found")
        if invoice.customer_id != payment.customer_id:
            raise _fail(f"allocations.{i}.invoice_id", "Invoice belongs to another customer")
        balance = balance_of(invoice)
        if balance < amount:
            raise _fail(
                f"allocations.{i}.amount",
                f"Invoice {invoice.invoice_number} has only ₹{balance.to_str()} left to pay",
            )
        applied.append((invoice, amount, balance))
    PaymentAllocation.objects.bulk_create(
        PaymentAllocation(payment=payment, invoice=inv, amount=amt.amount)
        for inv, amt, _ in applied
    )
    return applied


def _allocation_changes(applied: list[tuple[Invoice, Money, Money]]) -> dict[str, dict[str, str]]:
    return {
        f"invoice {inv.invoice_number}": {
            "before": f"balance ₹{before.to_str()}",
            "after": f"balance ₹{(before - amt).to_str()} (applied ₹{amt.to_str()})",
        }
        for inv, amt, before in applied
    }


def record_payment(
    actor: ActorContext,
    *,
    customer_id: UUID,
    amount: str,
    received_on: date,
    method: str,
    reference: str = "",
    notes: str = "",
    allocations: list[AllocationInput] | None = None,
    request_id: str = "",
    ip_address: str | None = None,
) -> tuple[Payment, Business]:
    """Record money received. Anything not applied to invoices stays as customer credit."""
    money = parse_positive_money(amount)
    if method not in PaymentMethod.values:
        raise _fail("method", "Choose bank transfer, UPI, cheque or cash")
    clean_ref = normalize_optional_text(reference, max_len=MAX_REFERENCE_LEN, field="reference")
    clean_notes = normalize_optional_text(notes, max_len=MAX_NOTES_LEN, field="notes")
    parsed = _parse_allocations(allocations or [])
    allocated = sum((amt for _, amt in parsed), Money.zero())
    if money < allocated:
        raise _fail("allocations", "Applied amounts add up to more than the payment")

    with transaction.atomic():
        biz = get_business_for_actor(actor)
        customer = Customer.objects.get_for_business(biz.id, customer_id)
        payment = Payment.objects.create(
            business=biz,
            customer=customer,
            kind=PaymentKind.RECEIPT,
            amount=money.amount,
            received_on=received_on,
            method=method,
            reference=clean_ref,
            notes=clean_notes,
        )
        applied = _apply_allocations(biz, payment, parsed)
        changes = {
            "amount": {"before": "", "after": money.to_str()},
            "received_on": {"before": "", "after": received_on.isoformat()},
            "method": {"before": "", "after": method},
            "unapplied": {"before": "", "after": (money - allocated).to_str()},
            **_allocation_changes(applied),
        }
        record_audit_event(
            business_id=biz.id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="payment.recorded",
            target_type="payment",
            target_id=payment.id,
            summary=f"Recorded payment ₹{money.to_str()} from {customer.name}"[:255],
            changes=changes,
            request_id=request_id,
            ip_address=ip_address,
        )
    return get_payment_for_actor(actor, payment.id)


def _lock_payment(business_id: UUID, payment_id: UUID) -> tuple[Payment, bool]:
    try:
        payment = (
            Payment.objects.select_for_update(of=("self",))
            .select_related("customer")
            .get(business_id=business_id, id=payment_id)
        )
    except Payment.DoesNotExist as exc:
        raise NotFound("Record not found") from exc
    if payment.kind != PaymentKind.RECEIPT:
        raise _fail("payment", "A reversal cannot be changed")
    return payment, Payment.objects.filter(reverses=payment).exists()


def allocate_payment(
    actor: ActorContext,
    payment_id: UUID,
    *,
    allocations: list[AllocationInput],
    request_id: str = "",
    ip_address: str | None = None,
) -> tuple[Payment, Business]:
    """Apply a receipt's leftover credit to invoices. Adds rows; never edits old ones."""
    parsed = _parse_allocations(allocations)
    if not parsed:
        raise _fail("allocations", "Choose at least one invoice")
    with transaction.atomic():
        biz = get_business_for_actor(actor)
        payment, reversed_ = _lock_payment(biz.id, payment_id)
        if reversed_:
            raise _fail("payment", "This payment was reversed and cannot be applied")
        unapplied = unapplied_of(payment, reversed_=False)
        wanted = sum((amt for _, amt in parsed), Money.zero())
        if unapplied < wanted:
            raise _fail("allocations", f"Only ₹{unapplied.to_str()} of this payment is unapplied")
        applied = _apply_allocations(biz, payment, parsed)
        record_audit_event(
            business_id=biz.id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="payment.applied",
            target_type="payment",
            target_id=payment.id,
            summary=(
                f"Applied ₹{wanted.to_str()} of payment from {payment.customer.name} to invoices"
            )[:255],
            changes={
                "unapplied": {
                    "before": unapplied.to_str(),
                    "after": (unapplied - wanted).to_str(),
                },
                **_allocation_changes(applied),
            },
            request_id=request_id,
            ip_address=ip_address,
        )
    return get_payment_for_actor(actor, payment_id)


def reverse_payment(
    actor: ActorContext,
    payment_id: UUID,
    *,
    reason: str,
    request_id: str = "",
    ip_address: str | None = None,
) -> tuple[Payment, Business]:
    """Cancel a wrong receipt with a matching reversal. The original stays in the history."""
    clean_reason = normalize_required_name(
        reason, field="reason", label="Reason", max_len=MAX_REASON_LEN
    )
    with transaction.atomic():
        biz = get_business_for_actor(actor)
        original, reversed_ = _lock_payment(biz.id, payment_id)
        if reversed_:
            raise _fail("payment", "This payment is already reversed")

        per_invoice: dict[UUID, Decimal] = defaultdict(Decimal)
        for a in original.allocations.all():
            per_invoice[a.invoice_id] += a.amount
        # Lock the same invoices, in the same order, as new allocations do.
        list(
            Invoice.objects.select_for_update()
            .filter(id__in=sorted(per_invoice))
            .order_by("id")
            .values_list("id", flat=True)
        )
        reversal = Payment.objects.create(
            business=biz,
            customer=original.customer,
            kind=PaymentKind.REVERSAL,
            amount=original.amount,
            received_on=ist_today(),
            method=original.method,
            reference=original.reference,
            notes=clean_reason,
            reverses=original,
        )
        PaymentAllocation.objects.bulk_create(
            PaymentAllocation(payment=reversal, invoice_id=inv_id, amount=-total)
            for inv_id, total in sorted(per_invoice.items())
            if total != 0
        )
        record_audit_event(
            business_id=biz.id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="payment.reversed",
            target_type="payment",
            target_id=original.id,
            summary=(
                f"Reversed payment ₹{Money(original.amount).to_str()} from "
                f"{original.customer.name}: {clean_reason}"
            )[:255],
            changes={
                "reversal": {"before": "", "after": str(reversal.id)},
                "reason": {"before": "", "after": clean_reason},
            },
            request_id=request_id,
            ip_address=ip_address,
        )
    return get_payment_for_actor(actor, payment_id)


def _payments_qs(business_id: UUID) -> QuerySet[Payment]:
    return _with_reversal(
        Payment.objects.for_business(business_id)
        .select_related("customer")
        .prefetch_related("allocations__invoice")
    )


def list_payments_for_actor(
    actor: ActorContext,
    *,
    customer_id: UUID | None = None,
    query: str = "",
) -> tuple[list[Payment], Business]:
    biz = get_business_for_actor(actor)
    qs = _payments_qs(biz.id)
    if customer_id is not None:
        qs = qs.filter(customer_id=customer_id)
    cleaned = query.strip()
    if cleaned:
        qs = qs.filter(Q(reference__icontains=cleaned) | Q(customer__name__icontains=cleaned))
    # shortcut: no pagination; fine for a micro business's few hundred payments, add past ~1,000.
    return list(qs), biz


def get_payment_for_actor(actor: ActorContext, payment_id: UUID) -> tuple[Payment, Business]:
    biz = get_business_for_actor(actor)
    payment = _payments_qs(biz.id).filter(id=payment_id).first()
    if payment is None:
        raise NotFound("Record not found")
    return payment, biz
