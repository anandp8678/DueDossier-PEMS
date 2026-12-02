from datetime import date
from decimal import Decimal
from uuid import UUID

from django.http import HttpRequest
from ninja import Router, Status

from apps.businesses.models import Business
from apps.businesses.schemas import AuditEventOut
from apps.core.context import get_actor, get_client_ip
from apps.core.domain.dates import ist_today
from apps.core.domain.money import Money
from apps.core.models import AuditEvent
from apps.parties.schemas import TermsAssessmentOut
from apps.receivables.balances import StatusFilter, status_of
from apps.receivables.invoices import (
    LineInput,
    add_credit_note,
    assess_invoice_terms,
    correct_invoice,
    get_invoice_for_actor,
    list_invoice_history_for_actor,
    list_invoices_for_actor,
    record_invoice,
)
from apps.receivables.models import Invoice, Payment
from apps.receivables.overview import (
    OverdueBucket,
    get_summary_for_actor,
    list_overdue_for_actor,
)
from apps.receivables.payments import (
    AllocationInput,
    allocate_payment,
    allocated_total,
    get_payment_for_actor,
    list_payments_for_actor,
    record_payment,
    reverse_payment,
    unapplied_of,
)
from apps.receivables.schemas import (
    CreditNoteIn,
    CreditNoteOut,
    InvoiceAllocationOut,
    InvoiceCorrectIn,
    InvoiceCreateIn,
    InvoiceDetailOut,
    InvoiceHistoryOut,
    InvoiceLineOut,
    InvoiceListOut,
    InvoiceOut,
    OverdueListOut,
    PaymentAllocateIn,
    PaymentAllocationIn,
    PaymentAllocationOut,
    PaymentCreateIn,
    PaymentListOut,
    PaymentOut,
    PaymentReverseIn,
    ReceivablesSummaryOut,
)

invoices_router = Router(tags=["invoices"])
payments_router = Router(tags=["payments"])
receivables_router = Router(tags=["receivables"])


def _money(value: Decimal) -> str:
    return Money(value).to_str()


def to_invoice_out(inv: Invoice, today: date) -> InvoiceOut:
    """`inv` must come from with_balances()."""
    st = status_of(inv, today)
    return InvoiceOut(
        id=inv.id,
        transaction_id=inv.transaction_id,
        transaction_description=inv.transaction.description,
        customer_id=inv.customer_id,
        customer_name=inv.customer.name,
        invoice_number=inv.invoice_number,
        invoice_date=inv.invoice_date,
        credit_days=inv.credit_days,
        due_date=inv.due_date,
        notes=inv.notes,
        subtotal_inr=_money(inv.subtotal),
        tax_total_inr=_money(inv.tax_total),
        total_inr=_money(inv.total),
        credited_inr=_money(inv.credited),  # type: ignore[attr-defined]
        paid_inr=_money(inv.paid),  # type: ignore[attr-defined]
        balance_inr=st.balance.to_str(),
        status=st.status,
        part_paid=st.part_paid,
        days_late=st.days_late,
        recorded_at=inv.recorded_at,
        updated_at=inv.updated_at,
    )


def _to_detail_out(inv: Invoice, biz: Business) -> InvoiceDetailOut:
    today = ist_today()
    return InvoiceDetailOut(
        **to_invoice_out(inv, today).model_dump(),
        lines=[
            InvoiceLineOut(
                position=line.position,
                description=line.description,
                quantity=f"{line.quantity.normalize():f}",
                rate_inr=_money(line.rate),
                tax_rate=f"{line.tax_rate.normalize():f}",
                taxable_inr=_money(line.taxable_amount),
                tax_inr=_money(line.tax_amount),
                total_inr=(Money(line.taxable_amount) + Money(line.tax_amount)).to_str(),
            )
            for line in inv.lines.all()
        ],
        credit_notes=[
            CreditNoteOut(
                id=cn.id,
                number=cn.number,
                issued_on=cn.issued_on,
                amount_inr=_money(cn.amount),
                reason=cn.reason,
                recorded_at=cn.recorded_at,
            )
            for cn in inv.credit_notes.all()
        ],
        allocations=[
            InvoiceAllocationOut(
                payment_id=a.payment_id,
                payment_kind=a.payment.kind,
                received_on=a.payment.received_on,
                method=a.payment.method,
                reference=a.payment.reference,
                amount_inr=_money(a.amount),
                recorded_at=a.recorded_at,
            )
            for a in inv.allocations.all()
        ],
        assessment=TermsAssessmentOut.from_assessment(assess_invoice_terms(inv, biz, today=today)),
    )


def to_history_out(events: list[AuditEvent]) -> InvoiceHistoryOut:
    return InvoiceHistoryOut(
        items=[
            AuditEventOut(
                id=e.id,
                action=e.action,
                target_type=e.target_type,
                target_id=e.target_id,
                actor_email=e.actor_email,
                summary=e.summary,
                changes=e.changes,
                request_id=e.request_id,
                recorded_at=e.recorded_at,
            )
            for e in events
        ],
        total=len(events),
    )


def _request_id(request: HttpRequest) -> str:
    return getattr(request, "request_id", None) or ""


@invoices_router.get("", response=InvoiceListOut, summary="List invoices with live balances")
def list_invoices_view(
    request: HttpRequest,
    customer_id: UUID | None = None,
    status: StatusFilter | None = None,
    q: str = "",
) -> InvoiceListOut:
    today = ist_today()
    items, _ = list_invoices_for_actor(
        get_actor(request), customer_id=customer_id, status=status, query=q, today=today
    )
    outs = [to_invoice_out(inv, today) for inv in items]
    total_balance = sum((Money.of(o.balance_inr) for o in outs), Money.zero())
    return InvoiceListOut(items=outs, total=len(outs), total_balance_inr=total_balance.to_str())


@invoices_router.post("", response={201: InvoiceDetailOut}, summary="Record an invoice")
def record_invoice_view(request: HttpRequest, payload: InvoiceCreateIn) -> Status[InvoiceDetailOut]:
    inv, biz = record_invoice(
        get_actor(request),
        transaction_id=payload.transaction_id,
        invoice_number=payload.invoice_number,
        invoice_date=payload.invoice_date,
        lines=[
            LineInput(
                description=line.description,
                quantity=line.quantity,
                rate=line.rate,
                tax_rate=line.tax_rate,
            )
            for line in payload.lines
        ],
        notes=payload.notes,
        request_id=_request_id(request),
        ip_address=get_client_ip(request),
    )
    return Status(201, _to_detail_out(inv, biz))


@invoices_router.get("/{invoice_id}", response=InvoiceDetailOut, summary="Get invoice detail")
def get_invoice_view(request: HttpRequest, invoice_id: UUID) -> InvoiceDetailOut:
    inv, biz = get_invoice_for_actor(get_actor(request), invoice_id)
    return _to_detail_out(inv, biz)


@invoices_router.patch(
    "/{invoice_id}",
    response=InvoiceDetailOut,
    summary="Correct invoice number, date or notes (logged in the diary)",
)
def correct_invoice_view(
    request: HttpRequest, invoice_id: UUID, payload: InvoiceCorrectIn
) -> InvoiceDetailOut:
    inv, biz = correct_invoice(
        get_actor(request),
        invoice_id,
        invoice_number=payload.invoice_number,
        invoice_date=payload.invoice_date,
        notes=payload.notes,
        correction_reason=payload.correction_reason,
        request_id=_request_id(request),
        ip_address=get_client_ip(request),
    )
    return _to_detail_out(inv, biz)


@invoices_router.post(
    "/{invoice_id}/credit-notes",
    response={201: InvoiceDetailOut},
    summary="Add a credit note that reduces what is owed",
)
def add_credit_note_view(
    request: HttpRequest, invoice_id: UUID, payload: CreditNoteIn
) -> Status[InvoiceDetailOut]:
    inv, biz = add_credit_note(
        get_actor(request),
        invoice_id,
        amount=payload.amount,
        issued_on=payload.issued_on,
        reason=payload.reason,
        number=payload.number,
        request_id=_request_id(request),
        ip_address=get_client_ip(request),
    )
    return Status(201, _to_detail_out(inv, biz))


@invoices_router.get(
    "/{invoice_id}/history", response=InvoiceHistoryOut, summary="Invoice diary entries"
)
def get_invoice_history_view(request: HttpRequest, invoice_id: UUID) -> InvoiceHistoryOut:
    return to_history_out(list_invoice_history_for_actor(get_actor(request), invoice_id))


def _to_payment_out(p: Payment) -> PaymentOut:
    """`p` must come from payments._payments_qs() (prefetched allocations, reversed_by_pk)."""
    reversed_by = p.reversed_by_pk  # type: ignore[attr-defined]
    return PaymentOut(
        id=p.id,
        customer_id=p.customer_id,
        customer_name=p.customer.name,
        kind=p.kind,  # type: ignore[arg-type]
        amount_inr=_money(p.amount),
        received_on=p.received_on,
        method=p.method,
        reference=p.reference,
        notes=p.notes,
        recorded_at=p.recorded_at,
        reverses_id=p.reverses_id,
        reversed_by_id=reversed_by,
        allocated_inr=allocated_total(p).to_str(),
        unapplied_inr=unapplied_of(p, reversed_=reversed_by is not None).to_str(),
        allocations=[
            PaymentAllocationOut(
                invoice_id=a.invoice_id,
                invoice_number=a.invoice.invoice_number,
                amount_inr=_money(a.amount),
                recorded_at=a.recorded_at,
            )
            for a in p.allocations.all()
        ],
    )


def _allocation_inputs(rows: list[PaymentAllocationIn]) -> list[AllocationInput]:
    return [AllocationInput(invoice_id=r.invoice_id, amount=r.amount) for r in rows]


@payments_router.get("", response=PaymentListOut, summary="List payments and reversals")
def list_payments_view(
    request: HttpRequest, customer_id: UUID | None = None, q: str = ""
) -> PaymentListOut:
    items, _ = list_payments_for_actor(get_actor(request), customer_id=customer_id, query=q)
    return PaymentListOut(items=[_to_payment_out(p) for p in items], total=len(items))


@payments_router.post("", response={201: PaymentOut}, summary="Record a payment received")
def record_payment_view(request: HttpRequest, payload: PaymentCreateIn) -> Status[PaymentOut]:
    payment, _ = record_payment(
        get_actor(request),
        customer_id=payload.customer_id,
        amount=payload.amount,
        received_on=payload.received_on,
        method=payload.method,
        reference=payload.reference,
        notes=payload.notes,
        allocations=_allocation_inputs(payload.allocations),
        request_id=_request_id(request),
        ip_address=get_client_ip(request),
    )
    return Status(201, _to_payment_out(payment))


@payments_router.get("/{payment_id}", response=PaymentOut, summary="Get payment detail")
def get_payment_view(request: HttpRequest, payment_id: UUID) -> PaymentOut:
    payment, _ = get_payment_for_actor(get_actor(request), payment_id)
    return _to_payment_out(payment)


@payments_router.post(
    "/{payment_id}/allocations",
    response=PaymentOut,
    summary="Apply a payment's unapplied credit to invoices",
)
def allocate_payment_view(
    request: HttpRequest, payment_id: UUID, payload: PaymentAllocateIn
) -> PaymentOut:
    payment, _ = allocate_payment(
        get_actor(request),
        payment_id,
        allocations=_allocation_inputs(payload.allocations),
        request_id=_request_id(request),
        ip_address=get_client_ip(request),
    )
    return _to_payment_out(payment)


@payments_router.post(
    "/{payment_id}/reverse",
    response=PaymentOut,
    summary="Reverse a wrong payment with a matching cancelling entry",
)
def reverse_payment_view(
    request: HttpRequest, payment_id: UUID, payload: PaymentReverseIn
) -> PaymentOut:
    payment, _ = reverse_payment(
        get_actor(request),
        payment_id,
        reason=payload.reason,
        request_id=_request_id(request),
        ip_address=get_client_ip(request),
    )
    return _to_payment_out(payment)


@receivables_router.get(
    "/overdue", response=OverdueListOut, summary="Overdue invoices, most days late first"
)
def list_overdue_view(
    request: HttpRequest,
    customer_id: UUID | None = None,
    bucket: OverdueBucket | None = None,
    q: str = "",
) -> OverdueListOut:
    items, _, today = list_overdue_for_actor(
        get_actor(request), customer_id=customer_id, bucket=bucket, query=q
    )
    outs = [to_invoice_out(inv, today) for inv in items]
    total = sum((Money.of(o.balance_inr) for o in outs), Money.zero())
    return OverdueListOut(
        items=outs, total=len(outs), total_overdue_inr=total.to_str(), as_of=today
    )


@receivables_router.get(
    "/summary",
    response=ReceivablesSummaryOut,
    summary="Owed, overdue and unapplied credit for the business or one customer",
)
def get_summary_view(
    request: HttpRequest, customer_id: UUID | None = None
) -> ReceivablesSummaryOut:
    s = get_summary_for_actor(get_actor(request), customer_id=customer_id)
    return ReceivablesSummaryOut(
        owed_inr=s.owed.to_str(), overdue_inr=s.overdue.to_str(), credit_inr=s.credit.to_str()
    )
