"""Transaction recording, visible diary-backed corrections, and terms evaluation services."""

from __future__ import annotations

from datetime import date
from uuid import UUID

from django.db import transaction
from django.db.models import Q

from apps.businesses.models import Business
from apps.businesses.services import get_business_for_actor
from apps.commerce.models import SaleTransaction
from apps.core.audit import compute_field_diff, record_audit_event
from apps.core.context import ActorContext
from apps.core.domain.dates import ist_today
from apps.core.domain.errors import NotFound, ValidationFailed
from apps.core.domain.identifiers import normalize_optional_text, normalize_required_name
from apps.core.domain.money import Money, MoneyError
from apps.core.domain.msmed import PaymentTermsAssessment, assess_payment_terms
from apps.core.models import AuditEvent
from apps.parties.models import Customer

MAX_DESCRIPTION_LEN = 300
MAX_REFERENCE_LEN = 100
MAX_REASON_LEN = 200


def parse_positive_money(raw_amount: str, *, field: str = "amount") -> Money:
    """Parse canonical decimal INR amount and require strictly positive (> 0.00)."""
    try:
        money = Money.of(raw_amount)
    except MoneyError as exc:
        raise ValidationFailed(str(exc), details={"fields": {field: str(exc)}}) from exc
    if money <= Money.zero():
        msg = "Amount must be greater than ₹0.00"
        raise ValidationFailed(msg, details={"fields": {field: msg}})
    return money


def assess_transaction_terms(
    tx: SaleTransaction,
    *,
    enterprise_type: str,
    today: date | None = None,
) -> PaymentTermsAssessment:
    """Evaluate agreed due date and MSMED statutory limits for a transaction."""
    return assess_payment_terms(
        sale_date=tx.occurred_on,
        credit_days=tx.credit_days,
        written_agreement=tx.terms_written,
        enterprise_type=enterprise_type,
        today=today,
    )


def _lock_transaction(business_id: UUID, tx_id: UUID) -> SaleTransaction:
    try:
        return (
            SaleTransaction.objects.select_for_update()
            .select_related("customer")
            .get(business_id=business_id, id=tx_id)
        )
    except SaleTransaction.DoesNotExist as exc:
        raise NotFound("Record not found") from exc


def _lock_active_customer(business_id: UUID, customer_id: UUID) -> Customer:
    try:
        customer = Customer.objects.select_for_update().get(
            business_id=business_id, id=customer_id
        )
    except Customer.DoesNotExist as exc:
        raise NotFound("Record not found") from exc
    if customer.is_archived:
        msg = "Customer is archived. Restore the customer before recording a new sale."
        raise ValidationFailed(msg, details={"fields": {"customer_id": msg}})
    return customer


def _tx_snapshot(tx: SaleTransaction) -> dict[str, str]:
    return {
        "description": tx.description,
        "reference_number": tx.reference_number,
        "amount": Money(tx.amount).to_str(),
        "occurred_on": tx.occurred_on.isoformat(),
        "credit_days": str(tx.credit_days),
        "terms_written": "written" if tx.terms_written else "verbal",
        "due_date": tx.due_date.isoformat(),
    }


def list_transactions_for_actor(
    actor: ActorContext,
    *,
    customer_id: UUID | None = None,
    overdue_only: bool = False,
    query: str = "",
) -> tuple[list[SaleTransaction], Business, Money, int]:
    """List tenant-scoped transactions with INR total sum and past-due count."""
    biz = get_business_for_actor(actor)
    today = ist_today()

    qs = (
        SaleTransaction.objects.for_business(biz.id)
        .select_related("customer")
        .order_by("-occurred_on", "-recorded_at", "-id")
    )
    if customer_id is not None:
        qs = qs.filter(customer_id=customer_id)
    if overdue_only:
        qs = qs.filter(due_date__lt=today)
    cleaned = query.strip()
    if cleaned:
        qs = qs.filter(
            Q(description__icontains=cleaned)
            | Q(reference_number__icontains=cleaned)
            | Q(customer__name__icontains=cleaned)
        )

    items = list(qs)
    total_money = Money.zero()
    past_due = 0
    for tx in items:
        total_money = total_money + Money(tx.amount)
        if today > tx.due_date:
            past_due += 1

    return items, biz, total_money, past_due


def get_transaction_detail_for_actor(
    actor: ActorContext,
    tx_id: UUID,
) -> tuple[SaleTransaction, Business]:
    """Fetch a single tenant-owned transaction."""
    biz = get_business_for_actor(actor)
    tx = (
        SaleTransaction.objects.for_business(biz.id)
        .select_related("customer")
        .get_for_business(biz.id, tx_id)
    )
    return tx, biz


def create_transaction(
    actor: ActorContext,
    *,
    customer_id: UUID,
    description: str,
    reference_number: str = "",
    amount: str,
    occurred_on: date,
    credit_days: int,
    terms_written: bool,
    request_id: str = "",
    ip_address: str | None = None,
) -> tuple[SaleTransaction, Business]:
    """Record a new sale/delivery transaction with computed due date and diary audit."""
    clean_desc = normalize_required_name(
        description, field="description", label="Description", max_len=MAX_DESCRIPTION_LEN
    )
    clean_ref = normalize_optional_text(
        reference_number, max_len=MAX_REFERENCE_LEN, field="reference_number"
    )
    parsed_money = parse_positive_money(amount)

    with transaction.atomic():
        biz = get_business_for_actor(actor)
        customer = _lock_active_customer(biz.id, customer_id)
        assessment = assess_payment_terms(
            sale_date=occurred_on,
            credit_days=credit_days,
            written_agreement=terms_written,
            enterprise_type=biz.enterprise_type,
        )

        tx = SaleTransaction.objects.create(
            business=biz,
            customer=customer,
            description=clean_desc,
            reference_number=clean_ref,
            amount=parsed_money.amount,
            occurred_on=occurred_on,
            credit_days=assessment.credit_days,
            terms_written=assessment.terms_written,
            due_date=assessment.agreed_due_date,
        )

        record_audit_event(
            business_id=biz.id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="transaction.created",
            target_type="transaction",
            target_id=tx.id,
            summary=(
                f"Recorded sale to {customer.name}: {tx.description} (₹{parsed_money.to_str()})"
            ),
            changes={
                "customer": {"before": "", "after": customer.name},
                "description": {"before": "", "after": tx.description},
                "amount": {"before": "", "after": parsed_money.to_str()},
                "occurred_on": {"before": "", "after": tx.occurred_on.isoformat()},
                "due_date": {"before": "", "after": tx.due_date.isoformat()},
                "terms_written": {
                    "before": "",
                    "after": "written" if tx.terms_written else "verbal",
                },
            },
            request_id=request_id,
            ip_address=ip_address,
        )
        return tx, biz


def correct_transaction(
    actor: ActorContext,
    tx_id: UUID,
    *,
    description: str | None = None,
    reference_number: str | None = None,
    amount: str | None = None,
    occurred_on: date | None = None,
    credit_days: int | None = None,
    terms_written: bool | None = None,
    correction_reason: str = "",
    request_id: str = "",
    ip_address: str | None = None,
) -> tuple[SaleTransaction, Business]:
    """Correct a transaction transparently by recording exact diffs in the immutable diary."""
    clean_reason = normalize_optional_text(
        correction_reason, max_len=MAX_REASON_LEN, field="correction_reason"
    )

    with transaction.atomic():
        biz = get_business_for_actor(actor)
        tx = _lock_transaction(biz.id, tx_id)
        before = _tx_snapshot(tx)

        if description is not None:
            tx.description = normalize_required_name(
                description, field="description", label="Description", max_len=MAX_DESCRIPTION_LEN
            )
        if reference_number is not None:
            tx.reference_number = normalize_optional_text(
                reference_number, max_len=MAX_REFERENCE_LEN, field="reference_number"
            )
        if amount is not None:
            tx.amount = parse_positive_money(amount).amount
        if occurred_on is not None:
            tx.occurred_on = occurred_on
        if credit_days is not None:
            tx.credit_days = credit_days
        if terms_written is not None:
            tx.terms_written = terms_written

        assessment = assess_payment_terms(
            sale_date=tx.occurred_on,
            credit_days=tx.credit_days,
            written_agreement=tx.terms_written,
            enterprise_type=biz.enterprise_type,
        )
        tx.credit_days = assessment.credit_days
        tx.terms_written = assessment.terms_written
        tx.due_date = assessment.agreed_due_date

        after = _tx_snapshot(tx)
        diff = compute_field_diff(before, after)
        if not diff:
            return tx, biz

        tx.save(
            update_fields=[
                "description",
                "reference_number",
                "amount",
                "occurred_on",
                "credit_days",
                "terms_written",
                "due_date",
                "updated_at",
            ]
        )

        changed_fields = ", ".join(sorted(diff.keys()))
        changes: dict[str, dict[str, str]] = dict(diff)
        if clean_reason:
            changes["reason"] = {"before": "", "after": clean_reason}

        summary = f"Corrected transaction ({changed_fields}) for {tx.customer.name}"
        if clean_reason:
            summary = f"{summary}: {clean_reason}"

        record_audit_event(
            business_id=biz.id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="transaction.corrected",
            target_type="transaction",
            target_id=tx.id,
            summary=summary[:255],
            changes=changes,
            request_id=request_id,
            ip_address=ip_address,
        )
        return tx, biz


def list_transaction_history_for_actor(actor: ActorContext, tx_id: UUID) -> list[AuditEvent]:
    """Return immutable diary events describing creation and corrections for a transaction."""
    tx, _ = get_transaction_detail_for_actor(actor, tx_id)
    return list(
        AuditEvent.objects.filter(
            business_id=actor.business_id,
            target_type="transaction",
            target_id=tx.id,
        ).order_by("-recorded_at", "-id")
    )
