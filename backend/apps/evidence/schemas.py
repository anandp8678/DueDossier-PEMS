from datetime import date, datetime
from typing import Any
from uuid import UUID

from ninja import Schema
from pydantic import ConfigDict


class EvidenceLinkOut(Schema):
    id: UUID
    target_type: str
    target_id: UUID
    target_label: str
    target_path: str
    recorded_at: datetime


class EvidenceDerivedSummaryOut(Schema):
    id: UUID
    title: str
    sha256: str
    short_sha256: str
    derivation_note: str
    recorded_at: datetime
    removed_at: datetime | None


class EvidenceItemOut(Schema):
    id: UUID
    title: str
    evidence_type: str
    original_filename: str
    detected_mime: str
    byte_size: int
    sha256: str
    short_sha256: str
    document_date: date
    recorded_at: datetime
    updated_at: datetime
    notes: str
    can_preview_inline: bool
    is_audio: bool = False
    consent_notice: str = ""
    derived_from_id: UUID | None
    derived_from_title: str
    derivation_note: str
    derived_versions: list[EvidenceDerivedSummaryOut]
    last_verified_at: datetime | None
    last_verified_ok: bool | None
    removed_at: datetime | None
    removed_by_email: str
    removal_reason: str
    reused_blob: bool
    integrity_notice: str
    links: list[EvidenceLinkOut]


class EvidenceListOut(Schema):
    items: list[EvidenceItemOut]
    total: int


class EvidenceVerifyOut(Schema):
    item: EvidenceItemOut
    verified: bool
    expected_sha256: str
    computed_sha256: str | None
    verified_at: datetime
    integrity_notice: str


class EvidenceLinkIn(Schema):
    model_config = ConfigDict(extra="forbid")

    target_type: str
    target_id: UUID


class EvidenceRemoveIn(Schema):
    model_config = ConfigDict(extra="forbid")

    reason: str
    confirm_removed: bool


class EvidenceHistoryItemOut(Schema):
    id: UUID
    action: str
    summary: str
    actor_email: str
    changes: dict[str, Any]
    recorded_at: datetime


class EvidenceHistoryOut(Schema):
    items: list[EvidenceHistoryItemOut]
    total: int
