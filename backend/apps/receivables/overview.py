"""Who owes what and who is late: the overdue list and owed/overdue/credit totals."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Literal
from uuid import UUID

from django.db.models import Aggregate, Count, F, Q, QuerySet, Sum

from apps.businesses.models import Business
from apps.businesses.services import get_business_for_actor
from apps.businesses.workspace import AgeingBucket, DashboardSummary, OverdueItem, TopDebtor
from apps.core.context import ActorContext
from apps.core.domain.dates import add_days, days_between, ist_today
from apps.core.domain.money import Money
from apps.core.domain.receivables import AGEING_BUCKETS
from apps.receivables.balances import ZERO, open_totals, unapplied_credit, with_balances
from apps.receivables.models import Invoice, Payment, PaymentKind

OverdueBucket = Literal["1_30", "31_60", "61_90", "90_plus"]

# days late = today − due_date, so a days-late range is a due-date range.
_BUCKET_DAYS: dict[OverdueBucket, tuple[int, int | None]] = {
    "1_30": (1, 30),
    "31_60": (31, 60),
    "61_90": (61, 90),
    "90_plus": (91, None),
}


def _bucket_q(bucket: OverdueBucket, today: date) -> Q:
    min_days, max_days = _BUCKET_DAYS[bucket]
    q = Q(due_date__lte=add_days(today, -min_days))
    if max_days is not None:
        q &= Q(due_date__gte=add_days(today, -max_days))
    return q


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
        qs = qs.filter(_bucket_q(bucket, ref_today))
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


TOP_DEBTORS = 5
OVERDUE_PREVIEW = 10


def build_dashboard(business_id: UUID, today: date) -> DashboardSummary | None:
    """Home receivables dashboard. None until the first invoice (Home stays in Stage 3 mode)."""
    if not Invoice.objects.filter(business_id=business_id).exists():
        return None

    open_qs = with_balances(Invoice.objects.for_business(business_id)).filter(Q(balance__gt=ZERO))
    week_end = add_days(today, 6)
    bucket_q: dict[str, Q] = {"not_due": Q(due_date__gte=today)}
    bucket_q.update({b: _bucket_q(b, today) for b in _BUCKET_DAYS})

    aggs: dict[str, Aggregate] = {
        "owed": Sum("balance"),
        "overdue": Sum("balance", filter=Q(due_date__lt=today)),
        "week": Sum("balance", filter=Q(due_date__gte=today, due_date__lte=week_end)),
    }
    for name, q in bucket_q.items():
        aggs[f"{name}_sum"] = Sum("balance", filter=q)
        aggs[f"{name}_count"] = Count("id", filter=q)
    sums = open_qs.aggregate(**aggs)

    received = Payment.objects.filter(
        business_id=business_id,
        kind=PaymentKind.RECEIPT,
        reversed_by__isnull=True,
        received_on__gte=add_days(today, -29),
        received_on__lte=today,
    ).aggregate(s=Sum("amount"))["s"]

    debtors = (
        open_qs.values("customer_id", "customer__name")
        .annotate(
            owed=Sum("balance"),
            late=Sum("balance", filter=Q(due_date__lt=today)),
        )
        .order_by("-owed", "customer__name")[:TOP_DEBTORS]
    )

    def inr(value: Decimal | None) -> str:
        return Money(value or ZERO).to_str()

    return DashboardSummary(
        total_owed_inr=inr(sums["owed"]),
        total_overdue_inr=inr(sums["overdue"]),
        due_this_week_inr=inr(sums["week"]),
        received_last_30_days_inr=inr(received),
        ageing_buckets=[
            AgeingBucket(
                key=k,
                label=label,
                amount_inr=inr(sums[f"{k}_sum"]),
                count=sums[f"{k}_count"],
            )
            for k, label in AGEING_BUCKETS
        ],
        overdue_items=[
            OverdueItem(
                id=inv.id,
                customer_name=inv.customer.name,
                reference=inv.invoice_number,
                due_date=inv.due_date.isoformat(),
                days_overdue=days_between(inv.due_date, today),
                amount_inr=inr(inv.balance),  # type: ignore[attr-defined]
            )
            for inv in overdue_invoices(business_id, today)[:OVERDUE_PREVIEW]
        ],
        top_debtors=[
            TopDebtor(
                customer_id=d["customer_id"],
                customer_name=d["customer__name"],
                balance_inr=inr(d["owed"]),
                overdue_inr=inr(d["late"]),
            )
            for d in debtors
        ],
    )
