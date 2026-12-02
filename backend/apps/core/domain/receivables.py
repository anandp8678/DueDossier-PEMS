"""Pure receivables rules: invoice line maths, balance, status and ageing.

No Django or Ninja imports allowed. Every money value goes through apps.core.domain.money.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Final, Literal

from apps.core.domain.dates import days_between
from apps.core.domain.errors import ValidationFailed
from apps.core.domain.money import Money, MoneyError

QTY_QUANT: Final = Decimal("0.001")
MAX_QTY: Final = Decimal("999999999.999")  # fits NUMERIC(12,3)
RATE_QUANT: Final = Decimal("0.01")
MAX_TAX_RATE: Final = Decimal("100")

ReceivableStatus = Literal["paid", "part_paid", "not_due", "overdue"]
AgeingKey = Literal["not_due", "1_30", "31_60", "61_90", "90_plus"]

AGEING_BUCKETS: Final[tuple[tuple[AgeingKey, str], ...]] = (
    ("not_due", "Not yet due"),
    ("1_30", "1–30 days"),
    ("31_60", "31–60 days"),
    ("61_90", "61–90 days"),
    ("90_plus", "90+ days"),
)


def _fail(field: str, msg: str) -> ValidationFailed:
    return ValidationFailed(msg, details={"fields": {field: msg}})


def _parse_decimal(raw: str | int | Decimal, field: str, label: str) -> Decimal:
    if isinstance(raw, bool | float):
        raise _fail(field, f"{label} must be a number written as text, never float")
    try:
        value = Decimal(raw.strip() if isinstance(raw, str) else raw)
    except (InvalidOperation, ValueError) as exc:
        raise _fail(field, f"{label} must be a number") from exc
    if not value.is_finite():
        raise _fail(field, f"{label} must be a number")
    return value


def parse_quantity(raw: str | int | Decimal, *, field: str = "quantity") -> Decimal:
    """Quantity > 0 with at most 3 decimals (e.g. 2.5 kg)."""
    qty = _parse_decimal(raw, field, "Quantity")
    if qty <= 0 or qty > MAX_QTY:
        raise _fail(field, "Quantity must be greater than 0")
    if qty != qty.quantize(QTY_QUANT):
        raise _fail(field, "Quantity can have at most 3 decimal places")
    return qty.quantize(QTY_QUANT)


def parse_tax_rate(raw: str | int | Decimal, *, field: str = "tax_rate") -> Decimal:
    """Tax rate in percent, 0 to 100, at most 2 decimals (GST 0, 5, 12, 18, 28 …)."""
    rate = _parse_decimal(raw, field, "Tax rate")
    if rate < 0 or rate > MAX_TAX_RATE:
        raise _fail(field, "Tax rate must be between 0 and 100 percent")
    if rate != rate.quantize(RATE_QUANT):
        raise _fail(field, "Tax rate can have at most 2 decimal places")
    return rate.quantize(RATE_QUANT)


def parse_rate(raw: str | int | Decimal, *, field: str = "rate") -> Money:
    """Unit rate in INR, zero allowed (free items), never negative."""
    try:
        money = Money.of(raw)
    except MoneyError as exc:
        raise _fail(field, str(exc)) from exc
    if money < Money.zero():
        raise _fail(field, "Rate cannot be negative")
    return money


@dataclass(frozen=True, slots=True)
class LineAmounts:
    taxable: Money
    tax: Money

    @property
    def total(self) -> Money:
        return self.taxable + self.tax


def compute_line(quantity: Decimal, rate: Money, tax_rate: Decimal) -> LineAmounts:
    """taxable = round(qty × rate); tax = round(taxable × tax_rate / 100). Rounded per line."""
    try:
        taxable = Money(quantity * rate.amount)
        return LineAmounts(taxable=taxable, tax=taxable.percent(tax_rate))
    except MoneyError as exc:
        raise _fail("lines", "Line amount is too large") from exc


@dataclass(frozen=True, slots=True)
class InvoiceTotals:
    subtotal: Money
    tax_total: Money

    @property
    def total(self) -> Money:
        return self.subtotal + self.tax_total


def sum_lines(lines: Iterable[LineAmounts]) -> InvoiceTotals:
    """Invoice totals are plain sums of already-rounded lines; never typed in."""
    subtotal = Money.zero()
    tax_total = Money.zero()
    count = 0
    for line in lines:
        subtotal = subtotal + line.taxable
        tax_total = tax_total + line.tax
        count += 1
    if count == 0:
        raise _fail("lines", "An invoice needs at least one line")
    totals = InvoiceTotals(subtotal=subtotal, tax_total=tax_total)
    if totals.total <= Money.zero():
        raise _fail("lines", "Invoice total must be greater than ₹0.00")
    return totals


def invoice_balance(*, total: Money, credited: Money, paid: Money) -> Money:
    """The one balance rule: total − credit notes − net payments (reversals are negative)."""
    return total - credited - paid


@dataclass(frozen=True, slots=True)
class StatusAssessment:
    status: ReceivableStatus
    balance: Money
    days_late: int
    part_paid: bool


def receivable_status(
    *,
    total: Money,
    credited: Money,
    paid: Money,
    due_date: date,
    today: date,
) -> StatusAssessment:
    """Paid / overdue / part paid / not yet due. `today` must be the India (IST) date.

    A part-paid invoice past its due date is overdue (flagged part_paid), so a token
    payment never hides it from the overdue list. The due date itself is not late.
    """
    balance = invoice_balance(total=total, credited=credited, paid=paid)
    part_paid = paid > Money.zero() and balance > Money.zero()
    if balance <= Money.zero():
        return StatusAssessment("paid", balance, 0, False)
    days_late = max(0, days_between(due_date, today))
    if days_late > 0:
        return StatusAssessment("overdue", balance, days_late, part_paid)
    return StatusAssessment("part_paid" if part_paid else "not_due", balance, 0, part_paid)


def ageing_bucket(days_late: int) -> AgeingKey:
    if days_late <= 0:
        return "not_due"
    if days_late <= 30:
        return "1_30"
    if days_late <= 60:
        return "31_60"
    if days_late <= 90:
        return "61_90"
    return "90_plus"
