"""Date helpers. Store UTC, display Asia/Kolkata. Two-dates rule lives in models later."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def utc_now() -> datetime:
    return datetime.now(UTC)


def to_ist(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        raise ValueError("naive datetime not allowed")
    return dt.astimezone(IST)


def ist_today(now: datetime | None = None) -> date:
    return to_ist(now or utc_now()).date()


def ist_date_of(dt: datetime) -> date:
    return to_ist(dt).date()


def days_between(start: date, end: date) -> int:
    """Whole calendar days end - start (negative if end is earlier)."""
    return (end - start).days


def add_days(d: date, days: int) -> date:
    return d + timedelta(days=days)


def financial_year_start(d: date) -> date:
    """Indian FY starts 1 April."""
    return date(d.year if d.month >= 4 else d.year - 1, 4, 1)


def financial_year_label(d: date) -> str:
    start = financial_year_start(d).year
    return f"{start}-{str(start + 1)[-2:]}"


def format_date_in(d: date) -> str:
    """DD-MM-YYYY, the form Indian users expect."""
    return d.strftime("%d-%m-%Y")
