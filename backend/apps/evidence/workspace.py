"""Stage 5 search provider wired into apps.businesses.workspace."""

from __future__ import annotations

from uuid import UUID

from django.db.models import Q

from apps.businesses.workspace import SearchHit, register_search_provider
from apps.core.domain.evidence import short_sha256
from apps.evidence.models import EvidenceItem


class EvidenceWorkspaceProvider:
    """Exposes active evidence items in global workspace search."""

    def search_for_business(self, business_id: UUID, query: str) -> list[SearchHit]:
        matches = (
            EvidenceItem.objects.for_business(business_id)
            .filter(removed_at__isnull=True)
            .filter(
                Q(title__icontains=query)
                | Q(original_filename__icontains=query)
                | Q(sha256__icontains=query)
            )
            .order_by("-recorded_at", "-id")[:5]
        )
        return [
            SearchHit(
                kind="evidence",
                title=item.title,
                subtitle=f"{item.get_evidence_type_display()} · {short_sha256(item.sha256)}",
                path=f"/evidence?highlight={item.id}",
            )
            for item in matches
        ]


_SEARCH_PROVIDER = EvidenceWorkspaceProvider()


def install_evidence_providers() -> None:
    """Register Stage 5 search provider idempotently."""
    register_search_provider(_SEARCH_PROVIDER)
