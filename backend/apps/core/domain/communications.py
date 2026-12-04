"""Pure-Python communication log rules, IST reminder buckets, and copy-only message helpers.

No Django or Ninja imports allowed in this module.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Final, Literal

from apps.core.domain.dates import add_days, format_date_in
from apps.core.domain.errors import ValidationFailed
from apps.core.domain.money import Money, format_inr

ReminderBucket = Literal["overdue", "due_today", "due_tomorrow", "upcoming"]
MessageTemplateKey = Literal["friendly_before_due", "polite_overdue", "formal_notice_summary"]

MAX_SUMMARY_LEN: Final = 2000
MAX_REASON_LEN: Final = 300
MAX_REMINDER_NOTE_LEN: Final = 300
FUTURE_SKEW_SECONDS: Final = 120

COMMUNICATION_CHANNELS: Final[frozenset[str]] = frozenset(
    {
        "phone_call",
        "whatsapp",
        "sms",
        "email",
        "in_person",
        "letter",
        "other",
    }
)

COMMUNICATION_DIRECTIONS: Final[frozenset[str]] = frozenset({"outbound", "inbound"})

COMMUNICATION_OUTCOMES: Final[frozenset[str]] = frozenset(
    {
        "no_answer",
        "promised_to_pay",
        "disputed",
        "asked_for_documents",
        "refused",
        "paid",
    }
)

REMINDER_STATUSES: Final[frozenset[str]] = frozenset({"open", "done", "cancelled"})

MESSAGE_TEMPLATE_KEYS: Final[tuple[MessageTemplateKey, ...]] = (
    "friendly_before_due",
    "polite_overdue",
    "formal_notice_summary",
)

SUPPORTED_TEMPLATE_LANGS: Final[frozenset[str]] = frozenset({"en"})


def validate_channel(value: str) -> str:
    cleaned = value.strip().lower()
    if cleaned not in COMMUNICATION_CHANNELS:
        raise ValidationFailed(
            "Choose a valid communication channel",
            details={"fields": {"channel": "Choose a valid channel"}},
        )
    return cleaned


def validate_direction(value: str) -> str:
    cleaned = value.strip().lower()
    if cleaned not in COMMUNICATION_DIRECTIONS:
        raise ValidationFailed(
            "Choose whether you contacted them or they contacted you",
            details={"fields": {"direction": "Choose outbound or inbound"}},
        )
    return cleaned


def validate_outcome(value: str) -> str:
    cleaned = value.strip().lower()
    if cleaned not in COMMUNICATION_OUTCOMES:
        raise ValidationFailed(
            "Choose a valid follow-up outcome",
            details={"fields": {"outcome": "Choose a valid outcome"}},
        )
    return cleaned


def validate_summary(value: str) -> str:
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValidationFailed(
            "Enter a brief factual summary of what happened",
            details={"fields": {"summary": "Summary is required"}},
        )
    if len(cleaned) > MAX_SUMMARY_LEN:
        msg = f"Summary must be at most {MAX_SUMMARY_LEN} characters"
        raise ValidationFailed(msg, details={"fields": {"summary": msg}})
    return cleaned


def validate_occurred_at(
    occurred_at: datetime,
    *,
    reference_now: datetime,
    max_future_seconds: int = FUTURE_SKEW_SECONDS,
) -> datetime:
    """Guarantee happened timestamp is timezone-aware and not accidentally in the future."""
    if occurred_at.tzinfo is None or reference_now.tzinfo is None:
        raise ValueError("Timezone-aware datetimes are required")
    if occurred_at > reference_now + timedelta(seconds=max_future_seconds):
        msg = (
            "When it happened cannot be in the future — save upcoming follow-ups as a reminder "
            "so the contact timeline stays accurate."
        )
        raise ValidationFailed(msg, details={"fields": {"occurred_at": msg}})
    return occurred_at


def classify_reminder_bucket(due_date: date, *, today_ist: date) -> ReminderBucket:
    """Classify a reminder date against today's India calendar date (Asia/Kolkata)."""
    if due_date < today_ist:
        return "overdue"
    if due_date == today_ist:
        return "due_today"
    if due_date == add_days(today_ist, 1):
        return "due_tomorrow"
    return "upcoming"


@dataclass(frozen=True, slots=True)
class RenderedFollowUpDraft:
    key: MessageTemplateKey
    label: str
    subject: str
    body: str
    lang: str = "en"


_TEMPLATE_META: Final[dict[MessageTemplateKey, tuple[str, str]]] = {
    "friendly_before_due": ("Friendly reminder (before due date)", "Reminder: Invoice {inv}"),
    "polite_overdue": ("Polite overdue follow-up", "Follow-up on Invoice {inv}"),
    "formal_notice_summary": (
        "Formal factual reminder",
        "Statement & Payment Request: Invoice {inv}",
    ),
}


def render_follow_up_message(
    template_key: MessageTemplateKey,
    *,
    business_name: str,
    customer_name: str,
    invoice_number: str,
    invoice_date: date,
    due_date: date,
    balance_inr: str,
    days_late: int,
    lang: str = "en",
) -> RenderedFollowUpDraft:
    """Render factual, polite copy-ready reminder wording with no threats (lang-ready)."""
    if lang not in SUPPORTED_TEMPLATE_LANGS:
        raise ValidationFailed(
            "Only English templates are currently available; Hindi and Malayalam come later.",
            details={"fields": {"lang": "Unsupported template language"}},
        )
    if template_key not in _TEMPLATE_META:
        raise ValidationFailed(
            "Unknown message template",
            details={"fields": {"template_key": "Unknown message template"}},
        )

    amount_label = format_inr(Money.of(balance_inr))
    due_str = format_date_in(due_date)
    inv_str = format_date_in(invoice_date)
    late_clamped = max(0, days_late)
    label, subj_tmpl = _TEMPLATE_META[template_key]
    subject = subj_tmpl.format(inv=invoice_number)

    if template_key == "friendly_before_due":
        body = (
            f"Hello {customer_name},\n\n"
            f"This is a gentle reminder from {business_name} regarding Invoice {invoice_number} "
            f"(dated {inv_str}) for {amount_label}, which is due on {due_str}.\n\n"
            f"If payment has already been scheduled or sent, please ignore this note or share "
            f"the payment reference so we can update our records.\n\n"
            f"Thank you,\n{business_name}"
        )
    elif template_key == "polite_overdue":
        unit = "day" if late_clamped == 1 else "days"
        late_phrase = (
            f" ({late_clamped} {unit} past the due date of {due_str})"
            if late_clamped > 0
            else f" (due on {due_str})"
        )
        body = (
            f"Hello {customer_name},\n\n"
            f"We are writing from {business_name} to follow up on Invoice {invoice_number} "
            f"(dated {inv_str}). A balance of {amount_label} remains unpaid{late_phrase}.\n\n"
            f"Could you please let us know the expected payment date, or let us know if you need "
            f"any supporting documents?\n\n"
            f"Thank you,\n{business_name}"
        )
    else:
        status_line = (
            f"Overdue by {late_clamped} {'day' if late_clamped == 1 else 'days'} since {due_str}."
            if late_clamped > 0
            else f"Payment due date: {due_str}."
        )
        body = (
            f"Dear {customer_name},\n\n"
            f"Please treat this as a formal record of the balance outstanding to {business_name}:\n"
            f"- Invoice number: {invoice_number}\n"
            f"- Invoice date: {inv_str}\n"
            f"- Balance due: {amount_label}\n"
            f"- Due status: {status_line}\n\n"
            "Kindly share your remittance confirmation or update on when payment "
            "will be released.\n\n"
            f"Regards,\n{business_name}"
        )

    return RenderedFollowUpDraft(
        key=template_key,
        label=label,
        subject=subject,
        body=body,
        lang=lang,
    )
