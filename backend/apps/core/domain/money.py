"""Money: Decimal-only, 2dp, one rounding rule, strings at the boundary.

Pure Python (no Django). Float is rejected everywhere.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Final

QUANT: Final = Decimal("0.01")
MAX_ABS: Final = Decimal("999999999999.99")  # fits NUMERIC(14,2)
ROUNDING: Final = ROUND_HALF_UP  # the ONLY rounding mode used for money
CURRENCY: Final = "INR"


class MoneyError(ValueError):
    pass


def round_money(value: Decimal) -> Decimal:
    """The single rounding helper. Every rounding of money goes through here."""
    try:
        return value.quantize(QUANT, rounding=ROUNDING)
    except InvalidOperation as exc:  # too large for context precision
        raise MoneyError("amount out of range") from exc


def parse_amount(value: str | int | Decimal) -> Decimal:
    """Parse API input. Accepts str/int/Decimal; never float. Rejects >2 decimals."""
    if isinstance(value, bool | float):
        raise MoneyError("amount must be a string, int or Decimal, never float")
    try:
        d = Decimal(value.strip() if isinstance(value, str) else value)
    except (InvalidOperation, ValueError) as exc:
        raise MoneyError(f"invalid amount: {value!r}") from exc
    if not d.is_finite():
        raise MoneyError("amount must be finite")
    if d != round_money(d):
        raise MoneyError("amount has more than 2 decimal places")
    if abs(d) > MAX_ABS:
        raise MoneyError("amount out of range")
    return round_money(d)


@dataclass(frozen=True, slots=True)
class Money:
    amount: Decimal

    def __post_init__(self) -> None:
        if not isinstance(self.amount, Decimal):
            raise MoneyError("Money requires a Decimal")
        object.__setattr__(self, "amount", round_money(self.amount))
        if abs(self.amount) > MAX_ABS:
            raise MoneyError("amount out of range")

    @classmethod
    def of(cls, value: str | int | Decimal) -> Money:
        return cls(parse_amount(value))

    @classmethod
    def zero(cls) -> Money:
        return cls(Decimal("0.00"))

    def __add__(self, other: Money) -> Money:
        return Money(self.amount + other.amount)

    def __sub__(self, other: Money) -> Money:
        return Money(self.amount - other.amount)

    def __neg__(self) -> Money:
        return Money(-self.amount)

    def __lt__(self, other: Money) -> bool:
        return self.amount < other.amount

    def __le__(self, other: Money) -> bool:
        return self.amount <= other.amount

    def percent(self, rate_percent: Decimal | str | int) -> Money:
        """Amount * rate/100, rounded once."""
        return Money(self.amount * Decimal(rate_percent) / Decimal(100))

    def allocate(self, parts: int) -> list[Money]:
        """Split into `parts` shares that sum exactly to the total (paise-safe)."""
        if parts < 1:
            raise MoneyError("parts must be >= 1")
        paise = int(self.amount * 100)
        base, rem = divmod(abs(paise), parts)
        sign = -1 if paise < 0 else 1
        return [Money(Decimal(sign * (base + (1 if i < rem else 0))) / 100) for i in range(parts)]

    def to_str(self) -> str:
        """Canonical API form: plain string, 2dp, no grouping."""
        return f"{self.amount:.2f}"

    def __str__(self) -> str:
        return self.to_str()


def format_inr(value: Money | Decimal | str) -> str:
    """Indian digit grouping (lakh/crore): 1234567.5 -> '₹12,34,567.50'."""
    amt = value.amount if isinstance(value, Money) else parse_amount(value)
    sign = "-" if amt < 0 else ""
    whole, frac = f"{abs(amt):.2f}".split(".")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        groups: list[str] = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        whole = ",".join([*groups, tail])
    return f"{sign}₹{whole}.{frac}"
