"""Layer-safe target resolution for evidence links (customer, transaction, invoice, payment)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol
from uuid import UUID

from apps.core.domain.evidence import validate_target_type
from apps.parties.models import Customer


@dataclass(frozen=True, slots=True)
class EvidenceTargetInfo:
    """Display metadata for a linked business record within the same tenant."""

    target_type: str
    target_id: UUID
    label: str
    path: str


class EvidenceTargetResolver(Protocol):
    """Contract implemented by higher/sibling modules (commerce, receivables) at startup."""

    def supports(self, target_type: str) -> bool: ...

    def resolve_target(
        self, business_id: UUID, target_type: str, target_id: UUID
    ) -> EvidenceTargetInfo | None: ...


_target_resolvers: list[EvidenceTargetResolver] = []


def register_target_resolver(resolver: EvidenceTargetResolver) -> None:
    """Register an EvidenceTargetResolver idempotently."""
    if resolver not in _target_resolvers:
        _target_resolvers.append(resolver)


def clear_target_resolvers() -> None:
    """Clear registered target resolvers (intended for isolated unit tests)."""
    _target_resolvers.clear()


def resolve_target(
    business_id: UUID,
    target_type: str,
    target_id: UUID,
) -> EvidenceTargetInfo | None:
    """Resolve and tenant-check a linkable record without violating import-linter layers."""
    normalized = validate_target_type(target_type)
    if normalized == "customer":
        customer = (
            Customer.objects.for_business(business_id)
            .filter(id=target_id)
            .only("id", "name")
            .first()
        )
        if customer is None:
            return None
        return EvidenceTargetInfo(
            target_type="customer",
            target_id=customer.id,
            label=customer.name,
            path=f"/customers/{customer.id}",
        )

    for resolver in _target_resolvers:
        if resolver.supports(normalized):
            return resolver.resolve_target(business_id, normalized, target_id)
    return None
