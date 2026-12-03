from __future__ import annotations

from typing import Any, ClassVar

from django.db import models
from django.db.models import F, Q

from apps.businesses.models import (
    BusinessScopedManager,
    BusinessScopedModel,
    BusinessScopedQuerySet,
)
from apps.core.domain.errors import PermissionDenied
from apps.core.models import TimestampedModel


class EvidenceType(models.TextChoices):
    PURCHASE_ORDER = "purchase_order", "Purchase order"
    DELIVERY_PROOF = "delivery_proof", "Delivery proof"
    CHAT_SCREENSHOT = "chat_screenshot", "Chat screenshot"
    EMAIL = "email", "Email"
    BANK_STATEMENT = "bank_statement", "Bank statement"
    OTHER = "other", "Other"


class EvidenceTargetType(models.TextChoices):
    CUSTOMER = "customer", "Customer"
    TRANSACTION = "transaction", "Transaction"
    INVOICE = "invoice", "Invoice"
    PAYMENT = "payment", "Payment"


class AppendOnlyBlobQuerySet(models.QuerySet["StoredBlob"]):
    """Blocks bulk updates and deletes on content-addressed stored blobs."""

    def update(self, **kwargs: Any) -> int:
        raise PermissionDenied("Stored evidence blobs are immutable and cannot be modified")

    def delete(self) -> tuple[int, dict[str, int]]:
        raise PermissionDenied("Stored evidence blobs cannot be deleted")


class AppendOnlyBlobManager(models.Manager["StoredBlob"]):
    def get_queryset(self) -> AppendOnlyBlobQuerySet:
        return AppendOnlyBlobQuerySet(self.model, using=self._db)


class StoredBlob(TimestampedModel):
    """Content-addressed physical blob on private storage (append-only, never overwritten)."""

    sha256 = models.CharField(max_length=64, unique=True)
    byte_size = models.PositiveBigIntegerField()
    detected_mime = models.CharField(max_length=127)
    storage_relpath = models.CharField(max_length=128, unique=True)

    objects: ClassVar[AppendOnlyBlobManager] = AppendOnlyBlobManager()

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(byte_size__gt=0), name="ck_blob_size_positive"),
            models.CheckConstraint(
                condition=Q(sha256__regex=r"^[0-9a-f]{64}$"),
                name="ck_blob_sha256_hex64",
            ),
        ]

    def __str__(self) -> str:
        return f"Blob {self.sha256[:12]} ({self.byte_size} bytes)"

    def save(self, *args: Any, **kwargs: Any) -> None:
        if not self._state.adding:
            raise PermissionDenied("Stored evidence blobs are immutable and cannot be modified")
        super().save(*args, **kwargs)

    def delete(self, *args: Any, **kwargs: Any) -> tuple[int, dict[str, int]]:
        raise PermissionDenied("Stored evidence blobs cannot be deleted")


class EvidenceItemQuerySet(BusinessScopedQuerySet["EvidenceItem"]):
    """Prevents hard deletion of evidence items; use mark_evidence_removed instead."""

    def delete(self) -> tuple[int, dict[str, int]]:
        raise PermissionDenied("Evidence records cannot be hard-deleted; mark removed instead")


class EvidenceItemManager(BusinessScopedManager["EvidenceItem"]):
    def get_queryset(self) -> EvidenceItemQuerySet:
        return EvidenceItemQuerySet(self.model, using=self._db)


class EvidenceItem(BusinessScopedModel):
    """Business-owned proof record bound to an immutable SHA-256 and private CAS blob."""

    blob = models.ForeignKey(StoredBlob, on_delete=models.PROTECT, related_name="items")
    sha256 = models.CharField(max_length=64, db_index=True)
    byte_size = models.PositiveBigIntegerField()
    detected_mime = models.CharField(max_length=127)
    original_filename = models.CharField(max_length=255)
    title = models.CharField(max_length=200)
    evidence_type = models.CharField(
        max_length=32, choices=EvidenceType.choices, default=EvidenceType.OTHER
    )
    document_date = models.DateField()
    notes = models.TextField(blank=True, default="")
    derived_from = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="derived_versions",
    )
    derivation_note = models.CharField(max_length=200, blank=True, default="")
    last_verified_at = models.DateTimeField(null=True, blank=True)
    last_verified_ok = models.BooleanField(null=True, blank=True)
    removed_at = models.DateTimeField(null=True, blank=True, db_index=True)
    removed_by_email = models.CharField(max_length=254, blank=True, default="")
    removal_reason = models.CharField(max_length=200, blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    objects: ClassVar[EvidenceItemManager] = EvidenceItemManager()

    class Meta:
        ordering = ["-recorded_at", "-id"]
        indexes = [
            models.Index(fields=["business", "removed_at", "-recorded_at"], name="idx_ev_biz_rem"),
            models.Index(fields=["business", "evidence_type"], name="idx_ev_biz_type"),
        ]
        constraints = [
            models.CheckConstraint(condition=~Q(title=""), name="ck_ev_title_nonempty"),
            models.CheckConstraint(
                condition=~Q(original_filename=""), name="ck_ev_filename_nonempty"
            ),
            models.CheckConstraint(condition=Q(byte_size__gt=0), name="ck_ev_size_positive"),
            models.CheckConstraint(
                condition=Q(sha256__regex=r"^[0-9a-f]{64}$"),
                name="ck_ev_sha256_hex64",
            ),
            models.CheckConstraint(
                condition=Q(derived_from__isnull=True) | ~Q(derived_from=F("id")),
                name="ck_ev_not_self_derived",
            ),
            models.CheckConstraint(
                condition=Q(removed_at__isnull=True) | ~Q(removal_reason=""),
                name="ck_ev_removed_has_reason",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.title} ({self.sha256[:12]})"

    def delete(self, *args: Any, **kwargs: Any) -> tuple[int, dict[str, int]]:
        raise PermissionDenied("Evidence records cannot be hard-deleted; mark removed instead")


class EvidenceLinkManager(BusinessScopedManager["EvidenceLink"]):
    """Typed tenant-scoped manager for links connecting evidence to business records."""


class EvidenceLink(BusinessScopedModel):
    """Links an EvidenceItem to an invoice, payment, transaction, or customer."""

    evidence = models.ForeignKey(EvidenceItem, on_delete=models.PROTECT, related_name="links")
    target_type = models.CharField(max_length=24, choices=EvidenceTargetType.choices)
    target_id = models.UUIDField(db_index=True)
    target_label = models.CharField(max_length=255, blank=True, default="")
    created_by_email = models.CharField(max_length=254, blank=True, default="")

    objects: ClassVar[EvidenceLinkManager] = EvidenceLinkManager()

    class Meta:
        ordering = ["-recorded_at", "-id"]
        indexes = [
            models.Index(
                fields=["business", "target_type", "target_id"], name="idx_evlink_biz_target"
            ),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["business", "evidence", "target_type", "target_id"],
                name="uq_evlink_unique_target",
            ),
            models.CheckConstraint(
                condition=~Q(target_type=""), name="ck_evlink_target_type_nonempty"
            ),
        ]

    def __str__(self) -> str:
        return f"{self.evidence_id} -> {self.target_type}:{self.target_id}"
