"""Pure Python domain validation and normalization for business and account identifiers.

No Django or Ninja imports allowed in this module.
"""

from __future__ import annotations

import re
from typing import Final

from apps.core.domain.errors import ValidationFailed

_EMAIL_RE: Final = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_GSTIN_RE: Final = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
_GSTIN_ALPHABET: Final = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
_VALID_GST_STATE_CODES: Final = frozenset(
    {f"{n:02d}" for n in range(1, 39)} | {"97", "99"}
)
_UDYAM_RE: Final = re.compile(r"^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$")
_PAN_RE: Final = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")
_PHONE_CHARS_RE: Final = re.compile(r"^[0-9+\-\s()]+$")

MAX_EMAIL_LEN: Final = 254
MAX_BUSINESS_NAME_LEN: Final = 200
MAX_PHONE_LEN: Final = 32


def normalize_email(value: str) -> str:
    """Trim, lowercase, and validate basic email format."""
    cleaned = value.strip().lower()
    if not cleaned or len(cleaned) > MAX_EMAIL_LEN or not _EMAIL_RE.match(cleaned):
        raise ValidationFailed(
            "Enter a valid email address",
            details={"fields": {"email": "Enter a valid email address"}},
        )
    return cleaned


def normalize_business_name(value: str, *, field: str = "name") -> str:
    """Trim whitespace, collapse internal runs, and enforce length bounds."""
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValidationFailed(
            "Business name is required",
            details={"fields": {field: "Business name is required"}},
        )
    if len(cleaned) > MAX_BUSINESS_NAME_LEN:
        raise ValidationFailed(
            f"Business name must be at most {MAX_BUSINESS_NAME_LEN} characters",
            details={
                "fields": {
                    field: f"Business name must be at most {MAX_BUSINESS_NAME_LEN} characters"
                }
            },
        )
    return cleaned


def compute_gstin_check_digit(gstin_14: str) -> str:
    """Compute the 15th GSTN Mod-36 checksum character from the first 14 characters."""
    if len(gstin_14) != 14:
        raise ValueError("GSTIN prefix must be 14 characters")
    total = 0
    for idx, ch in enumerate(gstin_14):
        code_point = _GSTIN_ALPHABET.index(ch)
        multiplier = 2 if idx % 2 else 1
        product = code_point * multiplier
        total += (product // 36) + (product % 36)
    return _GSTIN_ALPHABET[(36 - (total % 36)) % 36]


def validate_gstin(value: str | None) -> str:
    """Normalize and validate an optional Indian GSTIN (returns '' when blank)."""
    if value is None:
        return ""
    cleaned = value.strip().upper()
    if not cleaned:
        return ""
    msg = "Enter a valid 15-character GSTIN (for example, 27AAPFU0939F1ZV)"
    if (
        not _GSTIN_RE.match(cleaned)
        or cleaned[:2] not in _VALID_GST_STATE_CODES
        or cleaned[14] != compute_gstin_check_digit(cleaned[:14])
    ):
        raise ValidationFailed(msg, details={"fields": {"gstin": msg}})
    return cleaned


def validate_udyam(value: str | None) -> str:
    """Normalize and validate an optional Udyam number (returns '' when blank)."""
    if value is None:
        return ""
    cleaned = value.strip().upper()
    if not cleaned:
        return ""
    msg = "Enter a valid Udyam number (for example, UDYAM-MH-01-0000123)"
    if not _UDYAM_RE.match(cleaned):
        raise ValidationFailed(msg, details={"fields": {"udyam_number": msg}})
    return cleaned


def validate_pan(value: str | None) -> str:
    """Normalize and validate an optional Indian PAN (returns '' when blank)."""
    if value is None:
        return ""
    cleaned = value.strip().upper()
    if not cleaned:
        return ""
    msg = "Enter a valid 10-character PAN (for example, AAPFU0939F)"
    if not _PAN_RE.match(cleaned):
        raise ValidationFailed(msg, details={"fields": {"pan": msg}})
    return cleaned


def normalize_required_name(
    value: str,
    *,
    field: str = "name",
    label: str = "Name",
    max_len: int = MAX_BUSINESS_NAME_LEN,
) -> str:
    """Trim whitespace, collapse runs, and validate a required name field."""
    cleaned = " ".join(value.split())
    if not cleaned:
        raise ValidationFailed(
            f"{label} is required",
            details={"fields": {field: f"{label} is required"}},
        )
    if len(cleaned) > max_len:
        msg = f"{label} must be at most {max_len} characters"
        raise ValidationFailed(msg, details={"fields": {field: msg}})
    return cleaned


def normalize_phone(value: str | None) -> str:
    """Normalize and validate an optional phone number (returns '' when blank)."""
    if value is None:
        return ""
    cleaned = " ".join(value.split())
    if not cleaned:
        return ""
    digit_count = sum(ch.isdigit() for ch in cleaned)
    if (
        len(cleaned) > MAX_PHONE_LEN
        or not _PHONE_CHARS_RE.match(cleaned)
        or digit_count < 6
    ):
        msg = "Enter a valid phone number"
        raise ValidationFailed(msg, details={"fields": {"phone": msg}})
    return cleaned


def normalize_optional_email(value: str | None) -> str:
    """Validate optional email (returns '' when blank)."""
    if value is None or not value.strip():
        return ""
    return normalize_email(value)


def normalize_optional_text(value: str | None, *, max_len: int, field: str) -> str:
    """Trim optional free-text field and enforce max length."""
    if value is None:
        return ""
    cleaned = value.strip()
    if len(cleaned) > max_len:
        msg = f"Must be at most {max_len} characters"
        raise ValidationFailed(msg, details={"fields": {field: msg}})
    return cleaned
