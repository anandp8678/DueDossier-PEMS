from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import pytest

from apps.core.domain.communications import (
    classify_reminder_bucket,
    render_follow_up_message,
    validate_channel,
    validate_direction,
    validate_occurred_at,
    validate_outcome,
    validate_summary,
)
from apps.core.domain.errors import ValidationFailed


def test_channel_direction_outcome_and_summary_validation():
    assert validate_channel(" WhatsApp ") == "whatsapp"
    assert validate_direction("Inbound") == "inbound"
    assert validate_outcome("promised_to_pay") == "promised_to_pay"
    assert (
        validate_summary("  Buyer   promised release on 15th  ")
        == "Buyer promised release on 15th"
    )

    with pytest.raises(ValidationFailed):
        validate_channel("carrier_pigeon")
    with pytest.raises(ValidationFailed):
        validate_direction("sideways")
    with pytest.raises(ValidationFailed):
        validate_outcome("unknown")
    with pytest.raises(ValidationFailed):
        validate_summary("   ")


def test_validate_occurred_at_rejects_future_timestamps():
    now = datetime(2026, 12, 4, 8, 0, tzinfo=UTC)
    assert validate_occurred_at(now - timedelta(hours=2), reference_now=now) < now
    assert validate_occurred_at(now + timedelta(seconds=60), reference_now=now) > now
    with pytest.raises(ValidationFailed, match="future"):
        validate_occurred_at(now + timedelta(minutes=10), reference_now=now)


def test_classify_reminder_bucket_uses_ist_calendar_dates():
    today = date(2026, 12, 4)
    assert classify_reminder_bucket(date(2026, 12, 3), today_ist=today) == "overdue"
    assert classify_reminder_bucket(date(2026, 12, 4), today_ist=today) == "due_today"
    assert classify_reminder_bucket(date(2026, 12, 5), today_ist=today) == "due_tomorrow"
    assert classify_reminder_bucket(date(2026, 12, 10), today_ist=today) == "upcoming"


def test_render_follow_up_message_fills_facts_courteously_without_threats():
    draft = render_follow_up_message(
        "formal_notice_summary",
        business_name="Kaveri Components",
        customer_name="Sharma Traders",
        invoice_number="INV-014",
        invoice_date=date(2026, 11, 1),
        due_date=date(2026, 12, 1),
        balance_inr="118000.50",
        days_late=3,
    )
    assert "Sharma Traders" in draft.body
    assert "INV-014" in draft.body
    assert "₹1,18,000.50" in draft.body
    assert "3 days" in draft.body
    assert "Kaveri Components" in draft.body
    assert "legal action" not in draft.body.lower()
    assert "police" not in draft.body.lower()
