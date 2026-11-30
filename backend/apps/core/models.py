import uuid
from typing import Any, ClassVar

from django.db import models

from apps.core.domain.errors import PermissionDenied


class ImmutableAuditError(PermissionDenied):
    """Raised when code attempts to alter or delete an append-only audit record."""

    code = "immutable_audit_record"
    status = 403


class UUIDModel(models.Model):
    """Abstract base: UUID primary key (no guessable ids)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    class Meta:
        abstract = True


class TimestampedModel(UUIDModel):
    """`recorded_at` = when the system learned it (UTC). The 'occurred' date is per-model."""

    recorded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        abstract = True


class AuditEventQuerySet(models.QuerySet["AuditEvent"]):
    """Blocks bulk updates and deletes on the immutable audit diary."""

    def update(self, **kwargs: Any) -> int:
        raise ImmutableAuditError("Audit diary records are immutable and cannot be modified")

    def delete(self) -> tuple[int, dict[str, int]]:
        raise ImmutableAuditError("Audit diary records are immutable and cannot be deleted")


class AuditEventManager(models.Manager["AuditEvent"]):
    def get_queryset(self) -> AuditEventQuerySet:
        return AuditEventQuerySet(self.model, using=self._db)


class AuditEvent(UUIDModel):
    """Append-only diary of security and business actions (immutable in Python and PostgreSQL)."""

    business_id = models.UUIDField(null=True, blank=True, db_index=True)
    actor_user_id = models.UUIDField(null=True, blank=True, db_index=True)
    actor_email = models.CharField(max_length=254, blank=True, default="")
    action = models.CharField(max_length=64, db_index=True)
    target_type = models.CharField(max_length=64)
    target_id = models.UUIDField(null=True, blank=True)
    summary = models.CharField(max_length=255)
    changes = models.JSONField(default=dict, blank=True)
    request_id = models.CharField(max_length=64, blank=True, default="")
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    recorded_at = models.DateTimeField(auto_now_add=True, db_index=True)

    objects: ClassVar[AuditEventManager] = AuditEventManager()

    class Meta:
        ordering = ["-recorded_at", "-id"]
        indexes = [
            models.Index(fields=["business_id", "-recorded_at"], name="idx_audit_biz_recorded"),
        ]

    def __str__(self) -> str:
        ts = self.recorded_at.isoformat() if self.recorded_at else "unsaved"
        return f"{self.action} ({ts})"

    def save(self, *args: Any, **kwargs: Any) -> None:
        if not self._state.adding:
            raise ImmutableAuditError("Audit diary records are immutable and cannot be modified")
        super().save(*args, **kwargs)

    def delete(self, *args: Any, **kwargs: Any) -> tuple[int, dict[str, int]]:
        raise ImmutableAuditError("Audit diary records are immutable and cannot be deleted")
