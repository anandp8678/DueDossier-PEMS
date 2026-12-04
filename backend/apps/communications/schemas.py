from datetime import date, datetime
from uuid import UUID

from ninja import Schema
from pydantic import ConfigDict


class CommunicationInvoiceLinkOut(Schema):
    id: UUID
    invoice_id: UUID
    invoice_number: str


class CommunicationEvidenceLinkOut(Schema):
    id: UUID
    evidence_id: UUID
    evidence_title: str
    short_sha256: str
    is_audio: bool


class CommunicationAmendmentOut(Schema):
    id: UUID
    reason: str
    corrected_channel: str
    corrected_direction: str
    corrected_outcome: str
    corrected_contact_id: UUID | None
    corrected_contact_name: str
    corrected_occurred_at: datetime | None
    corrected_summary: str
    amended_by_email: str
    recorded_at: datetime


class CommunicationEntryOut(Schema):
    id: UUID
    customer_id: UUID
    customer_name: str
    contact_id: UUID | None
    contact_name: str
    contact_phone: str
    contact_role: str
    channel: str
    direction: str
    outcome: str
    occurred_at: datetime
    recorded_at: datetime
    summary: str
    effective_channel: str
    effective_direction: str
    effective_outcome: str
    effective_occurred_at: datetime
    effective_summary: str
    effective_contact_id: UUID | None
    effective_contact_name: str
    has_amendments: bool
    has_audio_recording: bool
    recording_consent_notice: str
    created_by_email: str
    invoice_links: list[CommunicationInvoiceLinkOut]
    evidence_links: list[CommunicationEvidenceLinkOut]
    amendments: list[CommunicationAmendmentOut]


class CommunicationListOut(Schema):
    items: list[CommunicationEntryOut]
    total: int


class CommunicationCreateIn(Schema):
    model_config = ConfigDict(extra="forbid")

    customer_id: UUID
    channel: str
    direction: str
    outcome: str
    occurred_at: datetime
    summary: str
    contact_id: UUID | None = None
    invoice_ids: list[UUID] = []
    evidence_ids: list[UUID] = []
    reminder_id: UUID | None = None


class CommunicationAmendIn(Schema):
    model_config = ConfigDict(extra="forbid")

    reason: str
    summary: str | None = None
    outcome: str | None = None
    channel: str | None = None
    direction: str | None = None
    contact_id: UUID | None = None
    occurred_at: datetime | None = None


class ReminderOut(Schema):
    id: UUID
    customer_id: UUID
    customer_name: str
    invoice_id: UUID | None
    invoice_label: str
    due_date: date
    bucket: str
    note: str
    status: str
    completed_at: datetime | None
    completed_by_email: str
    completion_entry_id: UUID | None
    created_by_email: str
    recorded_at: datetime


class ReminderListOut(Schema):
    items: list[ReminderOut]
    total: int
    today_ist: date
    overdue_count: int
    due_today_count: int
    due_tomorrow_count: int


class ReminderCreateIn(Schema):
    model_config = ConfigDict(extra="forbid")

    customer_id: UUID
    due_date: date
    note: str
    invoice_id: UUID | None = None


class ReminderCompleteIn(Schema):
    model_config = ConfigDict(extra="forbid")

    completion_entry_id: UUID | None = None


class MessageDraftOut(Schema):
    key: str
    label: str
    subject: str
    body: str
    lang: str


class MessageTemplatesOut(Schema):
    invoice_id: UUID
    invoice_number: str
    customer_id: UUID
    customer_name: str
    balance_inr: str
    due_date: date
    days_late: int
    drafts: list[MessageDraftOut]
