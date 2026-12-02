from datetime import date
from decimal import Decimal

import pytest
from hypothesis import given
from hypothesis import strategies as st

from apps.core.domain.errors import ValidationFailed
from apps.core.domain.money import Money
from apps.core.domain.receivables import (
    ageing_bucket,
    compute_line,
    invoice_balance,
    parse_quantity,
    parse_rate,
    parse_tax_rate,
    receivable_status,
    sum_lines,
)

DUE = date(2026, 4, 30)


def m(v: str) -> Money:
    return Money.of(v)


def test_line_rounds_taxable_then_tax_half_up():
    line = compute_line(Decimal("3"), m("33.33"), Decimal("18"))
    assert line.taxable == m("99.99")
    assert line.tax == m("18.00")  # 17.9982 -> 18.00
    line = compute_line(Decimal("0.333"), m("10.00"), Decimal("5"))
    assert line.taxable == m("3.33")  # 3.33 exactly
    assert line.tax == m("0.17")  # 0.1665 -> 0.17 (half up)


def test_sum_lines_keeps_tax_separate():
    totals = sum_lines(
        [
            compute_line(Decimal("2"), m("100.00"), Decimal("18")),
            compute_line(Decimal("1"), m("50.00"), Decimal("0")),
        ]
    )
    assert totals.subtotal == m("250.00")
    assert totals.tax_total == m("36.00")
    assert totals.total == m("286.00")


def test_sum_lines_rejects_empty_and_zero_total():
    with pytest.raises(ValidationFailed):
        sum_lines([])
    with pytest.raises(ValidationFailed):
        sum_lines([compute_line(Decimal("1"), m("0.00"), Decimal("18"))])


@pytest.mark.parametrize("bad", ["0", "-1", "1.2345", "abc", 1.5, True, "NaN"])
def test_parse_quantity_rejects(bad):
    with pytest.raises(ValidationFailed):
        parse_quantity(bad)


@pytest.mark.parametrize("bad", ["-1", "100.01", "5.555", "x"])
def test_parse_tax_rate_rejects(bad):
    with pytest.raises(ValidationFailed):
        parse_tax_rate(bad)


def test_parse_rate_allows_zero_not_negative():
    assert parse_rate("0") == Money.zero()
    with pytest.raises(ValidationFailed):
        parse_rate("-1.00")


def status(paid: str, today: date, credited: str = "0", total: str = "1000.00"):
    return receivable_status(
        total=m(total), credited=m(credited), paid=m(paid), due_date=DUE, today=today
    )


def test_status_not_due_on_the_due_date_itself():
    s = status("0", DUE)
    assert (s.status, s.days_late, s.balance) == ("not_due", 0, m("1000.00"))


def test_status_overdue_from_the_next_day():
    s = status("0", date(2026, 5, 1))
    assert (s.status, s.days_late) == ("overdue", 1)


def test_status_part_paid_before_due_and_overdue_after():
    assert status("400", DUE).status == "part_paid"
    late = status("400", date(2026, 5, 31))
    assert (late.status, late.days_late, late.part_paid, late.balance) == (
        "overdue",
        31,
        True,
        m("600.00"),
    )


def test_status_paid_when_nothing_left_including_credit_notes():
    assert status("1000", date(2027, 1, 1)).status == "paid"
    assert status("700", date(2027, 1, 1), credited="300").status == "paid"
    s = status("700", date(2027, 1, 1), credited="300")
    assert s.days_late == 0


@pytest.mark.parametrize(
    "days,key",
    [
        (-5, "not_due"),
        (0, "not_due"),
        (1, "1_30"),
        (30, "1_30"),
        (31, "31_60"),
        (60, "31_60"),
        (61, "61_90"),
        (90, "61_90"),
        (91, "90_plus"),
    ],
)
def test_ageing_bucket_edges(days, key):
    assert ageing_bucket(days) == key


paise = st.integers(min_value=1, max_value=10**9).map(lambda n: Money(Decimal(n) / 100))


@given(
    total=paise,
    events=st.lists(st.tuples(st.sampled_from(["pay", "reverse", "credit"]), paise), max_size=30),
)
def test_balance_always_total_minus_credits_minus_net_paid(total, events):
    """Replay random payments/reversals/credits; balance never drifts from the formula."""
    credited, paid = Money.zero(), Money.zero()
    payments: list[Money] = []
    for kind, amount in events:
        balance = invoice_balance(total=total, credited=credited, paid=paid)
        if kind == "pay":
            applied = amount if amount <= balance else balance  # surplus stays as credit
            if applied > Money.zero():
                payments.append(applied)
                paid = paid + applied
        elif kind == "reverse" and payments:
            paid = paid - payments.pop()
        elif kind == "credit" and amount <= balance:
            credited = credited + amount
        balance = invoice_balance(total=total, credited=credited, paid=paid)
        assert balance == total - credited - paid
        assert Money.zero() <= balance <= total
