from django.http import HttpRequest
from ninja import Router

from apps.businesses.models import Business
from apps.businesses.schemas import (
    AgeingBucketOut,
    AuditEventOut,
    AuditListOut,
    BusinessHomeOut,
    BusinessOut,
    BusinessUpdateIn,
    DashboardSummaryOut,
    OnboardingOut,
    OverdueItemOut,
    SearchHitOut,
    Stage3CustomerItemOut,
    Stage3SummaryOut,
    Stage3TransactionItemOut,
    StageCapabilitiesOut,
    TopDebtorOut,
    WorkspaceSearchOut,
)
from apps.businesses.services import get_business_for_actor, update_business_profile
from apps.businesses.workspace import (
    HomeSummary,
    get_home_summary_for_actor,
    search_workspace_for_actor,
)
from apps.core.audit import list_audit_events_for_business
from apps.core.context import get_actor, get_client_ip
from apps.core.models import AuditEvent

router = Router(tags=["business"])


def _to_business_out(biz: Business) -> BusinessOut:
    return BusinessOut(
        id=biz.id,
        name=biz.name,
        enterprise_type=biz.enterprise_type,
        gstin=biz.gstin,
        udyam_number=biz.udyam_number,
        recorded_at=biz.recorded_at,
        updated_at=biz.updated_at,
    )


def _to_home_out(summary: HomeSummary) -> BusinessHomeOut:
    stage3_out = (
        Stage3SummaryOut(
            customers=[
                Stage3CustomerItemOut(id=c.id, name=c.name, subtitle=c.subtitle)
                for c in summary.stage3.customers
            ],
            upcoming_transactions=[
                Stage3TransactionItemOut(
                    id=tx.id,
                    customer_name=tx.customer_name,
                    reference=tx.reference,
                    amount_inr=tx.amount_inr,
                    due_date=tx.due_date,
                    is_overdue=tx.is_overdue,
                )
                for tx in summary.stage3.upcoming_transactions
            ],
            customer_count=summary.stage3.customer_count,
            transaction_count=summary.stage3.transaction_count,
        )
        if summary.stage3 is not None
        else None
    )
    dashboard_out = (
        DashboardSummaryOut(
            total_owed_inr=summary.dashboard.total_owed_inr,
            total_overdue_inr=summary.dashboard.total_overdue_inr,
            ageing_buckets=[
                AgeingBucketOut(label=b.label, amount_inr=b.amount_inr, count=b.count, key=b.key)
                for b in summary.dashboard.ageing_buckets
            ],
            overdue_items=[
                OverdueItemOut(
                    id=item.id,
                    customer_name=item.customer_name,
                    reference=item.reference,
                    due_date=item.due_date,
                    days_overdue=item.days_overdue,
                    amount_inr=item.amount_inr,
                )
                for item in summary.dashboard.overdue_items
            ],
            due_this_week_inr=summary.dashboard.due_this_week_inr,
            received_last_30_days_inr=summary.dashboard.received_last_30_days_inr,
            top_debtors=[
                TopDebtorOut(
                    customer_id=d.customer_id,
                    customer_name=d.customer_name,
                    balance_inr=d.balance_inr,
                    overdue_inr=d.overdue_inr,
                )
                for d in summary.dashboard.top_debtors
            ],
        )
        if summary.dashboard is not None
        else None
    )
    return BusinessHomeOut(
        mode=summary.mode,
        business=_to_business_out(summary.business),
        capabilities=StageCapabilitiesOut(
            parties=summary.capabilities.parties,
            commerce=summary.capabilities.commerce,
            receivables=summary.capabilities.receivables,
            evidence=summary.capabilities.evidence,
            communications=summary.capabilities.communications,
            cases=summary.capabilities.cases,
            reporting=summary.capabilities.reporting,
        ),
        onboarding=OnboardingOut(
            has_business_details=summary.onboarding.has_business_details,
            has_customers=summary.onboarding.has_customers,
            has_transactions=summary.onboarding.has_transactions,
            customer_count=summary.onboarding.customer_count,
            transaction_count=summary.onboarding.transaction_count,
        ),
        stage3=stage3_out,
        dashboard=dashboard_out,
    )


def _to_audit_out(event: AuditEvent) -> AuditEventOut:
    return AuditEventOut(
        id=event.id,
        action=event.action,
        target_type=event.target_type,
        target_id=event.target_id,
        actor_email=event.actor_email,
        summary=event.summary,
        changes=event.changes,
        request_id=event.request_id,
        recorded_at=event.recorded_at,
    )


@router.get("", response=BusinessOut, summary="Get the signed-in owner's business profile")
def get_business(request: HttpRequest) -> BusinessOut:
    actor = get_actor(request)
    return _to_business_out(get_business_for_actor(actor))


@router.patch("", response=BusinessOut, summary="Update the signed-in owner's business profile")
def patch_business(request: HttpRequest, payload: BusinessUpdateIn) -> BusinessOut:
    actor = get_actor(request)
    biz = update_business_profile(
        actor,
        name=payload.name,
        enterprise_type=payload.enterprise_type,
        gstin=payload.gstin,
        udyam_number=payload.udyam_number,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_business_out(biz)


@router.get(
    "/audit", response=AuditListOut, summary="List immutable diary entries for own business"
)
def list_business_audit(
    request: HttpRequest,
    limit: int = 50,
    offset: int = 0,
) -> AuditListOut:
    actor = get_actor(request)
    events, total = list_audit_events_for_business(
        actor.business_id, limit=limit, offset=offset
    )
    return AuditListOut(
        items=[_to_audit_out(e) for e in events],
        total=total,
    )


@router.get(
    "/home",
    response=BusinessHomeOut,
    summary="Get stage capabilities and home workspace summary for own business",
)
def get_business_home(request: HttpRequest) -> BusinessHomeOut:
    actor = get_actor(request)
    return _to_home_out(get_home_summary_for_actor(actor))


@router.get(
    "/search",
    response=WorkspaceSearchOut,
    summary="Search records and navigation shortcuts within own business",
)
def search_business_workspace(
    request: HttpRequest,
    q: str = "",
    limit: int = 12,
) -> WorkspaceSearchOut:
    actor = get_actor(request)
    hits = search_workspace_for_actor(actor, q, limit=limit)
    return WorkspaceSearchOut(
        query=q.strip(),
        items=[
            SearchHitOut(kind=h.kind, title=h.title, subtitle=h.subtitle, path=h.path) for h in hits
        ],
        total=len(hits),
    )
