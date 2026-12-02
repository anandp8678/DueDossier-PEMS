"""Recording invoices made elsewhere, visible header corrections, and credit notes."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from uuid import UUID

from django.db import IntegrityError, transaction
from django.db.models import Q

from apps.businesses.models import Business
from apps.businesses.services import get_business_for_actor
from apps.commerce.models import SaleTransaction
from apps.commerce.services import parse_positive_money
from apps.core.audit import compute_field_diff, record_audit_event
from apps.core.context import ActorContext
from apps.core.domain.dates import ist_today
from apps.core.domain.errors import Conflict, NotFound, ValidationFailed
from apps.core.domain.identifiers import normalize_optional_text, normalize_required_name
from apps.core.domain.msmed import PaymentTermsAssessment, assess_payment_terms
from apps.core.domain.receivables import (
    compute_line,
    parse_quantity,
    parse_rate,
    parse_tax_rate,
    sum_lines,
)
from apps.core.models import AuditEvent
from apps.receivables.balances import StatusFilter, balance_of, filter_status, with_balances
from apps.receivables.models import CreditNote, Invoice, InvoiceLine

MAX_LINES = 100
MAX_NUMBER_LEN = 50
MAX_NOTES_LEN = 500
MAX_REASON_LEN = 200
MAX_LINE_DESC_LEN = 300


@dataclass(frozen=True, slots=True)
class LineInput:
    description: str
    quantity: str
    rate: str
    tax_rate: str


def _invoice_number(raw: str, *, field: str = "invoice_number") -> str:
    return normalize_required_name(raw, field=field, label="Invoice number", max_len=MAX_NUMBER_LEN)


def assess_invoice_terms(
    invoice: Invoice, biz: Business, *, today: date | None = None
) -> PaymentTermsAssessment:
    """Agreed due date and the informational MSMED limit, counted from the invoice date."""
    return assess_payment_terms(
        sale_date=invoice.invoice_date,
        credit_days=invoice.credit_days,
        written_agreement=invoice.transaction.terms_written,
        enterprise_type=biz.enterprise_type,
        today=today,
    )


def _lock_invoice(business_id: UUID, invoice_id: UUID) -> Invoice:
    try:
        return (
            Invoice.objects.select_for_update(of=("self",))
            .select_related("customer", "transaction")
            .get(business_id=business_id, id=invoice_id)
        )
    except Invoice.DoesNotExist as exc:
        raise NotFound("Record not found") from exc


def _duplicate_number(field: str) -> Conflict:
    msg = "An invoice with this number is already recorded"
    return Conflict(msg, details={"fields": {field: msg}})


def list_invoices_for_actor(
    actor: ActorContext,
    *,
    customer_id: UUID | None = None,
    status: StatusFilter | None = None,
    query: str = "",
    today: date | None = None,
) -> tuple[list[Invoice], Business]:
    """Tenant-scoped invoices with computed balances, newest first."""
    biz = get_business_for_actor(actor)
    qs = with_balances(
        Invoice.objects.for_business(biz.id).select_related("customer", "transaction")
    )
    if customer_id is not None:
        qs = qs.filter(customer_id=customer_id)
    if status is not None:
        qs = filter_status(qs, status, today or ist_today())
    cleaned = query.strip()
    if cleaned:
        qs = qs.filter(
            Q(invoice_number__icontains=cleaned)
            | Q(customer__name__icontains=cleaned)
            | Q(transaction__description__icontains=cleaned)
        )
    # shortcut: no pagination; fine for a micro business's few hundred invoices, add past ~1,000.
    return list(qs), biz


def get_invoice_for_actor(actor: ActorContext, invoice_id: UUID) -> tuple[Invoice, Business]:
    """One tenant-owned invoice with balances, lines, credit notes and allocations."""
    biz = get_business_for_actor(actor)
    invoice = (
        with_balances(Invoice.objects.for_business(biz.id))
        .select_related("customer", "transaction")
        .prefetch_related("lines", "credit_notes", "allocations__payment")
        .filter(id=invoice_id)
        .first()
    )
    if invoice is None:
        raise NotFound("Record not found")
    return invoice, biz


def record_invoice(
    actor: ActorContext,
    *,
    transaction_id: UUID,
    invoice_number: str,
    invoice_date: date,
    lines: list[LineInput],
    notes: str = "",
    request_id: str = "",
    ip_address: str | None = None,
) -> tuple[Invoice, Business]:
    """Record an invoice made elsewhere. Totals come from the lines, never from the user."""
    clean_number = _invoice_number(invoice_number)
    clean_notes = normalize_optional_text(notes, max_len=MAX_NOTES_LEN, field="notes")
    if not lines:
        raise ValidationFailed(
            "An invoice needs at least one line",
            details={"fields": {"lines": "An invoice needs at least one line"}},
        )
    if len(lines) > MAX_LINES:
        msg = f"An invoice can have at most {MAX_LINES} lines"
        raise ValidationFailed(msg, details={"fields": {"lines": msg}})

    parsed = []
    for i, line in enumerate(lines):
        prefix = f"lines.{i}"
        desc = normalize_required_name(
            line.description,
            field=f"{prefix}.description",
            label="Description",
            max_len=MAX_LINE_DESC_LEN,
        )
        qty = parse_quantity(line.quantity, field=f"{prefix}.quantity")
        rate = parse_rate(line.rate, field=f"{prefix}.rate")
        tax_rate = parse_tax_rate(line.tax_rate, field=f"{prefix}.tax_rate")
        parsed.append((desc, qty, rate, tax_rate, compute_line(qty, rate, tax_rate)))
    totals = sum_lines(p[4] for p in parsed)

    with transaction.atomic():
        biz = get_business_for_actor(actor)
        try:
            tx = SaleTransaction.objects.select_related("customer").get(
                business_id=biz.id, id=transaction_id
            )
        except SaleTransaction.DoesNotExist as exc:
            raise NotFound("Record not found") from exc
        if tx.customer.is_archived:
            msg = "Customer is archived. Restore the customer before recording an invoice."
            raise ValidationFailed(msg, details={"fields": {"transaction_id": msg}})

        terms = assess_payment_terms(
            sale_date=invoice_date,
            credit_days=tx.credit_days,
            written_agreement=tx.terms_written,
            enterprise_type=biz.enterprise_type,
        )
        try:
            with transaction.atomic():
                invoice = Invoice.objects.create(
                    business=biz,
                    transaction=tx,
                    customer=tx.customer,
                    invoice_number=clean_number,
                    invoice_date=invoice_date,
                    credit_days=terms.credit_days,
                    due_date=terms.agreed_due_date,
                    subtotal=totals.subtotal.amount,
                    tax_total=totals.tax_total.amount,
                    total=totals.total.amount,
                    notes=clean_notes,
                )
        except IntegrityError as exc:
            raise _duplicate_number("invoice_number") from exc

        InvoiceLine.objects.bulk_create(
            InvoiceLine(
                invoice=invoice,
                position=i + 1,
                description=desc,
                quantity=qty,
                rate=rate.amount,
                tax_rate=tax_rate,
                taxable_amount=amounts.taxable.amount,
                tax_amount=amounts.tax.amount,
            )
            for i, (desc, qty, rate, tax_rate, amounts) in enumerate(parsed)
        )

        record_audit_event(
            business_id=biz.id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="invoice.recorded",
            target_type="invoice",
            target_id=invoice.id,
            summary=(
                f"Recorded invoice {clean_number} for {tx.customer.name} (₹{totals.total.to_str()})"
            )[:255],
            changes={
                "invoice_number": {"before": "", "after": clean_number},
                "invoice_date": {"before": "", "after": invoice_date.isoformat()},
                "due_date": {"before": "", "after": invoice.due_date.isoformat()},
                "subtotal": {"before": "", "after": totals.subtotal.to_str()},
                "tax_total": {"before": "", "after": totals.tax_total.to_str()},
                "total": {"before": "", "after": totals.total.to_str()},
                "lines": {"before": "", "after": str(len(parsed))},
            },
            request_id=request_id,
            ip_address=ip_address,
        )
    return get_invoice_for_actor(actor, invoice.id)


def _header_snapshot(invoice: Invoice) -> dict[str, str]:
    return {
        "invoice_number": invoice.invoice_number,
        "invoice_date": invoice.invoice_date.isoformat(),
        "due_date": invoice.due_date.isoformat(),
        "notes": invoice.notes,
    }


def correct_invoice(
    actor: ActorContext,
    invoice_id: UUID,
    *,
    invoice_number: str | None = None,
    invoice_date: date | None = None,
    notes: str | None = None,
    correction_reason: str = "",
    request_id: str = "",
    ip_address: str | None = None,
) -> tuple[Invoice, Business]:
    """Correct header details visibly. Amounts never change: use a credit note to reduce."""
    clean_reason = normalize_optional_text(
        correction_reason, max_len=MAX_REASON_LEN, field="correction_reason"
    )
    with transaction.atomic():
        biz = get_business_for_actor(actor)
        invoice = _lock_invoice(biz.id, invoice_id)
        before = _header_snapshot(invoice)

        if invoice_number is not None:
            invoice.invoice_number = _invoice_number(invoice_number)
        if notes is not None:
            invoice.notes = normalize_optional_text(notes, max_len=MAX_NOTES_LEN, field="notes")
        if invoice_date is not None:
            invoice.invoice_date = invoice_date
            invoice.due_date = assess_invoice_terms(invoice, biz).agreed_due_date

        diff = compute_field_diff(before, _header_snapshot(invoice))
        if diff:
            try:
                with transaction.atomic():
                    invoice.save(
                        update_fields=[
                            "invoice_number",
                            "invoice_date",
                            "due_date",
                            "notes",
                            "updated_at",
                        ]
                    )
            except IntegrityError as exc:
                raise _duplicate_number("invoice_number") from exc

            changes: dict[str, dict[str, str]] = dict(diff)
            summary = f"Corrected invoice {invoice.invoice_number} ({', '.join(sorted(diff))})"
            if clean_reason:
                changes["reason"] = {"before": "", "after": clean_reason}
                summary = f"{summary}: {clean_reason}"
            record_audit_event(
                business_id=biz.id,
                actor_user_id=actor.user_id,
                actor_email=actor.actor_email,
                action="invoice.corrected",
                target_type="invoice",
                target_id=invoice.id,
                summary=summary[:255],
                changes=changes,
                request_id=request_id,
                ip_address=ip_address,
            )
    return get_invoice_for_actor(actor, invoice_id)


def add_credit_note(
    actor: ActorContext,
    invoice_id: UUID,
    *,
    amount: str,
    issued_on: date,
    reason: str,
    number: str = "",
    request_id: str = "",
    ip_address: str | None = None,
) -> tuple[Invoice, Business]:
    """Reduce what is owed on an invoice. Can never take the balance below zero."""
    money = parse_positive_money(amount)
    clean_reason = normalize_required_name(
        reason, field="reason", label="Reason", max_len=MAX_REASON_LEN
    )
    clean_number = normalize_optional_text(number, max_len=MAX_NUMBER_LEN, field="number")

    with transaction.atomic():
        biz = get_business_for_actor(actor)
        invoice = _lock_invoice(biz.id, invoice_id)
        balance = balance_of(invoice)
        if balance < money:
            msg = f"Credit note cannot be more than the balance of ₹{balance.to_str()}"
            raise ValidationFailed(msg, details={"fields": {"amount": msg}})

        note = CreditNote.objects.create(
            business=biz,
            invoice=invoice,
            number=clean_number,
            issued_on=issued_on,
            amount=money.amount,
            reason=clean_reason,
        )
        record_audit_event(
            business_id=biz.id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="invoice.credit_note_added",
            target_type="invoice",
            target_id=invoice.id,
            summary=(
                f"Credit note ₹{money.to_str()} on invoice {invoice.invoice_number}: {clean_reason}"
            )[:255],
            changes={
                "credit_note": {"before": "", "after": str(note.id)},
                "amount": {"before": "", "after": money.to_str()},
                "balance": {"before": balance.to_str(), "after": (balance - money).to_str()},
            },
            request_id=request_id,
            ip_address=ip_address,
        )
    return get_invoice_for_actor(actor, invoice_id)


def list_invoice_history_for_actor(actor: ActorContext, invoice_id: UUID) -> list[AuditEvent]:
    """Diary events for an invoice: recording, corrections and credit notes."""
    invoice, biz = get_invoice_for_actor(actor, invoice_id)
    return list(
        AuditEvent.objects.filter(
            business_id=biz.id, target_type="invoice", target_id=invoice.id
        ).order_by("-recorded_at", "-id")
    )
