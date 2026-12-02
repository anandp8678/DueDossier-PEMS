"""The one place balances are computed. Never stored, never typed in.

balance = invoice.total − Σ credit notes − Σ payment allocations (reversal rows are negative).
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Literal

from django.db.models import (
    DecimalField,
    ExpressionWrapper,
    F,
    OuterRef,
    Q,
    QuerySet,
    Subquery,
    Sum,
    Value,
)
from django.db.models.functions import Coalesce

from apps.core.domain.money import Money
from apps.core.domain.receivables import (
    StatusAssessment,
    invoice_balance,
    receivable_status,
)
from apps.receivables.models import CreditNote, Invoice, Payment, PaymentAllocation, PaymentKind

ZERO = Decimal("0.00")
_MONEY = DecimalField(max_digits=14, decimal_places=2)

StatusFilter = Literal["open", "paid", "part_paid", "not_due", "overdue"]


def _sum_per_row(qs: QuerySet[CreditNote] | QuerySet[PaymentAllocation], fk: str) -> Coalesce:
    """Σ amount of the rows pointing at the outer row through `fk`, 0.00 when none."""
    total = qs.filter(**{fk: OuterRef("pk")}).values(fk).annotate(s=Sum("amount")).values("s")
    return Coalesce(Subquery(total, output_field=_MONEY), Value(ZERO), output_field=_MONEY)


def with_balances(qs: QuerySet[Invoice]) -> QuerySet[Invoice]:
    """Annotate `credited`, `paid` (net of reversals) and `balance` in the same SQL query."""
    return qs.annotate(
        credited=_sum_per_row(CreditNote.objects.all(), "invoice"),
        paid=_sum_per_row(PaymentAllocation.objects.all(), "invoice"),
    ).annotate(
        balance=ExpressionWrapper(F("total") - F("credited") - F("paid"), output_field=_MONEY)
    )


def filter_status(qs: QuerySet[Invoice], status: StatusFilter, today: date) -> QuerySet[Invoice]:
    """SQL twin of receivable_status(); `qs` must come from with_balances()."""
    open_q = Q(balance__gt=ZERO)
    not_late = Q(due_date__gte=today)
    if status == "open":
        return qs.filter(open_q)
    if status == "paid":
        return qs.filter(Q(balance__lte=ZERO))
    if status == "overdue":
        return qs.filter(open_q, Q(due_date__lt=today))
    if status == "part_paid":
        return qs.filter(open_q, Q(paid__gt=ZERO), not_late)
    return qs.filter(open_q, Q(paid__lte=ZERO), not_late)  # not_due


def status_of(invoice: Invoice, today: date) -> StatusAssessment:
    """Status for an invoice loaded through with_balances()."""
    return receivable_status(
        total=Money(invoice.total),
        credited=Money(invoice.credited),  # type: ignore[attr-defined]
        paid=Money(invoice.paid),  # type: ignore[attr-defined]
        due_date=invoice.due_date,
        today=today,
    )


def balance_of(invoice: Invoice) -> Money:
    """Fresh balance for one invoice. Call after locking the invoice row."""
    credited = CreditNote.objects.filter(invoice=invoice).aggregate(s=Sum("amount"))["s"]
    paid = PaymentAllocation.objects.filter(invoice=invoice).aggregate(s=Sum("amount"))["s"]
    return invoice_balance(
        total=Money(invoice.total), credited=Money(credited or ZERO), paid=Money(paid or ZERO)
    )


def open_totals(qs: QuerySet[Invoice], today: date) -> tuple[Money, Money]:
    """(owed, overdue) over invoices from with_balances(), in one aggregate query."""
    sums = qs.aggregate(
        owed=Sum("balance", filter=Q(balance__gt=ZERO)),
        overdue=Sum("balance", filter=Q(balance__gt=ZERO) & Q(due_date__lt=today)),
    )
    return Money(sums["owed"] or ZERO), Money(sums["overdue"] or ZERO)


def unapplied_credit(qs: QuerySet[Payment]) -> Money:
    """Σ (receipt − its allocations) over receipts that were not reversed."""
    receipts = qs.filter(kind=PaymentKind.RECEIPT, reversed_by__isnull=True).annotate(
        allocated=_sum_per_row(PaymentAllocation.objects.all(), "payment")
    )
    total = receipts.aggregate(
        s=Sum(ExpressionWrapper(F("amount") - F("allocated"), output_field=_MONEY))
    )["s"]
    return Money(total or ZERO)
