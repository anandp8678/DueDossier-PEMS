from __future__ import annotations

from typing import Any, Self, TypeVar
from uuid import UUID

from django.db import models
from django.db.models import Q

from apps.core.domain.errors import NotFound
from apps.core.models import TimestampedModel


class EnterpriseType(models.TextChoices):
    MICRO = "micro", "Micro"
    SMALL = "small", "Small"


class Business(TimestampedModel):
    """Tenant root entity representing an Indian micro or small business."""

    name = models.CharField(max_length=200)
    enterprise_type = models.CharField(max_length=16, choices=EnterpriseType.choices)
    gstin = models.CharField(max_length=15, blank=True, default="")
    udyam_number = models.CharField(max_length=19, blank=True, default="")
    is_active = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(enterprise_type__in=["micro", "small"]),
                name="ck_business_enterprise_type",
            ),
            models.CheckConstraint(
                condition=~Q(name=""),
                name="ck_business_name_nonempty",
            ),
            models.UniqueConstraint(
                fields=["gstin"],
                condition=~Q(gstin=""),
                name="uq_business_gstin_nonempty",
            ),
            models.UniqueConstraint(
                fields=["udyam_number"],
                condition=~Q(udyam_number=""),
                name="uq_business_udyam_nonempty",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.enterprise_type})"


_T = TypeVar("_T", bound="BusinessScopedModel")


class BusinessScopedQuerySet(models.QuerySet[_T]):
    """QuerySet helpers that enforce tenant isolation for business-owned records."""

    def for_business(self, business_id: UUID) -> Self:
        return self.filter(business_id=business_id)

    def get_for_business(self, business_id: UUID, pk: UUID) -> _T:
        try:
            return self.get(business_id=business_id, pk=pk)
        except self.model.DoesNotExist as exc:
            # Uniform 404 prevents confirming whether an ID belongs to another business.
            raise NotFound("Record not found") from exc


class BusinessScopedManager(models.Manager[_T]):
    def get_queryset(self) -> BusinessScopedQuerySet[_T]:
        return BusinessScopedQuerySet(self.model, using=self._db)

    def for_business(self, business_id: UUID) -> BusinessScopedQuerySet[_T]:
        return self.get_queryset().for_business(business_id)

    def get_for_business(self, business_id: UUID, pk: UUID) -> _T:
        return self.get_queryset().get_for_business(business_id, pk)


class BusinessScopedModel(TimestampedModel):
    """Abstract base for all Stage 2+ tenant-owned models (invoices, payments, cases)."""

    business = models.ForeignKey(Business, on_delete=models.PROTECT, related_name="+")

    objects = BusinessScopedManager[Any]()

    class Meta:
        abstract = True
