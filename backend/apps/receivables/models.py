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


class PaymentKind(models.TextChoices):
    RECEIPT = "receipt", "Receipt"
    REVERSAL = "reversal", "Reversal"


class PaymentMethod(models.TextChoices):
    BANK_TRANSFER = "bank_transfer", "Bank transfer"
    UPI = "upi", "UPI"
    CHEQUE = "cheque", "Cheque"
    CASH = "cash", "Cash"


class PaymentManager(BusinessScopedManager["Payment"]):
    """Typed tenant-scoped manager for Payment records."""


class Payment(BusinessScopedModel):
    """Money received from a customer, or a reversal cancelling an earlier receipt.

    Append-only (DB trigger). Two dates: `received_on` (money arrived) and `recorded_at`
    (entered). Any amount not allocated to invoices is customer credit.
    """

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="payments")
    kind = models.CharField(max_length=16, choices=PaymentKind.choices)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    received_on = models.DateField()
    method = models.CharField(max_length=16, choices=PaymentMethod.choices)
    reference = models.CharField(max_length=100, blank=True, default="")
    notes = models.CharField(max_length=500, blank=True, default="")
    reverses = models.OneToOneField(
        "self",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reversed_by",
    )

    objects: ClassVar[PaymentManager] = PaymentManager()

    class Meta:
        ordering = ["-received_on", "-recorded_at", "-id"]
        indexes = [
            models.Index(fields=["business", "-received_on"], name="idx_pay_biz_received"),
            models.Index(fields=["business", "customer"], name="idx_pay_biz_cust"),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=ZERO), name="ck_pay_amount_positive"),
            models.CheckConstraint(
                condition=Q(kind__in=["receipt", "reversal"]), name="ck_pay_kind_valid"
            ),
            models.CheckConstraint(
                condition=Q(method__in=["bank_transfer", "upi", "cheque", "cash"]),
                name="ck_pay_method_valid",
            ),
            models.CheckConstraint(
                condition=(Q(kind="receipt") & Q(reverses__isnull=True))
                | (Q(kind="reversal") & Q(reverses__isnull=False)),
                name="ck_pay_reversal_links_original",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.get_kind_display()} ₹{self.amount:.2f} on {self.received_on}"


class PaymentAllocation(models.Model):
    """Part of a payment applied to one invoice. Negative rows belong to reversals."""

    id = models.BigAutoField(primary_key=True)
    payment = models.ForeignKey(Payment, on_delete=models.PROTECT, related_name="allocations")
    invoice = models.ForeignKey(Invoice, on_delete=models.PROTECT, related_name="allocations")
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    recorded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["recorded_at", "id"]
        constraints = [
            models.CheckConstraint(condition=~Q(amount=ZERO), name="ck_alloc_amount_nonzero"),
        ]

    def __str__(self) -> str:
        return f"₹{self.amount:.2f} → invoice {self.invoice_id}"
