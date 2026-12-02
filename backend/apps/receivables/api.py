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
from apps.receivables.models import Invoice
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
)

invoices_router = Router(tags=["invoices"])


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
