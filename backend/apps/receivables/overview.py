"""Who owes what and who is late: the overdue list and owed/overdue/credit totals."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Literal
from uuid import UUID

from django.db.models import F, Q, QuerySet

from apps.businesses.models import Business
from apps.businesses.services import get_business_for_actor
from apps.core.context import ActorContext
from apps.core.domain.dates import add_days, ist_today
from apps.core.domain.money import Money
from apps.receivables.balances import ZERO, open_totals, unapplied_credit, with_balances
from apps.receivables.models import Invoice, Payment

OverdueBucket = Literal["1_30", "31_60", "61_90", "90_plus"]

# days late = today − due_date, so a days-late range is a due-date range.
_BUCKET_DAYS: dict[OverdueBucket, tuple[int, int | None]] = {
    "1_30": (1, 30),
    "31_60": (31, 60),
    "61_90": (61, 90),
    "90_plus": (91, None),
}


@dataclass(frozen=True, slots=True)
class ReceivablesSummary:
    owed: Money
    overdue: Money
    credit: Money


def overdue_invoices(business_id: UUID, today: date) -> QuerySet[Invoice]:
    """Unpaid invoices past their due date, most days late first, then biggest balance."""
    return (
        with_balances(Invoice.objects.for_business(business_id))
        .select_related("customer", "transaction")
        .filter(Q(balance__gt=ZERO), Q(due_date__lt=today))
        .order_by("due_date", F("balance").desc(), "invoice_number")
    )


def list_overdue_for_actor(
    actor: ActorContext,
    *,
    customer_id: UUID | None = None,
    bucket: OverdueBucket | None = None,
    query: str = "",
    today: date | None = None,
) -> tuple[list[Invoice], Business, date]:
    biz = get_business_for_actor(actor)
    ref_today = today or ist_today()
    qs = overdue_invoices(biz.id, ref_today)
    if customer_id is not None:
        qs = qs.filter(customer_id=customer_id)
    if bucket is not None:
        min_days, max_days = _BUCKET_DAYS[bucket]
        qs = qs.filter(due_date__lte=add_days(ref_today, -min_days))
        if max_days is not None:
            qs = qs.filter(due_date__gte=add_days(ref_today, -max_days))
    cleaned = query.strip()
    if cleaned:
        qs = qs.filter(Q(invoice_number__icontains=cleaned) | Q(customer__name__icontains=cleaned))
    # shortcut: no pagination; fine for a micro business's few hundred invoices, add past ~1,000.
    return list(qs), biz, ref_today


def get_summary_for_actor(
    actor: ActorContext,
    *,
    customer_id: UUID | None = None,
    today: date | None = None,
) -> ReceivablesSummary:
    """Owed, overdue and unapplied credit for the whole business or one customer."""
    biz = get_business_for_actor(actor)
    invoices = with_balances(Invoice.objects.for_business(biz.id))
    payments = Payment.objects.for_business(biz.id)
    if customer_id is not None:
        invoices = invoices.filter(customer_id=customer_id)
        payments = payments.filter(customer_id=customer_id)
    owed, overdue = open_totals(invoices, today or ist_today())
    return ReceivablesSummary(owed=owed, overdue=overdue, credit=unapplied_credit(payments))
