"""Append-only action diary service helpers."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from apps.core.models import AuditEvent


def compute_field_diff(before: dict[str, str], after: dict[str, str]) -> dict[str, dict[str, str]]:
    """Return {field: {'before': old, 'after': new}} for fields that actually changed."""
    diff: dict[str, dict[str, str]] = {}
    for field, new_val in after.items():
        old_val = before.get(field, "")
        if old_val != new_val:
            diff[field] = {"before": old_val, "after": new_val}
    return diff


def record_audit_event(
    *,
    action: str,
    target_type: str,
    summary: str,
    business_id: UUID | None = None,
    actor_user_id: UUID | None = None,
    actor_email: str = "",
    target_id: UUID | None = None,
    changes: dict[str, Any] | None = None,
    request_id: str = "",
    ip_address: str | None = None,
) -> AuditEvent:
    """Append a single immutable audit event to the diary."""
    return AuditEvent.objects.create(
        business_id=business_id,
        actor_user_id=actor_user_id,
        actor_email=actor_email,
        action=action,
        target_type=target_type,
        target_id=target_id,
        summary=summary[:255],
        changes=changes or {},
        request_id=request_id[:64],
        ip_address=ip_address,
    )


def list_audit_events_for_business(
    business_id: UUID,
    *,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[AuditEvent], int]:
    """Return paginated diary entries belonging strictly to `business_id`."""
    clamped_limit = max(1, min(limit, 100))
    clamped_offset = max(0, offset)
    qs = AuditEvent.objects.filter(business_id=business_id).order_by("-recorded_at", "-id")
    total = qs.count()
    items = list(qs[clamped_offset : clamped_offset + clamped_limit])
    return items, total
