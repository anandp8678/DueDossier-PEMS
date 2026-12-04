from __future__ import annotations

from uuid import UUID

from django.http import HttpRequest
from ninja import Router, Status

from apps.communications.models import CommunicationAmendment, CommunicationEntry
from apps.communications.schemas import (
    CommunicationAmendIn,
    CommunicationAmendmentOut,
    CommunicationCreateIn,
    CommunicationEntryOut,
    CommunicationEvidenceLinkOut,
    CommunicationInvoiceLinkOut,
    CommunicationListOut,
    MessageDraftOut,
    MessageTemplatesOut,
    ReminderCompleteIn,
    ReminderCreateIn,
    ReminderListOut,
    ReminderOut,
)
from apps.communications.services import (
    ReminderRow,
    amend_communication,
    build_message_drafts,
    cancel_reminder,
    complete_reminder,
    create_reminder,
    get_communication_detail,
    list_communications,
    list_reminders,
    log_communication,
)
from apps.core.context import get_actor, get_client_ip
from apps.core.domain.evidence import RECORDING_CONSENT_NOTICE

router = Router(tags=["communications"])


def _to_amendment_out(am: CommunicationAmendment) -> CommunicationAmendmentOut:
    return CommunicationAmendmentOut(
        id=am.id,
        reason=am.reason,
        corrected_channel=am.corrected_channel,
        corrected_direction=am.corrected_direction,
        corrected_outcome=am.corrected_outcome,
        corrected_contact_id=am.corrected_contact_id,
        corrected_contact_name=am.corrected_contact.name if am.corrected_contact else "",
        corrected_occurred_at=am.corrected_occurred_at,
        corrected_summary=am.corrected_summary,
        amended_by_email=am.amended_by_email,
        recorded_at=am.recorded_at,
    )


def _to_entry_out(entry: CommunicationEntry) -> CommunicationEntryOut:
    amendments = list(entry.amendments.all())
    eff_channel = entry.channel
    eff_direction = entry.direction
    eff_outcome = entry.outcome
    eff_occurred_at = entry.occurred_at
    eff_summary = entry.summary
    eff_contact_id = entry.contact_id
    eff_contact_name = entry.contact.name if entry.contact else ""

    for am in amendments:
        if am.corrected_channel:
            eff_channel = am.corrected_channel
        if am.corrected_direction:
            eff_direction = am.corrected_direction
        if am.corrected_outcome:
            eff_outcome = am.corrected_outcome
        if am.corrected_occurred_at is not None:
            eff_occurred_at = am.corrected_occurred_at
        if am.corrected_summary:
            eff_summary = am.corrected_summary
        if am.corrected_contact is not None:
            eff_contact_id = am.corrected_contact_id
            eff_contact_name = am.corrected_contact.name

    ev_links = [
        CommunicationEvidenceLinkOut(
            id=ev.id,
            evidence_id=ev.evidence_id,
            evidence_title=ev.evidence_title,
            short_sha256=ev.short_sha256,
            is_audio=ev.is_audio,
        )
        for ev in entry.evidence_links.all()
    ]
    has_audio = any(ev.is_audio for ev in ev_links)

    return CommunicationEntryOut(
        id=entry.id,
        customer_id=entry.customer_id,
        customer_name=entry.customer.name,
        contact_id=entry.contact_id,
        contact_name=entry.contact.name if entry.contact else "",
        contact_phone=entry.contact.phone if entry.contact else "",
        contact_role=entry.contact.role if entry.contact else "",
        channel=entry.channel,
        direction=entry.direction,
        outcome=entry.outcome,
        occurred_at=entry.occurred_at,
        recorded_at=entry.recorded_at,
        summary=entry.summary,
        effective_channel=eff_channel,
        effective_direction=eff_direction,
        effective_outcome=eff_outcome,
        effective_occurred_at=eff_occurred_at,
        effective_summary=eff_summary,
        effective_contact_id=eff_contact_id,
        effective_contact_name=eff_contact_name,
        has_amendments=len(amendments) > 0,
        has_audio_recording=has_audio,
        recording_consent_notice=RECORDING_CONSENT_NOTICE if has_audio else "",
        created_by_email=entry.created_by_email,
        invoice_links=[
            CommunicationInvoiceLinkOut(
                id=inv.id,
                invoice_id=inv.invoice_id,
                invoice_number=inv.invoice_number,
            )
            for inv in entry.invoice_links.all()
        ],
        evidence_links=ev_links,
        amendments=[_to_amendment_out(am) for am in amendments],
    )


def _to_reminder_out(row: ReminderRow) -> ReminderOut:
    r = row.reminder
    return ReminderOut(
        id=r.id,
        customer_id=r.customer_id,
        customer_name=r.customer.name,
        invoice_id=r.invoice_id,
        invoice_label=r.invoice_label,
        due_date=r.due_date,
        bucket=row.bucket,
        note=r.note,
        status=r.status,
        completed_at=r.completed_at,
        completed_by_email=r.completed_by_email,
        completion_entry_id=r.completion_entry_id,
        created_by_email=r.created_by_email,
        recorded_at=r.recorded_at,
    )


@router.get("", response=CommunicationListOut, summary="List follow-up logs for own business")
def list_communications_view(
    request: HttpRequest,
    customer_id: UUID | None = None,
    invoice_id: UUID | None = None,
    channel: str = "",
    outcome: str = "",
    q: str = "",
    record_view: bool = False,
) -> CommunicationListOut:
    actor = get_actor(request)
    rows = list_communications(
        actor,
        customer_id=customer_id,
        invoice_id=invoice_id,
        channel=channel,
        outcome=outcome,
        query=q,
        record_view=record_view,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    out = [_to_entry_out(row) for row in rows]
    return CommunicationListOut(items=out, total=len(out))


@router.post("", response={201: CommunicationEntryOut}, summary="Log a follow-up communication")
def log_communication_view(
    request: HttpRequest, payload: CommunicationCreateIn
) -> Status[CommunicationEntryOut]:
    actor = get_actor(request)
    entry = log_communication(
        actor,
        customer_id=payload.customer_id,
        channel=payload.channel,
        direction=payload.direction,
        outcome=payload.outcome,
        occurred_at=payload.occurred_at,
        summary=payload.summary,
        contact_id=payload.contact_id,
        invoice_ids=payload.invoice_ids,
        evidence_ids=payload.evidence_ids,
        reminder_id=payload.reminder_id,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return Status(201, _to_entry_out(entry))


# Static subpaths MUST stay registered above /{entry_id}.
@router.get("/reminders", response=ReminderListOut, summary="List follow-up reminders in IST")
def list_reminders_view(
    request: HttpRequest,
    status: str = "open",
    bucket: str = "",
    customer_id: UUID | None = None,
    invoice_id: UUID | None = None,
) -> ReminderListOut:
    actor = get_actor(request)
    res = list_reminders(
        actor,
        status=status,
        bucket=bucket,
        customer_id=customer_id,
        invoice_id=invoice_id,
    )
    out = [_to_reminder_out(row) for row in res.items]
    return ReminderListOut(
        items=out,
        total=len(out),
        today_ist=res.today_ist,
        overdue_count=res.overdue_count,
        due_today_count=res.due_today_count,
        due_tomorrow_count=res.due_tomorrow_count,
    )


@router.post("/reminders", response={201: ReminderOut}, summary="Create a follow-up reminder")
def create_reminder_view(
    request: HttpRequest, payload: ReminderCreateIn
) -> Status[ReminderOut]:
    actor = get_actor(request)
    row = create_reminder(
        actor,
        customer_id=payload.customer_id,
        due_date=payload.due_date,
        note=payload.note,
        invoice_id=payload.invoice_id,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return Status(201, _to_reminder_out(row))


@router.post(
    "/reminders/{reminder_id}/complete",
    response=ReminderOut,
    summary="Mark a follow-up reminder done",
)
def complete_reminder_view(
    request: HttpRequest, reminder_id: UUID, payload: ReminderCompleteIn | None = None
) -> ReminderOut:
    actor = get_actor(request)
    row = complete_reminder(
        actor,
        reminder_id,
        completion_entry_id=payload.completion_entry_id if payload else None,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_reminder_out(row)


@router.post(
    "/reminders/{reminder_id}/cancel",
    response=ReminderOut,
    summary="Cancel a follow-up reminder",
)
def cancel_reminder_view(request: HttpRequest, reminder_id: UUID) -> ReminderOut:
    actor = get_actor(request)
    row = cancel_reminder(
        actor,
        reminder_id,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_reminder_out(row)


@router.get(
    "/message-templates",
    response=MessageTemplatesOut,
    summary="Render courteous copy-only reminder wordings for an invoice",
)
def message_templates_view(
    request: HttpRequest, invoice_id: UUID, lang: str = "en"
) -> MessageTemplatesOut:
    actor = get_actor(request)
    inv, drafts = build_message_drafts(actor, invoice_id=invoice_id, lang=lang)
    return MessageTemplatesOut(
        invoice_id=inv.id,
        invoice_number=inv.invoice_number,
        customer_id=inv.customer_id,
        customer_name=inv.customer_name,
        balance_inr=inv.balance_inr,
        due_date=inv.due_date,
        days_late=inv.days_late,
        drafts=[
            MessageDraftOut(
                key=d.key,
                label=d.label,
                subject=d.subject,
                body=d.body,
                lang=d.lang,
            )
            for d in drafts
        ],
    )


@router.get(
    "/{entry_id}",
    response=CommunicationEntryOut,
    summary="View one communication log and audit the personal-data view",
)
def get_communication_view(request: HttpRequest, entry_id: UUID) -> CommunicationEntryOut:
    actor = get_actor(request)
    entry = get_communication_detail(
        actor,
        entry_id,
        record_view=True,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_entry_out(entry)


@router.post(
    "/{entry_id}/amend",
    response={201: CommunicationEntryOut},
    summary="Append a visible amendment without overwriting the original log",
)
def amend_communication_view(
    request: HttpRequest, entry_id: UUID, payload: CommunicationAmendIn
) -> Status[CommunicationEntryOut]:
    actor = get_actor(request)
    entry = amend_communication(
        actor,
        entry_id,
        reason=payload.reason,
        summary=payload.summary,
        outcome=payload.outcome,
        channel=payload.channel,
        direction=payload.direction,
        contact_id=payload.contact_id,
        occurred_at=payload.occurred_at,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return Status(201, _to_entry_out(entry))
