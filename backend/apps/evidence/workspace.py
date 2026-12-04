"""Stage 5 search provider wired into apps.businesses.workspace."""

from __future__ import annotations

from uuid import UUID

from django.db.models import Q

from apps.businesses.workspace import (
    EvidenceRefInfo,
    SearchHit,
    register_evidence_ref_resolver,
    register_search_provider,
)
from apps.core.domain.evidence import is_audio_mime, short_sha256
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


class EvidenceRefProvider:
    """Exposes active evidence references to Stage 6 communications without layer coupling."""

    def resolve_evidence_ref(self, business_id: UUID, evidence_id: UUID) -> EvidenceRefInfo | None:
        item = (
            EvidenceItem.objects.for_business(business_id)
            .filter(id=evidence_id, removed_at__isnull=True)
            .only("id", "title", "original_filename", "detected_mime", "sha256")
            .first()
        )
        if item is None:
            return None
        return EvidenceRefInfo(
            id=item.id,
            title=item.title,
            original_filename=item.original_filename,
            detected_mime=item.detected_mime,
            short_sha256=short_sha256(item.sha256),
            is_audio=is_audio_mime(item.detected_mime),
        )


_SEARCH_PROVIDER = EvidenceWorkspaceProvider()
_EVIDENCE_REF_PROVIDER = EvidenceRefProvider()


def install_evidence_providers() -> None:
    """Register Stage 5 search and reference providers idempotently."""
    register_search_provider(_SEARCH_PROVIDER)
    register_evidence_ref_resolver(_EVIDENCE_REF_PROVIDER)
