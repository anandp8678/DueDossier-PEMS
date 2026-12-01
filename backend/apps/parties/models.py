from __future__ import annotations

from typing import ClassVar

from django.db import models
from django.db.models import Q

from apps.businesses.models import BusinessScopedManager, BusinessScopedModel


class CustomerManager(BusinessScopedManager["Customer"]):
    """Typed tenant-scoped manager for Customer records."""


class CustomerContactManager(BusinessScopedManager["CustomerContact"]):
    """Typed tenant-scoped manager for CustomerContact records."""


class Customer(BusinessScopedModel):
    """A customer (buyer company or person) belonging strictly to one Business."""

    name = models.CharField(max_length=200)
    gstin = models.CharField(max_length=15, blank=True, default="")
    pan = models.CharField(max_length=10, blank=True, default="")
    notes = models.TextField(blank=True, default="")
    is_archived = models.BooleanField(default=False, db_index=True)
    archived_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects: ClassVar[CustomerManager] = CustomerManager()

    class Meta:
        ordering = ["name", "id"]
        indexes = [
            models.Index(
                fields=["business", "is_archived", "name"],
                name="idx_customer_biz_arch_name",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=~Q(name=""),
                name="ck_customer_name_nonempty",
            ),
            models.UniqueConstraint(
                fields=["business", "gstin"],
                condition=~Q(gstin=""),
                name="uq_customer_biz_gstin_nonempty",
            ),
            models.UniqueConstraint(
                fields=["business", "pan"],
                condition=~Q(pan=""),
                name="uq_customer_biz_pan_nonempty",
            ),
        ]

    def __str__(self) -> str:
        return self.name


class CustomerContact(BusinessScopedModel):
    """A point of contact at a Customer (one primary contact per customer)."""

    customer = models.ForeignKey(
        Customer,
        on_delete=models.CASCADE,
        related_name="contacts",
    )
    name = models.CharField(max_length=200)
    phone = models.CharField(max_length=32, blank=True, default="")
    email = models.CharField(max_length=254, blank=True, default="")
    address = models.TextField(blank=True, default="")
    role = models.CharField(max_length=80, blank=True, default="")
    is_primary = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    objects: ClassVar[CustomerContactManager] = CustomerContactManager()

    class Meta:
        ordering = ["-is_primary", "name", "id"]
        indexes = [
            models.Index(
                fields=["business", "customer", "-is_primary"],
                name="idx_contact_biz_cust_prim",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=~Q(name=""),
                name="ck_contact_name_nonempty",
            ),
            models.UniqueConstraint(
                fields=["customer"],
                condition=Q(is_primary=True),
                name="uq_one_primary_contact_per_customer",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.role})" if self.role else self.name
