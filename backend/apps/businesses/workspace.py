"""Stage-aware workspace summary and search orchestration for a single business.

Higher stages (parties, commerce, receivables, evidence, cases, reporting) live above
``apps.businesses`` in the import-linter hierarchy, so they integrate via lightweight
provider protocols registered at startup rather than direct upward imports.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Literal, Protocol
from uuid import UUID

from django.apps import apps

from apps.businesses.models import Business
from apps.businesses.services import get_business_for_actor
from apps.core.context import ActorContext
from apps.core.models import AuditEvent

HomeMode = Literal["onboarding", "stage3_overview", "stage4_dashboard"]


@dataclass(frozen=True, slots=True)
class StageCapabilities:
    """Indicates which domain stages are currently installed/active."""

    parties: bool = False
    commerce: bool = False
    receivables: bool = False
    evidence: bool = False
    communications: bool = False
    cases: bool = False
    reporting: bool = False


@dataclass(frozen=True, slots=True)
class OnboardingProgress:
    has_business_details: bool
    has_customers: bool
    has_transactions: bool
    customer_count: int = 0
    transaction_count: int = 0


@dataclass(frozen=True, slots=True)
class Stage3CustomerPreview:
    id: UUID
    name: str
    subtitle: str = ""


@dataclass(frozen=True, slots=True)
class Stage3TransactionDue:
    id: UUID
    customer_name: str
    reference: str
    amount_inr: str
    due_date: str
    is_overdue: bool = False


@dataclass(frozen=True, slots=True)
class Stage3Summary:
    customers: list[Stage3CustomerPreview] = field(default_factory=list)
    upcoming_transactions: list[Stage3TransactionDue] = field(default_factory=list)
    customer_count: int = 0
    transaction_count: int = 0


@dataclass(frozen=True, slots=True)
class AgeingBucket:
    label: str
    amount_inr: str
    count: int = 0
    key: str = ""


@dataclass(frozen=True, slots=True)
class OverdueItem:
    id: UUID
    customer_name: str
    reference: str
    due_date: str
    days_overdue: int
    amount_inr: str


@dataclass(frozen=True, slots=True)
class TopDebtor:
    customer_id: UUID
    customer_name: str
    balance_inr: str
    overdue_inr: str


@dataclass(frozen=True, slots=True)
class DashboardSummary:
    total_owed_inr: str
    total_overdue_inr: str
    ageing_buckets: list[AgeingBucket] = field(default_factory=list)
    overdue_items: list[OverdueItem] = field(default_factory=list)
    due_this_week_inr: str = "0.00"
    received_last_30_days_inr: str = "0.00"
    top_debtors: list[TopDebtor] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class HomeSummary:
    mode: HomeMode
    business: Business
    capabilities: StageCapabilities
    onboarding: OnboardingProgress
    stage3: Stage3Summary | None = None
    dashboard: DashboardSummary | None = None


@dataclass(frozen=True, slots=True)
class SearchHit:
    kind: str
    title: str
    subtitle: str
    path: str


@dataclass(frozen=True, slots=True)
class EvidenceTargetInfo:
    """Display metadata for a linkable record belonging strictly to one business."""

    target_type: str
    target_id: UUID
    label: str
    path: str


@dataclass(frozen=True, slots=True)
class InvoiceContextInfo:
    """Read-only invoice facts needed for follow-up linking and courteous reminder drafts."""

    id: UUID
    customer_id: UUID
    customer_name: str
    invoice_number: str
    invoice_date: date
    due_date: date
    total_inr: str
    balance_inr: str
    days_late: int


@dataclass(frozen=True, slots=True)
class EvidenceRefInfo:
    """Read-only evidence metadata needed when attaching files to follow-ups."""

    id: UUID
    title: str
    original_filename: str
    detected_mime: str
    short_sha256: str
    is_audio: bool


class HomeDataProvider(Protocol):
    """Contract implemented by Stage 3/4 modules to contribute home workspace metrics."""

    def get_stage3_summary(self, business_id: UUID) -> Stage3Summary | None: ...

    def get_dashboard_summary(self, business_id: UUID) -> DashboardSummary | None: ...


class SearchDataProvider(Protocol):
    """Contract implemented by higher stages to expose business-scoped search hits."""

    def search_for_business(self, business_id: UUID, query: str) -> list[SearchHit]: ...


class EvidenceTargetResolver(Protocol):
    """Contract implemented by Stage 3/4 modules to validate and label evidence links."""

    def supports_evidence_target(self, target_type: str) -> bool: ...

    def resolve_evidence_target(
        self, business_id: UUID, target_type: str, target_id: UUID
    ) -> EvidenceTargetInfo | None: ...


class InvoiceContextResolver(Protocol):
    """Contract implemented by Stage 4 receivables to supply tenant-scoped invoice context."""

    def resolve_invoice_context(
        self, business_id: UUID, invoice_id: UUID, *, today: date | None = None
    ) -> InvoiceContextInfo | None: ...


class EvidenceRefResolver(Protocol):
    """Contract implemented by Stage 5 evidence to validate attachments for follow-up logs."""

    def resolve_evidence_ref(
        self, business_id: UUID, evidence_id: UUID
    ) -> EvidenceRefInfo | None: ...


_home_providers: list[HomeDataProvider] = []
_search_providers: list[SearchDataProvider] = []
_evidence_target_resolvers: list[EvidenceTargetResolver] = []
_invoice_context_resolvers: list[InvoiceContextResolver] = []
_evidence_ref_resolvers: list[EvidenceRefResolver] = []


def register_home_provider(provider: HomeDataProvider) -> None:
    """Register a Stage 3+ provider for Home metrics (idempotent per instance)."""
    if provider not in _home_providers:
        _home_providers.append(provider)


def register_search_provider(provider: SearchDataProvider) -> None:
    """Register a Stage 3+ search provider (idempotent per instance)."""
    if provider not in _search_providers:
        _search_providers.append(provider)


def register_evidence_target_resolver(resolver: EvidenceTargetResolver) -> None:
    """Register a Stage 3+ target resolver for evidence links (idempotent per instance)."""
    if resolver not in _evidence_target_resolvers:
        _evidence_target_resolvers.append(resolver)


def register_invoice_context_resolver(resolver: InvoiceContextResolver) -> None:
    """Register a Stage 4 resolver for invoice follow-up linking and message drafts."""
    if resolver not in _invoice_context_resolvers:
        _invoice_context_resolvers.append(resolver)


def register_evidence_ref_resolver(resolver: EvidenceRefResolver) -> None:
    """Register a Stage 5 resolver for attaching evidence items to follow-up logs."""
    if resolver not in _evidence_ref_resolvers:
        _evidence_ref_resolvers.append(resolver)


def resolve_registered_evidence_target(
    business_id: UUID, target_type: str, target_id: UUID
) -> EvidenceTargetInfo | None:
    """Resolve a target record via registered Stage 3/4 resolvers."""
    for resolver in _evidence_target_resolvers:
        if resolver.supports_evidence_target(target_type):
            return resolver.resolve_evidence_target(business_id, target_type, target_id)
    return None


def resolve_invoice_context(
    business_id: UUID, invoice_id: UUID, *, today: date | None = None
) -> InvoiceContextInfo | None:
    """Resolve invoice metadata strictly within `business_id`."""
    for resolver in _invoice_context_resolvers:
        found = resolver.resolve_invoice_context(business_id, invoice_id, today=today)
        if found is not None:
            return found
    return None


def resolve_evidence_ref(business_id: UUID, evidence_id: UUID) -> EvidenceRefInfo | None:
    """Resolve active evidence metadata strictly within `business_id`."""
    for resolver in _evidence_ref_resolvers:
        found = resolver.resolve_evidence_ref(business_id, evidence_id)
        if found is not None:
            return found
    return None


def clear_workspace_providers() -> None:
    """Clear registered workspace providers (intended for isolated tests)."""
    _home_providers.clear()
    _search_providers.clear()
    _evidence_target_resolvers.clear()
    _invoice_context_resolvers.clear()
    _evidence_ref_resolvers.clear()


def get_stage_capabilities() -> StageCapabilities:
    """Detect which DueDossier domain stages are active in this build."""
    return StageCapabilities(
        parties=apps.is_installed("apps.parties"),
        commerce=apps.is_installed("apps.commerce"),
        receivables=apps.is_installed("apps.receivables"),
        evidence=apps.is_installed("apps.evidence"),
        communications=apps.is_installed("apps.communications"),
        cases=apps.is_installed("apps.cases"),
        reporting=apps.is_installed("apps.reporting"),
    )


def resolve_home_mode(
    capabilities: StageCapabilities,
    *,
    customer_count: int,
    transaction_count: int,
    dashboard: DashboardSummary | None,
) -> HomeMode:
    """Pick the calmest useful Home state based on stage progress and business data."""
    has_any_data = customer_count > 0 or transaction_count > 0
    if not has_any_data:
        return "onboarding"
    if capabilities.receivables and dashboard is not None:
        return "stage4_dashboard"
    if capabilities.parties or capabilities.commerce:
        return "stage3_overview"
    return "onboarding"


def get_home_summary_for_actor(
    actor: ActorContext,
    *,
    capabilities: StageCapabilities | None = None,
) -> HomeSummary:
    """Build the workspace Home summary strictly scoped to the actor's business."""
    biz = get_business_for_actor(actor)
    caps = capabilities if capabilities is not None else get_stage_capabilities()

    has_business_details = (
        bool(biz.gstin or biz.udyam_number)
        or AuditEvent.objects.filter(business_id=biz.id, action="business.updated").exists()
    )

    stage3: Stage3Summary | None = None
    dashboard: DashboardSummary | None = None
    for provider in _home_providers:
        if stage3 is None:
            stage3 = provider.get_stage3_summary(biz.id)
        if dashboard is None:
            dashboard = provider.get_dashboard_summary(biz.id)

    customer_count = stage3.customer_count if stage3 else 0
    transaction_count = stage3.transaction_count if stage3 else 0
    mode = resolve_home_mode(
        caps,
        customer_count=customer_count,
        transaction_count=transaction_count,
        dashboard=dashboard,
    )

    onboarding = OnboardingProgress(
        has_business_details=has_business_details,
        has_customers=customer_count > 0,
        has_transactions=transaction_count > 0,
        customer_count=customer_count,
        transaction_count=transaction_count,
    )

    return HomeSummary(
        mode=mode,
        business=biz,
        capabilities=caps,
        onboarding=onboarding,
        stage3=stage3 if mode == "stage3_overview" else None,
        dashboard=dashboard if mode == "stage4_dashboard" else None,
    )


_STATIC_SHORTCUTS: tuple[tuple[tuple[str, ...], SearchHit], ...] = (
    (
        ("business", "profile", "gst", "gstin", "udyam", "settings", "account"),
        SearchHit(
            kind="setting",
            title="Business profile & GST/Udyam details",
            subtitle="Settings — view or update your business information",
            path="/settings",
        ),
    ),
    (
        ("diary", "audit", "history", "activity", "log"),
        SearchHit(
            kind="setting",
            title="Action Diary",
            subtitle="Settings — immutable log of account & business changes",
            path="/settings#action-diary",
        ),
    ),
    (
        ("language", "hindi", "malayalam", "english"),
        SearchHit(
            kind="setting",
            title="Report languages",
            subtitle="Settings — English active; Hindi & Malayalam planned",
            path="/settings#language-settings",
        ),
    ),
    (
        ("status", "health", "database", "ready"),
        SearchHit(
            kind="system",
            title="System status",
            subtitle="Check database readiness and migration status",
            path="/status",
        ),
    ),
)


def search_workspace_for_actor(
    actor: ActorContext,
    query: str,
    *,
    limit: int = 12,
) -> list[SearchHit]:
    """Search tenant-scoped business records and registered Stage 3+ providers."""
    q = query.strip()
    if not q:
        return []

    biz = get_business_for_actor(actor)
    q_lower = q.lower()
    hits: list[SearchHit] = []

    if q_lower in biz.name.lower() or (biz.gstin and q_lower in biz.gstin.lower()):
        hits.append(
            SearchHit(
                kind="business",
                title=biz.name,
                subtitle=f"Business profile ({biz.enterprise_type})",
                path="/settings",
            )
        )

    for keywords, shortcut in _STATIC_SHORTCUTS:
        if any(q_lower in kw or kw in q_lower for kw in keywords):
            hits.append(shortcut)

    for provider in _search_providers:
        hits.extend(provider.search_for_business(biz.id, q))

    audit_matches = AuditEvent.objects.filter(
        business_id=biz.id, summary__icontains=q
    ).order_by("-recorded_at", "-id")[:5]
    for event in audit_matches:
        hits.append(
            SearchHit(
                kind="diary",
                title=event.summary,
                subtitle=f"Action Diary ({event.action})",
                path="/settings#action-diary",
            )
        )

    clamped = max(1, min(limit, 25))
    return hits[:clamped]
