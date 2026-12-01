"""Pure-Python payment terms & MSMED 45-day statutory limit helper.

For informational display only (not legal advice). No Django or Ninja imports allowed.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Final

from apps.core.domain.dates import add_days, days_between, ist_today
from apps.core.domain.errors import ValidationFailed

WRITTEN_CAP_DAYS: Final = 45
UNWRITTEN_CAP_DAYS: Final = 15
MAX_CREDIT_DAYS: Final = 3650
MSME_ENTERPRISE_TYPES: Final = frozenset({"micro", "small"})
MSMED_INFORMATIONAL_NOTICE: Final = (
    "Informational reference under MSMED Section 15 rules only — not legal advice."
)


@dataclass(frozen=True, slots=True)
class PaymentTermsAssessment:
    credit_days: int
    terms_written: bool
    agreed_due_date: date
    msmed_applies: bool
    legal_cap_days: int | None
    legal_limit_date: date | None
    exceeds_legal_cap: bool
    days_over_cap: int
    is_past_due: bool
    days_past_due: int
    is_past_legal_limit: bool
    notice: str


def validate_credit_days(credit_days: int) -> int:
    """Ensure credit days is an integer within sensible bounds."""
    if isinstance(credit_days, bool) or not isinstance(credit_days, int):
        raise ValidationFailed(
            "Credit days must be a whole number",
            details={"fields": {"credit_days": "Credit days must be a whole number"}},
        )
    if credit_days < 0 or credit_days > MAX_CREDIT_DAYS:
        msg = f"Credit days must be between 0 and {MAX_CREDIT_DAYS}"
        raise ValidationFailed(msg, details={"fields": {"credit_days": msg}})
    return credit_days


def assess_payment_terms(
    *,
    sale_date: date,
    credit_days: int,
    written_agreement: bool,
    enterprise_type: str,
    today: date | None = None,
) -> PaymentTermsAssessment:
    """Compute agreed due date alongside the informational MSMED statutory limit."""
    days = validate_credit_days(credit_days)
    agreed_due = add_days(sale_date, days)
    ref_today = today if today is not None else ist_today()

    msmed_applies = enterprise_type.strip().lower() in MSME_ENTERPRISE_TYPES
    if msmed_applies:
        cap_days = WRITTEN_CAP_DAYS if written_agreement else UNWRITTEN_CAP_DAYS
        legal_limit = add_days(sale_date, cap_days)
        exceeds = days > cap_days
        over_cap = max(0, days - cap_days)
        past_legal = ref_today > legal_limit
        notice = (
            f"Agreed terms ({days} days) exceed the {cap_days}-day MSMED limit. "
            f"{MSMED_INFORMATIONAL_NOTICE}"
            if exceeds
            else MSMED_INFORMATIONAL_NOTICE
        )
    else:
        cap_days = None
        legal_limit = None
        exceeds = False
        over_cap = 0
        past_legal = False
        notice = "MSMED 45-day cap applies only to micro and small suppliers."

    past_due = ref_today > agreed_due
    days_past_due = max(0, days_between(agreed_due, ref_today))

    return PaymentTermsAssessment(
        credit_days=days,
        terms_written=bool(written_agreement),
        agreed_due_date=agreed_due,
        msmed_applies=msmed_applies,
        legal_cap_days=cap_days,
        legal_limit_date=legal_limit,
        exceeds_legal_cap=exceeds,
        days_over_cap=over_cap,
        is_past_due=past_due,
        days_past_due=days_past_due,
        is_past_legal_limit=past_legal,
        notice=notice,
    )
