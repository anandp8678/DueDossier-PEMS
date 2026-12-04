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
from apps.parties.models import Customer, CustomerContact


class CommunicationChannel(models.TextChoices):
    PHONE_CALL = "phone_call", "Phone call"
    WHATSAPP = "whatsapp", "WhatsApp"
    SMS = "sms", "SMS"
    EMAIL = "email", "Email"
    IN_PERSON = "in_person", "In-person visit"
    LETTER = "letter", "Letter"
    OTHER = "other", "Other"


class CommunicationDirection(models.TextChoices):
    OUTBOUND = "outbound", "We contacted them"
    INBOUND = "inbound", "They contacted us"


class CommunicationOutcome(models.TextChoices):
    NO_ANSWER = "no_answer", "No answer"
    PROMISED_TO_PAY = "promised_to_pay", "Promised to pay"
    DISPUTED = "disputed", "Disputed"
    ASKED_FOR_DOCUMENTS = "asked_for_documents", "Asked for documents"
    REFUSED = "refused", "Refused"
    PAID = "paid", "Paid"


class ReminderStatus(models.TextChoices):
    OPEN = "open", "Open"
    DONE = "done", "Done"
    CANCELLED = "cancelled", "Cancelled"


class AppendOnlyCommunicationQuerySet(BusinessScopedQuerySet["CommunicationEntry"]):
    """Blocks bulk update and delete on original communication logs."""

    def update(self, **kwargs: Any) -> int:
        raise PermissionDenied(
            "Saved communication entries cannot be edited; add a visible amendment instead"
        )

    def delete(self) -> tuple[int, dict[str, int]]:
        raise PermissionDenied("Saved communication entries cannot be deleted")


class AppendOnlyCommunicationManager(BusinessScopedManager["CommunicationEntry"]):
    def get_queryset(self) -> AppendOnlyCommunicationQuerySet:
        return AppendOnlyCommunicationQuerySet(self.model, using=self._db)


class CommunicationEntry(BusinessScopedModel):
    """Immutable log of a payment follow-up call, message, visit, or letter."""

    customer = models.ForeignKey(
        Customer, on_delete=models.PROTECT, related_name="communications"
    )
    contact = models.ForeignKey(
        CustomerContact,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="communications",
    )
    channel = models.CharField(max_length=24, choices=CommunicationChannel.choices)
    direction = models.CharField(max_length=16, choices=CommunicationDirection.choices)
    outcome = models.CharField(max_length=32, choices=CommunicationOutcome.choices)
    occurred_at = models.DateTimeField(db_index=True)
    summary = models.TextField()
    created_by_email = models.CharField(max_length=254, blank=True, default="")

    objects: ClassVar[AppendOnlyCommunicationManager] = AppendOnlyCommunicationManager()

    class Meta:
        ordering = ["-occurred_at", "-recorded_at", "-id"]
        indexes = [
            models.Index(
                fields=["business", "customer", "-occurred_at"], name="idx_comm_biz_cust_occ"
            ),
            models.Index(fields=["business", "channel", "outcome"], name="idx_comm_biz_chan_out"),
        ]
        constraints = [
            models.CheckConstraint(condition=~Q(summary=""), name="ck_comm_summary_nonempty"),
            models.CheckConstraint(
                condition=Q(occurred_at__lte=F("recorded_at")),
                name="ck_comm_occurred_lte_recorded",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.get_channel_display()} ({self.occurred_at.isoformat()})"

    def save(self, *args: Any, **kwargs: Any) -> None:
        if not self._state.adding:
            raise PermissionDenied(
                "Saved communication entries cannot be edited; add a visible amendment instead"
            )
        super().save(*args, **kwargs)

    def delete(self, *args: Any, **kwargs: Any) -> tuple[int, dict[str, int]]:
        raise PermissionDenied("Saved communication entries cannot be deleted")


class CommunicationInvoiceLinkManager(BusinessScopedManager["CommunicationInvoiceLink"]):
    """Typed tenant-scoped manager for communication-to-invoice links."""


class CommunicationInvoiceLink(BusinessScopedModel):
    """Associates a logged communication entry with one or more invoices."""

    entry = models.ForeignKey(
        CommunicationEntry, on_delete=models.PROTECT, related_name="invoice_links"
    )
    invoice_id = models.UUIDField(db_index=True)
    invoice_number = models.CharField(max_length=50)

    objects: ClassVar[CommunicationInvoiceLinkManager] = CommunicationInvoiceLinkManager()

    class Meta:
        ordering = ["invoice_number", "id"]
        indexes = [
            models.Index(fields=["business", "invoice_id"], name="idx_comminv_biz_inv"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["business", "entry", "invoice_id"],
                name="uq_comm_invoice_link",
            ),
        ]


class CommunicationEvidenceLinkManager(BusinessScopedManager["CommunicationEvidenceLink"]):
    """Typed tenant-scoped manager for communication-to-evidence links."""


class CommunicationEvidenceLink(BusinessScopedModel):
    """Associates an optional evidence item (screenshot/audio/email) with a communication log."""

    entry = models.ForeignKey(
        CommunicationEntry, on_delete=models.PROTECT, related_name="evidence_links"
    )
    evidence_id = models.UUIDField(db_index=True)
    evidence_title = models.CharField(max_length=200)
    short_sha256 = models.CharField(max_length=32, blank=True, default="")
    is_audio = models.BooleanField(default=False)

    objects: ClassVar[CommunicationEvidenceLinkManager] = CommunicationEvidenceLinkManager()

    class Meta:
        ordering = ["recorded_at", "id"]
        constraints = [
            models.UniqueConstraint(
                fields=["business", "entry", "evidence_id"],
                name="uq_comm_evidence_link",
            ),
        ]


class AppendOnlyAmendmentQuerySet(BusinessScopedQuerySet["CommunicationAmendment"]):
    """Blocks updates and deletes on visible communication amendments."""

    def update(self, **kwargs: Any) -> int:
        raise PermissionDenied("Communication amendments are immutable")

    def delete(self) -> tuple[int, dict[str, int]]:
        raise PermissionDenied("Communication amendments cannot be deleted")


class AppendOnlyAmendmentManager(BusinessScopedManager["CommunicationAmendment"]):
    def get_queryset(self) -> AppendOnlyAmendmentQuerySet:
        return AppendOnlyAmendmentQuerySet(self.model, using=self._db)


class CommunicationAmendment(BusinessScopedModel):
    """Append-only visible correction preserving the original CommunicationEntry intact."""

    entry = models.ForeignKey(
        CommunicationEntry, on_delete=models.PROTECT, related_name="amendments"
    )
    reason = models.CharField(max_length=300)
    corrected_channel = models.CharField(max_length=24, blank=True, default="")
    corrected_direction = models.CharField(max_length=16, blank=True, default="")
    corrected_outcome = models.CharField(max_length=32, blank=True, default="")
    corrected_contact = models.ForeignKey(
        CustomerContact,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="+",
    )
    corrected_occurred_at = models.DateTimeField(null=True, blank=True)
    corrected_summary = models.TextField(blank=True, default="")
    amended_by_email = models.CharField(max_length=254, blank=True, default="")

    objects: ClassVar[AppendOnlyAmendmentManager] = AppendOnlyAmendmentManager()

    class Meta:
        ordering = ["recorded_at", "id"]
        constraints = [
            models.CheckConstraint(condition=~Q(reason=""), name="ck_comm_amend_reason_nonempty"),
        ]

    def save(self, *args: Any, **kwargs: Any) -> None:
        if not self._state.adding:
            raise PermissionDenied("Communication amendments are immutable")
        super().save(*args, **kwargs)

    def delete(self, *args: Any, **kwargs: Any) -> tuple[int, dict[str, int]]:
        raise PermissionDenied("Communication amendments cannot be deleted")


class FollowUpReminderManager(BusinessScopedManager["FollowUpReminder"]):
    """Typed tenant-scoped manager for personal follow-up reminders."""


class FollowUpReminder(BusinessScopedModel):
    """In-app reminder to follow up with a customer or on an invoice by an India date."""

    customer = models.ForeignKey(
        Customer, on_delete=models.PROTECT, related_name="reminders"
    )
    invoice_id = models.UUIDField(null=True, blank=True, db_index=True)
    invoice_label = models.CharField(max_length=120, blank=True, default="")
    due_date = models.DateField(db_index=True)
    note = models.CharField(max_length=300)
    status = models.CharField(
        max_length=16,
        choices=ReminderStatus.choices,
        default=ReminderStatus.OPEN,
        db_index=True,
    )
    completed_at = models.DateTimeField(null=True, blank=True)
    completed_by_email = models.CharField(max_length=254, blank=True, default="")
    completion_entry = models.ForeignKey(
        CommunicationEntry,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="completed_reminders",
    )
    created_by_email = models.CharField(max_length=254, blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    objects: ClassVar[FollowUpReminderManager] = FollowUpReminderManager()

    class Meta:
        ordering = ["due_date", "-recorded_at", "-id"]
        indexes = [
            models.Index(fields=["business", "status", "due_date"], name="idx_rem_biz_stat_due"),
        ]
        constraints = [
            models.CheckConstraint(condition=~Q(note=""), name="ck_rem_note_nonempty"),
            models.CheckConstraint(
                condition=Q(status__in=["open", "done", "cancelled"]),
                name="ck_rem_status_valid",
            ),
        ]

    def __str__(self) -> str:
        return f"Reminder {self.due_date.isoformat()}: {self.note}"
