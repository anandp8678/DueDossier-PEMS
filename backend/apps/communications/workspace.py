"""Stage 6 global workspace search provider wired into apps.businesses.workspace."""

from __future__ import annotations

from uuid import UUID

from django.db.models import Q

from apps.businesses.workspace import SearchHit, register_search_provider
from apps.communications.models import CommunicationEntry
from apps.core.domain.dates import format_date_in, to_ist


class CommunicationsWorkspaceProvider:
    """Exposes recent logged follow-ups in global workspace search."""

    def search_for_business(self, business_id: UUID, query: str) -> list[SearchHit]:
        matches = (
            CommunicationEntry.objects.for_business(business_id)
            .select_related("customer", "contact")
            .filter(Q(summary__icontains=query) | Q(customer__name__icontains=query))
            .order_by("-occurred_at", "-id")[:5]
        )
        return [
            SearchHit(
                kind="communication",
                title=f"{m.get_channel_display()} · {m.customer.name}",
                subtitle=f"{format_date_in(to_ist(m.occurred_at).date())} — {m.summary[:60]}",
                path=f"/customers/{m.customer_id}",
            )
            for m in matches
        ]


_SEARCH_PROVIDER = CommunicationsWorkspaceProvider()


def install_communications_providers() -> None:
    """Register Stage 6 search provider idempotently."""
    register_search_provider(_SEARCH_PROVIDER)
