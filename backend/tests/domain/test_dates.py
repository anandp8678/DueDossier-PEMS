from datetime import UTC, date, datetime

import pytest

from apps.core.domain import dates


def test_ist_rollover():
    # 20:00 UTC on 31 Mar is already 1 Apr in India
    dt = datetime(2026, 3, 31, 20, 0, tzinfo=UTC)
    assert dates.ist_today(dt) == date(2026, 4, 1)


def test_naive_rejected():
    with pytest.raises(ValueError):
        dates.to_ist(datetime(2026, 1, 1))


def test_financial_year():
    assert dates.financial_year_start(date(2026, 3, 31)) == date(2025, 4, 1)
    assert dates.financial_year_start(date(2026, 4, 1)) == date(2026, 4, 1)
    assert dates.financial_year_label(date(2026, 3, 31)) == "2025-26"
    assert dates.financial_year_label(date(2026, 4, 1)) == "2026-27"


def test_days_and_format():
    assert dates.days_between(date(2026, 1, 1), date(2026, 2, 15)) == 45
    assert dates.add_days(date(2026, 1, 1), 45) == date(2026, 2, 15)
    assert dates.format_date_in(date(2026, 2, 5)) == "05-02-2026"
