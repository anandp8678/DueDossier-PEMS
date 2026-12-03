"""Layer-safe target resolution for evidence links (customer, transaction, invoice, payment)."""

from __future__ import annotations

from uuid import UUID

from apps.businesses.workspace import EvidenceTargetInfo, resolve_registered_evidence_target
from apps.core.domain.evidence import validate_target_type
from apps.parties.models import Customer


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
    return resolve_registered_evidence_target(business_id, normalized, target_id)
