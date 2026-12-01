from __future__ import annotations

from decimal import Decimal
from typing import ClassVar

from django.db import models
from django.db.models import Q

from apps.businesses.models import BusinessScopedManager, BusinessScopedModel
from apps.core.domain.msmed import MAX_CREDIT_DAYS
from apps.parties.models import Customer


class SaleTransactionManager(BusinessScopedManager["SaleTransaction"]):
    """Typed tenant-scoped manager for SaleTransaction records."""


class SaleTransaction(BusinessScopedModel):
    """A recorded sale, job, or delivery with payment terms (before invoicing in Stage 4)."""

    customer = models.ForeignKey(
        Customer,
        on_delete=models.PROTECT,
        related_name="transactions",
    )
    description = models.CharField(max_length=300)
    reference_number = models.CharField(max_length=100, blank=True, default="")
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    occurred_on = models.DateField(db_index=True)
    credit_days = models.PositiveIntegerField()
    terms_written = models.BooleanField(default=False)
    due_date = models.DateField(db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects: ClassVar[SaleTransactionManager] = SaleTransactionManager()

    class Meta:
        ordering = ["-occurred_on", "-recorded_at", "-id"]
        indexes = [
            models.Index(
                fields=["business", "due_date"],
                name="idx_tx_biz_due_date",
            ),
            models.Index(
                fields=["business", "customer", "-occurred_on"],
                name="idx_tx_biz_cust_occ",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=~Q(description=""),
                name="ck_tx_description_nonempty",
            ),
            models.CheckConstraint(
                condition=Q(amount__gt=Decimal("0.00")),
                name="ck_tx_amount_positive",
            ),
            models.CheckConstraint(
                condition=Q(credit_days__lte=MAX_CREDIT_DAYS),
                name="ck_tx_credit_days_bound",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.description} (₹{self.amount:.2f})"
