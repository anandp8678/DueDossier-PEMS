from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from django.test import RequestFactory

from apps.businesses import api as business_api
from apps.businesses import workspace
from apps.businesses.models import Business
from apps.core.context import ActorContext


@pytest.fixture(autouse=True)
def _reset_workspace_providers():
    saved_home = list(workspace._home_providers)
    saved_search = list(workspace._search_providers)
    saved_resolvers = list(workspace._evidence_target_resolvers)
    saved_inv_resolvers = list(workspace._invoice_context_resolvers)
    saved_ev_resolvers = list(workspace._evidence_ref_resolvers)
    workspace.clear_workspace_providers()
    yield
    workspace.clear_workspace_providers()
    for p in saved_home:
        workspace.register_home_provider(p)
    for p in saved_search:
        workspace.register_search_provider(p)
    for r in saved_resolvers:
        workspace.register_evidence_target_resolver(r)
    for r in saved_inv_resolvers:
        workspace.register_invoice_context_resolver(r)
    for r in saved_ev_resolvers:
        workspace.register_evidence_ref_resolver(r)


def test_stage_capabilities_reflect_installed_apps():
    caps = workspace.get_stage_capabilities()
    assert caps == workspace.StageCapabilities(
        parties=True,
        commerce=True,
        receivables=True,
        evidence=True,
        communications=True,
        cases=False,
        reporting=False,
    )


def test_resolve_home_mode_progression():
    caps_stage2 = workspace.StageCapabilities()
    caps_stage3 = workspace.StageCapabilities(parties=True, commerce=True)
    caps_stage4 = workspace.StageCapabilities(parties=True, commerce=True, receivables=True)
    dash = workspace.DashboardSummary(total_owed_inr="10000.00", total_overdue_inr="2500.00")

    # No data always stays in onboarding even when Stage 3/4 modules are active
    assert (
        workspace.resolve_home_mode(
            caps_stage4, customer_count=0, transaction_count=0, dashboard=dash
        )
        == "onboarding"
    )
    assert (
        workspace.resolve_home_mode(
            caps_stage2, customer_count=1, transaction_count=1, dashboard=None
        )
        == "onboarding"
    )
    assert (
        workspace.resolve_home_mode(
            caps_stage3, customer_count=2, transaction_count=1, dashboard=None
        )
        == "stage3_overview"
    )
    assert (
        workspace.resolve_home_mode(
            caps_stage4, customer_count=2, transaction_count=1, dashboard=dash
        )
        == "stage4_dashboard"
    )


def _patch_business_and_audit(monkeypatch, biz: Business, *, audit_summaries=()):
    monkeypatch.setattr(workspace, "get_business_for_actor", lambda actor: biz)

    class _FakeAuditQS:
        def __init__(self, rows):
            self._rows = rows

        def exists(self) -> bool:
            return bool(self._rows)

        def order_by(self, *args):
            return self

        def __getitem__(self, item):
            return self._rows[item]

    def fake_filter(*, business_id, **kwargs):
        assert business_id == biz.id
        if "summary__icontains" in kwargs:
            needle = kwargs["summary__icontains"].lower()
            rows = [r for r in audit_summaries if needle in r.summary.lower()]
            return _FakeAuditQS(rows)
        if kwargs.get("action") == "business.updated":
            return _FakeAuditQS([r for r in audit_summaries if r.action == "business.updated"])
        return _FakeAuditQS(audit_summaries)

    monkeypatch.setattr(workspace.AuditEvent.objects, "filter", fake_filter)


def test_home_summary_onboarding_tracks_business_details(monkeypatch):
    biz = Business(name="Kaveri Traders", enterprise_type="micro", gstin="", udyam_number="")
    actor = ActorContext(
        user_id=uuid4(),
        business_id=biz.id,
        actor_email="owner@kaveri.in",
        role="owner",
    )

    _patch_business_and_audit(monkeypatch, biz, audit_summaries=[])
    summary = workspace.get_home_summary_for_actor(actor)
    assert summary.mode == "onboarding"
    assert summary.onboarding.has_business_details is False
    assert summary.onboarding.has_customers is False
    assert summary.onboarding.has_transactions is False
    assert summary.stage3 is None
    assert summary.dashboard is None

    # Updating profile marks step 1 complete even without GSTIN/Udyam
    audit_row = SimpleNamespace(
        action="business.updated",
        summary="Updated business profile (name)",
    )
    _patch_business_and_audit(monkeypatch, biz, audit_summaries=[audit_row])
    updated_summary = workspace.get_home_summary_for_actor(actor)
    assert updated_summary.onboarding.has_business_details is True


def test_home_summary_uses_registered_stage3_and_stage4_providers(monkeypatch):
    biz = Business(name="Apex Engineering", enterprise_type="small", gstin="27AAPFU0939F1ZV")
    actor = ActorContext(
        user_id=uuid4(),
        business_id=biz.id,
        actor_email="owner@apex.in",
        role="owner",
    )
    _patch_business_and_audit(monkeypatch, biz, audit_summaries=[])

    class FakeProvider:
        def get_stage3_summary(self, business_id: UUID) -> workspace.Stage3Summary:
            assert business_id == biz.id
            return workspace.Stage3Summary(
                customers=[workspace.Stage3CustomerPreview(id=uuid4(), name="Surya Stores")],
                upcoming_transactions=[
                    workspace.Stage3TransactionDue(
                        id=uuid4(),
                        customer_name="Surya Stores",
                        reference="INV-001",
                        amount_inr="15000.00",
                        due_date="2026-12-10",
                        is_overdue=False,
                    )
                ],
                customer_count=1,
                transaction_count=1,
            )

        def get_dashboard_summary(self, business_id: UUID) -> workspace.DashboardSummary:
            assert business_id == biz.id
            return workspace.DashboardSummary(
                total_owed_inr="15000.00",
                total_overdue_inr="5000.00",
                ageing_buckets=[
                    workspace.AgeingBucket(label="0-30 days", amount_inr="5000.00", count=1)
                ],
                overdue_items=[
                    workspace.OverdueItem(
                        id=uuid4(),
                        customer_name="Surya Stores",
                        reference="INV-001",
                        due_date="2026-11-20",
                        days_overdue=11,
                        amount_inr="5000.00",
                    )
                ],
            )

    workspace.register_home_provider(FakeProvider())

    stage3_summary = workspace.get_home_summary_for_actor(
        actor, capabilities=workspace.StageCapabilities(parties=True, commerce=True)
    )
    assert stage3_summary.mode == "stage3_overview"
    assert stage3_summary.stage3 is not None
    assert stage3_summary.stage3.customer_count == 1
    assert stage3_summary.dashboard is None

    stage4_summary = workspace.get_home_summary_for_actor(
        actor,
        capabilities=workspace.StageCapabilities(parties=True, commerce=True, receivables=True),
    )
    assert stage4_summary.mode == "stage4_dashboard"
    assert stage4_summary.dashboard is not None
    assert stage4_summary.dashboard.total_overdue_inr == "5000.00"
    assert stage4_summary.stage3 is None


def test_workspace_search_scopes_business_and_providers(monkeypatch):
    biz = Business(name="Kaveri Components", enterprise_type="micro")
    actor = ActorContext(
        user_id=uuid4(),
        business_id=biz.id,
        actor_email="owner@kaveri.in",
        role="owner",
    )
    audit_row = SimpleNamespace(action="business.created", summary="Registered Kaveri Components")
    _patch_business_and_audit(monkeypatch, biz, audit_summaries=[audit_row])

    class FakeSearch:
        def search_for_business(self, business_id: UUID, query: str) -> list[workspace.SearchHit]:
            assert business_id == biz.id
            return [
                workspace.SearchHit(
                    kind="customer",
                    title="Narmada Distributors",
                    subtitle="Customer",
                    path="/customers/1",
                )
            ]

    workspace.register_search_provider(FakeSearch())

    assert workspace.search_workspace_for_actor(actor, "   ") == []
    hits = workspace.search_workspace_for_actor(actor, "Kaveri")
    titles = [h.title for h in hits]
    assert "Kaveri Components" in titles
    assert "Registered Kaveri Components" in titles
    assert "Narmada Distributors" in titles


def test_business_workspace_api_handlers(monkeypatch):
    now = datetime.now(UTC)
    biz = Business(
        name="Malabar Spice Mills",
        enterprise_type="small",
        gstin="32AAPFU0939F1Z1",
        recorded_at=now,
        updated_at=now,
    )
    actor = ActorContext(
        user_id=uuid4(),
        business_id=biz.id,
        actor_email="owner@malabar.in",
        role="owner",
    )
    _patch_business_and_audit(monkeypatch, biz, audit_summaries=[])

    req = RequestFactory().get("/api/business/home")
    req.auth = actor  # type: ignore[attr-defined]
    home = business_api.get_business_home(req)
    assert home.mode == "onboarding"
    assert home.business.name == "Malabar Spice Mills"
    assert home.onboarding.has_business_details is True

    search_req = RequestFactory().get("/api/business/search?q=Malabar")
    search_req.auth = actor  # type: ignore[attr-defined]
    search_out = business_api.search_business_workspace(search_req, q="Malabar")
    assert search_out.total >= 1
    assert search_out.items[0].title == "Malabar Spice Mills"
