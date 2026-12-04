"""Stage 6 communications, immutable amendment, IST reminder, and template services."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from uuid import UUID

from django.db import transaction
from django.db.models import Q, QuerySet

from apps.businesses.services import get_business_for_actor
from apps.businesses.workspace import (
    EvidenceRefInfo,
    InvoiceContextInfo,
    resolve_evidence_ref,
    resolve_invoice_context,
)
from apps.communications.models import (
    CommunicationAmendment,
    CommunicationEntry,
    CommunicationEvidenceLink,
    CommunicationInvoiceLink,
    FollowUpReminder,
    ReminderStatus,
)
from apps.core.audit import record_audit_event
from apps.core.context import ActorContext
from apps.core.domain.communications import (
    MAX_REASON_LEN,
    MAX_REMINDER_NOTE_LEN,
    MESSAGE_TEMPLATE_KEYS,
    ReminderBucket,
    RenderedFollowUpDraft,
    classify_reminder_bucket,
    render_follow_up_message,
    validate_channel,
    validate_direction,
    validate_occurred_at,
    validate_outcome,
    validate_summary,
)
from apps.core.domain.dates import ist_today, utc_now
from apps.core.domain.errors import Conflict, NotFound, ValidationFailed
from apps.parties.models import Customer, CustomerContact


@dataclass(frozen=True, slots=True)
class ReminderRow:
    reminder: FollowUpReminder
    bucket: ReminderBucket


@dataclass(frozen=True, slots=True)
class ReminderListResult:
    items: list[ReminderRow]
    today_ist: date
    overdue_count: int
    due_today_count: int
    due_tomorrow_count: int


def _resolve_customer_and_contact(
    business_id: UUID, customer_id: UUID, contact_id: UUID | None
) -> tuple[Customer, CustomerContact | None]:
    customer = Customer.objects.get_for_business(business_id, customer_id)
    contact: CustomerContact | None = None
    if contact_id is not None:
        contact = CustomerContact.objects.get_for_business(business_id, contact_id)
        if contact.customer_id != customer.id:
            raise ValidationFailed(
                "Selected contact belongs to a different customer",
                details={"fields": {"contact_id": "Contact belongs to a different customer"}},
            )
    return customer, contact


def _normalize_occurred_for_insert(occurred_at: datetime, now: datetime) -> datetime:
    validated = validate_occurred_at(occurred_at, reference_now=now)
    # Within small clock skew, align to server clock so occurred_at <= recorded_at holds in DB.
    return now if validated > now else validated


def _dedupe_uuids(ids: list[UUID] | None) -> list[UUID]:
    out: list[UUID] = []
    seen: set[UUID] = set()
    for val in ids or []:
        if val not in seen:
            seen.add(val)
            out.append(val)
    return out


def log_communication(
    actor: ActorContext,
    *,
    customer_id: UUID,
    channel: str,
    direction: str,
    outcome: str,
    occurred_at: datetime,
    summary: str,
    contact_id: UUID | None = None,
    invoice_ids: list[UUID] | None = None,
    evidence_ids: list[UUID] | None = None,
    reminder_id: UUID | None = None,
    request_id: str = "",
    ip_address: str | None = None,
) -> CommunicationEntry:
    """Create an immutable communication log entry linked to invoices/evidence and log in diary."""
    now = utc_now()
    customer, contact = _resolve_customer_and_contact(actor.business_id, customer_id, contact_id)
    clean_channel = validate_channel(channel)
    clean_direction = validate_direction(direction)
    clean_outcome = validate_outcome(outcome)
    clean_summary = validate_summary(summary)
    safe_occurred = _normalize_occurred_for_insert(occurred_at, now)

    resolved_invoices: list[InvoiceContextInfo] = []
    for inv_id in _dedupe_uuids(invoice_ids):
        inv = resolve_invoice_context(actor.business_id, inv_id)
        if inv is None:
            raise NotFound("Selected invoice was not found in your business")
        if inv.customer_id != customer.id:
            raise ValidationFailed(
                "Selected invoice belongs to a different customer",
                details={"fields": {"invoice_ids": "Invoice belongs to a different customer"}},
            )
        resolved_invoices.append(inv)

    resolved_evidence: list[EvidenceRefInfo] = []
    for ev_id in _dedupe_uuids(evidence_ids):
        ev = resolve_evidence_ref(actor.business_id, ev_id)
        if ev is None:
            raise NotFound("Selected evidence file was not found or was marked removed")
        resolved_evidence.append(ev)

    with transaction.atomic():
        reminder: FollowUpReminder | None = None
        if reminder_id is not None:
            try:
                reminder = FollowUpReminder.objects.select_for_update().get(
                    business_id=actor.business_id, id=reminder_id
                )
            except FollowUpReminder.DoesNotExist as exc:
                raise NotFound("Follow-up reminder not found") from exc
            if reminder.customer_id != customer.id:
                raise ValidationFailed(
                    "Reminder belongs to a different customer",
                    details={"fields": {"reminder_id": "Customer mismatch"}},
                )

        entry = CommunicationEntry.objects.create(
            business_id=actor.business_id,
            customer=customer,
            contact=contact,
            channel=clean_channel,
            direction=clean_direction,
            outcome=clean_outcome,
            occurred_at=safe_occurred,
            summary=clean_summary,
            created_by_email=actor.actor_email,
        )

        for inv in resolved_invoices:
            CommunicationInvoiceLink.objects.create(
                business_id=actor.business_id,
                entry=entry,
                invoice_id=inv.id,
                invoice_number=inv.invoice_number,
            )

        for ev in resolved_evidence:
            CommunicationEvidenceLink.objects.create(
                business_id=actor.business_id,
                entry=entry,
                evidence_id=ev.id,
                evidence_title=ev.title[:200],
                short_sha256=ev.short_sha256[:32],
                is_audio=ev.is_audio,
            )

        if reminder is not None and reminder.status == ReminderStatus.OPEN:
            reminder.status = ReminderStatus.DONE
            reminder.completed_at = now
            reminder.completed_by_email = actor.actor_email
            reminder.completion_entry = entry
            reminder.save(
                update_fields=[
                    "status",
                    "completed_at",
                    "completed_by_email",
                    "completion_entry",
                    "updated_at",
                ]
            )
            record_audit_event(
                business_id=actor.business_id,
                actor_user_id=actor.user_id,
                actor_email=actor.actor_email,
                action="reminder.completed",
                target_type="reminder",
                target_id=reminder.id,
                summary=f"Completed reminder for {customer.name} via logged follow-up",
                changes={"communication_entry_id": str(entry.id)},
                request_id=request_id,
                ip_address=ip_address,
            )

        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="communication.logged",
            target_type="communication",
            target_id=entry.id,
            summary=f"Logged {entry.get_channel_display()} follow-up with {customer.name}",
            changes={
                "customer_id": str(customer.id),
                "channel": clean_channel,
                "direction": clean_direction,
                "outcome": clean_outcome,
                "occurred_at": safe_occurred.isoformat(),
                "invoice_numbers": [inv.invoice_number for inv in resolved_invoices],
                "evidence_count": len(resolved_evidence),
            },
            request_id=request_id,
            ip_address=ip_address,
        )

    return get_communication_detail(actor, entry.id, record_view=False)


def amend_communication(
    actor: ActorContext,
    entry_id: UUID,
    *,
    reason: str,
    summary: str | None = None,
    outcome: str | None = None,
    channel: str | None = None,
    direction: str | None = None,
    contact_id: UUID | None = None,
    occurred_at: datetime | None = None,
    request_id: str = "",
    ip_address: str | None = None,
) -> CommunicationEntry:
    """Append a visible correction without modifying the saved original entry."""
    clean_reason = " ".join(reason.split())[:MAX_REASON_LEN]
    if not clean_reason:
        raise ValidationFailed(
            "Enter a reason for amending this log entry",
            details={"fields": {"reason": "Reason is required"}},
        )

    entry = CommunicationEntry.objects.for_business(actor.business_id).get_for_business(
        actor.business_id, entry_id
    )

    clean_summary = validate_summary(summary) if summary is not None else ""
    clean_outcome = validate_outcome(outcome) if outcome is not None else ""
    clean_channel = validate_channel(channel) if channel is not None else ""
    clean_direction = validate_direction(direction) if direction is not None else ""
    new_contact: CustomerContact | None = None
    if contact_id is not None:
        _, new_contact = _resolve_customer_and_contact(
            actor.business_id, entry.customer_id, contact_id
        )

    safe_occurred: datetime | None = None
    if occurred_at is not None:
        validated = validate_occurred_at(occurred_at, reference_now=entry.recorded_at)
        safe_occurred = entry.recorded_at if validated > entry.recorded_at else validated

    if not any(
        [
            clean_summary,
            clean_outcome,
            clean_channel,
            clean_direction,
            new_contact is not None,
            safe_occurred is not None,
        ]
    ):
        raise ValidationFailed(
            "Specify at least one corrected field alongside your reason",
            details={"fields": {"summary": "Provide a corrected summary, outcome, or detail"}},
        )

    changes: dict[str, object] = {"reason": clean_reason}
    if clean_summary:
        changes["summary"] = {"original": entry.summary, "amended": clean_summary}
    if clean_outcome:
        changes["outcome"] = {"original": entry.outcome, "amended": clean_outcome}
    if clean_channel:
        changes["channel"] = {"original": entry.channel, "amended": clean_channel}
    if clean_direction:
        changes["direction"] = {"original": entry.direction, "amended": clean_direction}
    if safe_occurred is not None:
        changes["occurred_at"] = {
            "original": entry.occurred_at.isoformat(),
            "amended": safe_occurred.isoformat(),
        }
    if new_contact is not None:
        changes["contact_name"] = new_contact.name

    with transaction.atomic():
        CommunicationAmendment.objects.create(
            business_id=actor.business_id,
            entry=entry,
            reason=clean_reason,
            corrected_channel=clean_channel,
            corrected_direction=clean_direction,
            corrected_outcome=clean_outcome,
            corrected_contact=new_contact,
            corrected_occurred_at=safe_occurred,
            corrected_summary=clean_summary,
            amended_by_email=actor.actor_email,
        )
        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="communication.amended",
            target_type="communication",
            target_id=entry.id,
            summary=f"Amended follow-up log: {clean_reason}",
            changes=changes,
            request_id=request_id,
            ip_address=ip_address,
        )

    return get_communication_detail(actor, entry.id, record_view=False)


def _base_entries_qs(business_id: UUID) -> QuerySet[CommunicationEntry]:
    return (
        CommunicationEntry.objects.for_business(business_id)
        .select_related("customer", "contact")
        .prefetch_related(
            "invoice_links",
            "evidence_links",
            "amendments",
            "amendments__corrected_contact",
        )
    )


def get_communication_detail(
    actor: ActorContext,
    entry_id: UUID,
    *,
    record_view: bool = True,
    request_id: str = "",
    ip_address: str | None = None,
) -> CommunicationEntry:
    """Load one communication entry for own business and optionally log personal-data read."""
    try:
        entry = _base_entries_qs(actor.business_id).get(id=entry_id)
    except CommunicationEntry.DoesNotExist as exc:
        raise NotFound("Communication entry not found") from exc

    if record_view:
        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="communication.viewed",
            target_type="communication",
            target_id=entry.id,
            summary=f"Viewed {entry.get_channel_display()} log for {entry.customer.name}",
            changes={"customer_id": str(entry.customer_id)},
            request_id=request_id,
            ip_address=ip_address,
        )
    return entry


def list_communications(
    actor: ActorContext,
    *,
    customer_id: UUID | None = None,
    invoice_id: UUID | None = None,
    channel: str = "",
    outcome: str = "",
    query: str = "",
    record_view: bool = False,
    request_id: str = "",
    ip_address: str | None = None,
) -> list[CommunicationEntry]:
    """List chronological communication history filtered cleanly within the actor's business."""
    qs = _base_entries_qs(actor.business_id)
    if customer_id is not None:
        Customer.objects.get_for_business(actor.business_id, customer_id)
        qs = qs.filter(customer_id=customer_id)
    if invoice_id is not None:
        qs = qs.filter(invoice_links__invoice_id=invoice_id).distinct()
    if channel.strip():
        qs = qs.filter(channel=validate_channel(channel))
    if outcome.strip():
        qs = qs.filter(outcome=validate_outcome(outcome))
    q = query.strip()
    if q:
        qs = qs.filter(
            Q(summary__icontains=q)
            | Q(customer__name__icontains=q)
            | Q(contact__name__icontains=q)
            | Q(invoice_links__invoice_number__icontains=q)
        ).distinct()

    rows = list(qs[:200])
    if record_view:
        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="communication.history_viewed",
            target_type="customer" if customer_id else "communication",
            target_id=customer_id or invoice_id,
            summary=f"Viewed communication history ({len(rows)} entries)",
            changes={
                "customer_id": str(customer_id) if customer_id else None,
                "invoice_id": str(invoice_id) if invoice_id else None,
                "count": len(rows),
            },
            request_id=request_id,
            ip_address=ip_address,
        )
    return rows


def create_reminder(
    actor: ActorContext,
    *,
    customer_id: UUID,
    due_date: date,
    note: str,
    invoice_id: UUID | None = None,
    request_id: str = "",
    ip_address: str | None = None,
) -> ReminderRow:
    """Create a follow-up reminder note tied to a customer and optionally one invoice."""
    customer = Customer.objects.get_for_business(actor.business_id, customer_id)
    clean_note = " ".join(note.split())[:MAX_REMINDER_NOTE_LEN]
    if not clean_note:
        raise ValidationFailed(
            "Enter a brief reminder note",
            details={"fields": {"note": "Note is required"}},
        )

    invoice_label = ""
    if invoice_id is not None:
        inv = resolve_invoice_context(actor.business_id, invoice_id)
        if inv is None:
            raise NotFound("Selected invoice was not found in your business")
        if inv.customer_id != customer.id:
            raise ValidationFailed(
                "Selected invoice belongs to a different customer",
                details={"fields": {"invoice_id": "Invoice belongs to a different customer"}},
            )
        invoice_label = inv.invoice_number

    with transaction.atomic():
        rem = FollowUpReminder.objects.create(
            business_id=actor.business_id,
            customer=customer,
            invoice_id=invoice_id,
            invoice_label=invoice_label,
            due_date=due_date,
            note=clean_note,
            status=ReminderStatus.OPEN,
            created_by_email=actor.actor_email,
        )
        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="reminder.created",
            target_type="reminder",
            target_id=rem.id,
            summary=f"Set follow-up reminder for {customer.name} on {due_date.isoformat()}",
            changes={
                "customer_id": str(customer.id),
                "invoice_id": str(invoice_id) if invoice_id else None,
                "due_date": due_date.isoformat(),
                "note": clean_note,
            },
            request_id=request_id,
            ip_address=ip_address,
        )

    today = ist_today()
    loaded = (
        FollowUpReminder.objects.for_business(actor.business_id)
        .select_related("customer")
        .get(id=rem.id)
    )
    bucket = classify_reminder_bucket(loaded.due_date, today_ist=today)
    return ReminderRow(reminder=loaded, bucket=bucket)


def list_reminders(
    actor: ActorContext,
    *,
    status: str = "open",
    bucket: str = "",
    customer_id: UUID | None = None,
    invoice_id: UUID | None = None,
    today: date | None = None,
) -> ReminderListResult:
    """List reminders classified cleanly against Asia/Kolkata today."""
    ref_today = today or ist_today()
    qs = FollowUpReminder.objects.for_business(actor.business_id).select_related("customer")
    if customer_id is not None:
        qs = qs.filter(customer_id=customer_id)
    if invoice_id is not None:
        qs = qs.filter(invoice_id=invoice_id)

    clean_status = status.strip().lower()
    if clean_status and clean_status != "all":
        if clean_status not in (ReminderStatus.OPEN, ReminderStatus.DONE, ReminderStatus.CANCELLED):
            raise ValidationFailed("Invalid reminder status filter")
        qs = qs.filter(status=clean_status)

    all_rows = list(qs[:200])
    overdue_count = 0
    due_today_count = 0
    due_tomorrow_count = 0
    classified: list[ReminderRow] = []

    clean_bucket = bucket.strip().lower()
    for rem in all_rows:
        rem_bucket = classify_reminder_bucket(rem.due_date, today_ist=ref_today)
        if rem.status == ReminderStatus.OPEN:
            if rem_bucket == "overdue":
                overdue_count += 1
            elif rem_bucket == "due_today":
                due_today_count += 1
            elif rem_bucket == "due_tomorrow":
                due_tomorrow_count += 1
        if clean_bucket and rem_bucket != clean_bucket:
            continue
        classified.append(ReminderRow(reminder=rem, bucket=rem_bucket))

    return ReminderListResult(
        items=classified,
        today_ist=ref_today,
        overdue_count=overdue_count,
        due_today_count=due_today_count,
        due_tomorrow_count=due_tomorrow_count,
    )


def _update_reminder_status(
    actor: ActorContext,
    reminder_id: UUID,
    *,
    target_status: str,
    completion_entry_id: UUID | None = None,
    request_id: str = "",
    ip_address: str | None = None,
) -> ReminderRow:
    now = utc_now()
    with transaction.atomic():
        try:
            rem = (
                FollowUpReminder.objects.select_for_update()
                .select_related("customer")
                .get(business_id=actor.business_id, id=reminder_id)
            )
        except FollowUpReminder.DoesNotExist as exc:
            raise NotFound("Follow-up reminder not found") from exc

        if rem.status != ReminderStatus.OPEN:
            raise Conflict("This reminder is already closed")

        entry: CommunicationEntry | None = None
        if completion_entry_id is not None:
            entry = CommunicationEntry.objects.get_for_business(
                actor.business_id, completion_entry_id
            )
            if entry.customer_id != rem.customer_id:
                raise ValidationFailed("Communication entry belongs to a different customer")

        rem.status = target_status
        rem.completed_at = now
        rem.completed_by_email = actor.actor_email
        rem.completion_entry = entry
        rem.save(
            update_fields=[
                "status",
                "completed_at",
                "completed_by_email",
                "completion_entry",
                "updated_at",
            ]
        )

        action = (
            "reminder.completed" if target_status == ReminderStatus.DONE else "reminder.cancelled"
        )
        verb = "Completed" if target_status == ReminderStatus.DONE else "Cancelled"
        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action=action,
            target_type="reminder",
            target_id=rem.id,
            summary=f"{verb} reminder for {rem.customer.name} ({rem.due_date.isoformat()})",
            changes={"note": rem.note},
            request_id=request_id,
            ip_address=ip_address,
        )

    return ReminderRow(
        reminder=rem,
        bucket=classify_reminder_bucket(rem.due_date, today_ist=ist_today()),
    )


def complete_reminder(
    actor: ActorContext,
    reminder_id: UUID,
    *,
    completion_entry_id: UUID | None = None,
    request_id: str = "",
    ip_address: str | None = None,
) -> ReminderRow:
    return _update_reminder_status(
        actor,
        reminder_id,
        target_status=ReminderStatus.DONE,
        completion_entry_id=completion_entry_id,
        request_id=request_id,
        ip_address=ip_address,
    )


def cancel_reminder(
    actor: ActorContext,
    reminder_id: UUID,
    *,
    request_id: str = "",
    ip_address: str | None = None,
) -> ReminderRow:
    return _update_reminder_status(
        actor,
        reminder_id,
        target_status=ReminderStatus.CANCELLED,
        request_id=request_id,
        ip_address=ip_address,
    )


def build_message_drafts(
    actor: ActorContext,
    *,
    invoice_id: UUID,
    lang: str = "en",
) -> tuple[InvoiceContextInfo, list[RenderedFollowUpDraft]]:
    """Populate courteous copy-only follow-up wordings for one tenant-owned invoice."""
    inv = resolve_invoice_context(actor.business_id, invoice_id, today=ist_today())
    if inv is None:
        raise NotFound("Invoice not found")
    biz = get_business_for_actor(actor)
    drafts = [
        render_follow_up_message(
            key,
            business_name=biz.name,
            customer_name=inv.customer_name,
            invoice_number=inv.invoice_number,
            invoice_date=inv.invoice_date,
            due_date=inv.due_date,
            balance_inr=inv.balance_inr,
            days_late=inv.days_late,
            lang=lang,
        )
        for key in MESSAGE_TEMPLATE_KEYS
    ]
    return inv, drafts
