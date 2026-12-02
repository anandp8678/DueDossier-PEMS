from __future__ import annotations

from decimal import Decimal
from typing import ClassVar

from django.db import models
from django.db.models import F, Q

from apps.businesses.models import BusinessScopedManager, BusinessScopedModel
from apps.commerce.models import SaleTransaction
from apps.parties.models import Customer

ZERO = Decimal("0.00")


class InvoiceManager(BusinessScopedManager["Invoice"]):
    """Typed tenant-scoped manager for Invoice records."""


class Invoice(BusinessScopedModel):
    """An invoice made elsewhere (Tally, Vyapar, Excel) and recorded here.

    Amounts are computed from lines and never change after recording (DB trigger).
    Balance is never stored: total − credit notes − payment allocations.
    """

    transaction = models.ForeignKey(
        SaleTransaction, on_delete=models.PROTECT, related_name="invoices"
    )
    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="invoices")
    invoice_number = models.CharField(max_length=50)
    invoice_date = models.DateField()
    credit_days = models.PositiveIntegerField()
    due_date = models.DateField()
    subtotal = models.DecimalField(max_digits=14, decimal_places=2)
    tax_total = models.DecimalField(max_digits=14, decimal_places=2)
    total = models.DecimalField(max_digits=14, decimal_places=2)
    notes = models.CharField(max_length=500, blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    objects: ClassVar[InvoiceManager] = InvoiceManager()

    class Meta:
        ordering = ["-invoice_date", "-recorded_at", "-id"]
        indexes = [
            models.Index(fields=["business", "due_date"], name="idx_inv_biz_due"),
            models.Index(fields=["business", "customer", "-invoice_date"], name="idx_inv_biz_cust"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["business", "invoice_number"], name="uq_inv_biz_number"
            ),
            models.CheckConstraint(condition=~Q(invoice_number=""), name="ck_inv_number_nonempty"),
            models.CheckConstraint(
                condition=Q(subtotal__gte=ZERO) & Q(tax_total__gte=ZERO) & Q(total__gt=ZERO),
                name="ck_inv_amounts_positive",
            ),
            models.CheckConstraint(
                condition=Q(total=F("subtotal") + F("tax_total")),
                name="ck_inv_total_is_sum",
            ),
        ]

    def __str__(self) -> str:
        return f"Invoice {self.invoice_number} (₹{self.total:.2f})"


class InvoiceLine(models.Model):
    """One billed line. Append-only (DB trigger); amounts computed by the money rules."""

    id = models.BigAutoField(primary_key=True)
    invoice = models.ForeignKey(Invoice, on_delete=models.PROTECT, related_name="lines")
    position = models.PositiveSmallIntegerField()
    description = models.CharField(max_length=300)
    quantity = models.DecimalField(max_digits=12, decimal_places=3)
    rate = models.DecimalField(max_digits=14, decimal_places=2)
    tax_rate = models.DecimalField(max_digits=5, decimal_places=2)
    taxable_amount = models.DecimalField(max_digits=14, decimal_places=2)
    tax_amount = models.DecimalField(max_digits=14, decimal_places=2)

    class Meta:
        ordering = ["invoice", "position"]
        constraints = [
            models.UniqueConstraint(fields=["invoice", "position"], name="uq_invline_position"),
            models.CheckConstraint(condition=~Q(description=""), name="ck_invline_desc_nonempty"),
            models.CheckConstraint(condition=Q(quantity__gt=0), name="ck_invline_qty_positive"),
            models.CheckConstraint(condition=Q(rate__gte=ZERO), name="ck_invline_rate_nonneg"),
            models.CheckConstraint(
                condition=Q(tax_rate__gte=0) & Q(tax_rate__lte=100),
                name="ck_invline_tax_rate_bounds",
            ),
            models.CheckConstraint(
                condition=Q(taxable_amount__gte=ZERO) & Q(tax_amount__gte=ZERO),
                name="ck_invline_amounts_nonneg",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.description} × {self.quantity}"


class CreditNoteManager(BusinessScopedManager["CreditNote"]):
    """Typed tenant-scoped manager for CreditNote records."""


class CreditNote(BusinessScopedModel):
    """Reduces what is owed on one invoice. Append-only; never more than the balance."""

    invoice = models.ForeignKey(Invoice, on_delete=models.PROTECT, related_name="credit_notes")
    number = models.CharField(max_length=50, blank=True, default="")
    issued_on = models.DateField()
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    reason = models.CharField(max_length=200)

    objects: ClassVar[CreditNoteManager] = CreditNoteManager()

    class Meta:
        ordering = ["-issued_on", "-recorded_at", "-id"]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=ZERO), name="ck_cn_amount_positive"),
            models.CheckConstraint(condition=~Q(reason=""), name="ck_cn_reason_nonempty"),
        ]
