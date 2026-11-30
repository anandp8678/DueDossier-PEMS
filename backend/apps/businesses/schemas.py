from datetime import datetime
from typing import Any
from uuid import UUID

from ninja import Schema
from pydantic import ConfigDict


class BusinessOut(Schema):
    id: UUID
    name: str
    enterprise_type: str
    gstin: str
    udyam_number: str
    recorded_at: datetime
    updated_at: datetime


class BusinessUpdateIn(Schema):
    model_config = ConfigDict(extra="forbid")

    name: str | None = None
    enterprise_type: str | None = None
    gstin: str | None = None
    udyam_number: str | None = None


class AuditEventOut(Schema):
    id: UUID
    action: str
    target_type: str
    target_id: UUID | None
    actor_email: str
    summary: str
    changes: dict[str, Any]
    request_id: str
    recorded_at: datetime


class AuditListOut(Schema):
    items: list[AuditEventOut]
    total: int
