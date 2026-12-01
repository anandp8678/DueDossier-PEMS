from datetime import date, timedelta

import pytest
from hypothesis import given
from hypothesis import strategies as st

from apps.core.domain.errors import ValidationFailed
from apps.core.domain.msmed import assess_payment_terms


def test_msmed_written_terms_at_and_above_45_day_cap():
    sale = date(2026, 11, 1)

    within = assess_payment_terms(
        sale_date=sale,
        credit_days=30,
        written_agreement=True,
        enterprise_type="micro",
        today=date(2026, 12, 1),
    )
    assert within.agreed_due_date == date(2026, 12, 1)
    assert within.legal_cap_days == 45
    assert within.legal_limit_date == date(2026, 12, 16)
    assert within.exceeds_legal_cap is False
    assert within.days_over_cap == 0
    assert within.is_past_due is False
    assert "not legal advice" in within.notice.lower()

    at_cap = assess_payment_terms(
        sale_date=sale,
        credit_days=45,
        written_agreement=True,
        enterprise_type="small",
        today=date(2026, 12, 1),
    )
    assert at_cap.exceeds_legal_cap is False

    over_cap = assess_payment_terms(
        sale_date=sale,
        credit_days=60,
        written_agreement=True,
        enterprise_type="small",
        today=date(2026, 12, 17),
    )
    assert over_cap.agreed_due_date == date(2026, 12, 31)
    assert over_cap.legal_limit_date == date(2026, 12, 16)
    assert over_cap.exceeds_legal_cap is True
    assert over_cap.days_over_cap == 15
    assert over_cap.is_past_due is False
    assert over_cap.is_past_legal_limit is True
    assert "exceed the 45-day MSMED limit" in over_cap.notice


def test_msmed_verbal_terms_15_day_limit_and_past_due():
    sale = date(2026, 11, 1)
    res = assess_payment_terms(
        sale_date=sale,
        credit_days=30,
        written_agreement=False,
        enterprise_type="micro",
        today=date(2026, 12, 5),
    )
    assert res.legal_cap_days == 15
    assert res.legal_limit_date == date(2026, 11, 16)
    assert res.agreed_due_date == date(2026, 12, 1)
    assert res.exceeds_legal_cap is True
    assert res.days_over_cap == 15
    assert res.is_past_due is True
    assert res.days_past_due == 4


def test_msmed_non_msme_does_not_apply_cap():
    res = assess_payment_terms(
        sale_date=date(2026, 11, 1),
        credit_days=90,
        written_agreement=False,
        enterprise_type="medium",
        today=date(2026, 11, 10),
    )
    assert res.msmed_applies is False
    assert res.legal_cap_days is None
    assert res.legal_limit_date is None
    assert res.exceeds_legal_cap is False
    assert res.is_past_legal_limit is False


def test_credit_days_validation():
    for bad in (-1, 3651, True):
        with pytest.raises(ValidationFailed) as exc:
            assess_payment_terms(
                sale_date=date(2026, 11, 1),
                credit_days=bad,  # type: ignore[arg-type]
                written_agreement=True,
                enterprise_type="micro",
            )
        assert "credit_days" in exc.value.details["fields"]


@given(
    credit_days=st.integers(min_value=0, max_value=3650),
    written=st.booleans(),
)
def test_msmed_property_invariants(credit_days: int, written: bool):
    sale = date(2026, 1, 1)
    res = assess_payment_terms(
        sale_date=sale,
        credit_days=credit_days,
        written_agreement=written,
        enterprise_type="micro",
        today=sale,
    )
    assert res.agreed_due_date == sale + timedelta(days=credit_days)
    expected_cap = 45 if written else 15
    assert res.legal_cap_days == expected_cap
    assert res.exceeds_legal_cap is (credit_days > expected_cap)
    assert res.days_over_cap == max(0, credit_days - expected_cap)
