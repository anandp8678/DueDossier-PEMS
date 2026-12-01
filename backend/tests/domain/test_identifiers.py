import pytest

from apps.core.domain.errors import ValidationFailed
from apps.core.domain.identifiers import (
    compute_gstin_check_digit,
    normalize_business_name,
    normalize_email,
    normalize_optional_email,
    normalize_optional_text,
    normalize_phone,
    normalize_required_name,
    validate_gstin,
    validate_pan,
    validate_udyam,
)


def test_normalize_email_valid():
    assert normalize_email("  Owner@Example.COM ") == "owner@example.com"


@pytest.mark.parametrize(
    "bad",
    ["", "   ", "not-an-email", "a@b", "a b@example.com", "a@" + "x" * 255],
)
def test_normalize_email_invalid(bad):
    with pytest.raises(ValidationFailed) as exc:
        normalize_email(bad)
    assert "email" in exc.value.details["fields"]


def test_normalize_business_name():
    assert normalize_business_name("  Shree   Ganesh\nTraders  ") == "Shree Ganesh Traders"


def test_normalize_business_name_invalid():
    with pytest.raises(ValidationFailed) as exc:
        normalize_business_name("   ", field="business_name")
    assert "business_name" in exc.value.details["fields"]

    with pytest.raises(ValidationFailed):
        normalize_business_name("A" * 201)


def test_validate_gstin_blank_allowed():
    assert validate_gstin(None) == ""
    assert validate_gstin("   ") == ""


def test_validate_gstin_valid_and_normalized():
    assert validate_gstin(" 27aapfu0939f1zv ") == "27AAPFU0939F1ZV"
    stub = "29AAACB2894G1Z"
    full = stub + compute_gstin_check_digit(stub)
    assert validate_gstin(full) == full


@pytest.mark.parametrize(
    "bad",
    [
        "27AAPFU0939F1Z0",  # wrong check digit
        "00AAPFU0939F1ZV",  # invalid state code 00
        "27AAPFU0939F1A1",  # 14th char must be Z
        "27AAPFU0939F1Z",   # too short
        "27123450939F1ZV",  # invalid PAN structure
    ],
)
def test_validate_gstin_invalid(bad):
    with pytest.raises(ValidationFailed) as exc:
        validate_gstin(bad)
    assert "gstin" in exc.value.details["fields"]


def test_validate_udyam_blank_allowed():
    assert validate_udyam(None) == ""
    assert validate_udyam("") == ""


def test_validate_udyam_valid_and_normalized():
    assert validate_udyam(" udyam-mh-01-0000123 ") == "UDYAM-MH-01-0000123"


@pytest.mark.parametrize(
    "bad",
    [
        "UDYAM-MH-01-000012",    # 6 digits instead of 7
        "UDYAM-MH-1-0000123",    # 1-digit district
        "UDYAM-27-01-0000123",   # numeric state
        "UDY-MH-01-0000123",     # wrong prefix
    ],
)
def test_validate_udyam_invalid(bad):
    with pytest.raises(ValidationFailed) as exc:
        validate_udyam(bad)
    assert "udyam_number" in exc.value.details["fields"]


def test_validate_pan():
    assert validate_pan(None) == ""
    assert validate_pan("  ") == ""
    assert validate_pan(" aapfu0939f ") == "AAPFU0939F"
    for bad in ("AAPFU0939", "123450939F", "AAPFU09391"):
        with pytest.raises(ValidationFailed) as exc:
            validate_pan(bad)
        assert "pan" in exc.value.details["fields"]


def test_normalize_party_name_and_contact_fields():
    assert normalize_required_name("  Kaveri   Pumps ", label="Customer name") == "Kaveri Pumps"
    with pytest.raises(ValidationFailed) as exc:
        normalize_required_name("   ", label="Customer name")
    assert "Customer name is required" in exc.value.details["fields"]["name"]

    assert normalize_phone("  +91  98200-12345 ") == "+91 98200-12345"
    assert normalize_phone("   ") == ""
    with pytest.raises(ValidationFailed) as exc:
        normalize_phone("123")
    assert "phone" in exc.value.details["fields"]

    assert normalize_optional_email("") == ""
    assert normalize_optional_email(" Accounts@Firm.IN ") == "accounts@firm.in"
    assert normalize_optional_text("  note  ", max_len=20, field="notes") == "note"
    with pytest.raises(ValidationFailed):
        normalize_optional_text("x" * 21, max_len=20, field="notes")
