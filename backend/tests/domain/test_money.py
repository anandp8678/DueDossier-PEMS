from decimal import Decimal

import pytest
from hypothesis import given
from hypothesis import strategies as st

from apps.core.domain.money import MAX_ABS, Money, MoneyError, format_inr, parse_amount, round_money

paise = st.integers(min_value=-(10**13), max_value=10**13).map(lambda n: Decimal(n) / 100)


def test_round_half_up_not_bankers():
    assert round_money(Decimal("2.675")) == Decimal("2.68")
    assert round_money(Decimal("0.125")) == Decimal("0.13")
    assert round_money(Decimal("-0.125")) == Decimal("-0.13")


@pytest.mark.parametrize("bad", [1.5, True, "abc", "NaN", "Infinity", "1.234", "", "1e30"])
def test_parse_rejects(bad):
    with pytest.raises(MoneyError):
        parse_amount(bad)


@pytest.mark.parametrize(
    "good,out", [("10", "10.00"), ("10.5", "10.50"), (" 7.05 ", "7.05"), (3, "3.00")]
)
def test_parse_accepts(good, out):
    assert Money.of(good).to_str() == out


def test_max_bound():
    assert Money.of(MAX_ABS)
    with pytest.raises(MoneyError):
        parse_amount("1000000000000.00")


@given(paise, paise)
def test_add_sub_roundtrip(a, b):
    ma, mb = Money(a), Money(b)
    assert (ma + mb) - mb == ma
    assert ma + mb == mb + ma


@given(paise)
def test_string_roundtrip(a):
    m = Money(a)
    assert Money.of(m.to_str()) == m


@given(st.integers(min_value=-(10**12), max_value=10**12), st.integers(min_value=1, max_value=50))
def test_allocate_sums_exactly(n, parts):
    total = Money(Decimal(n) / 100)
    shares = total.allocate(parts)
    assert len(shares) == parts
    assert sum((s.amount for s in shares), Decimal(0)) == total.amount
    amounts = [abs(s.amount) for s in shares]
    assert max(amounts) - min(amounts) <= Decimal("0.01")


def test_percent_rounds_once():
    assert Money.of("100.00").percent("18").to_str() == "18.00"
    assert Money.of("33.33").percent("18").to_str() == "6.00"


def test_money_requires_decimal():
    with pytest.raises(MoneyError):
        Money(1.5)  # type: ignore[arg-type]


@pytest.mark.parametrize(
    "v,out",
    [
        ("0", "₹0.00"),
        ("999", "₹999.00"),
        ("1000", "₹1,000.00"),
        ("100000", "₹1,00,000.00"),
        ("1234567.5", "₹12,34,567.50"),
        ("-12345.67", "-₹12,345.67"),
        ("999999999999.99", "₹9,99,99,99,99,999.99"),
    ],
)
def test_format_inr(v, out):
    assert format_inr(v) == out


def test_overflow_is_an_error_not_silent():
    with pytest.raises(MoneyError):
        Money.of(MAX_ABS) + Money.of("0.01")
