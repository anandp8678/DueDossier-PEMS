"""Evidence vault services: inspection, CAS storage, linking, custody diary, verification."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from typing import BinaryIO
from uuid import UUID

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Q

from apps.businesses.workspace import EvidenceTargetInfo
from apps.core.audit import record_audit_event
from apps.core.context import ActorContext
from apps.core.domain.dates import ist_today, utc_now
from apps.core.domain.errors import Conflict, NotFound, ValidationFailed
from apps.core.domain.evidence import (
    EVIDENCE_MAX_BYTES,
    inspect_evidence_stream,
    normalize_evidence_title,
    short_sha256,
    validate_evidence_type,
    validate_target_type,
)
from apps.core.models import AuditEvent
from apps.evidence.models import EvidenceItem, EvidenceLink, StoredBlob
from apps.evidence.storage import compute_stored_sha256, open_cas_file, store_cas_stream
from apps.evidence.targets import resolve_target


@dataclass(frozen=True, slots=True)
class UploadEvidenceResult:
    item: EvidenceItem
    reused_blob: bool


@dataclass(frozen=True, slots=True)
class VerificationResult:
    item: EvidenceItem
    verified: bool
    expected_sha256: str
    computed_sha256: str | None
    verified_at: datetime


def _lock_evidence(business_id: UUID, evidence_id: UUID) -> EvidenceItem:
    try:
        return (
            EvidenceItem.objects.select_for_update()
            .select_related("blob", "derived_from")
            .get(business_id=business_id, id=evidence_id)
        )
    except EvidenceItem.DoesNotExist as exc:
        raise NotFound("Evidence item not found") from exc


def _resolve_targets_for_business(
    business_id: UUID, targets: list[tuple[str, UUID]]
) -> list[EvidenceTargetInfo]:
    resolved: list[EvidenceTargetInfo] = []
    seen: set[tuple[str, UUID]] = set()
    for raw_type, raw_id in targets:
        clean_type = validate_target_type(raw_type)
        key = (clean_type, raw_id)
        if key in seen:
            continue
        seen.add(key)
        info = resolve_target(business_id, clean_type, raw_id)
        if info is None:
            raise NotFound("Record to link was not found in your business")
        resolved.append(info)
    return resolved


def _get_or_create_stored_blob(
    *, sha256: str, byte_size: int, detected_mime: str, storage_relpath: str
) -> tuple[StoredBlob, bool]:
    existing = StoredBlob.objects.filter(sha256=sha256).first()
    if existing is not None:
        return existing, False
    try:
        with transaction.atomic():
            created = StoredBlob.objects.create(
                sha256=sha256,
                byte_size=byte_size,
                detected_mime=detected_mime,
                storage_relpath=storage_relpath,
            )
            return created, True
    except IntegrityError:
        fetched = StoredBlob.objects.filter(sha256=sha256).first()
        if fetched is None:
            raise
        return fetched, False


def upload_evidence(
    actor: ActorContext,
    *,
    stream: BinaryIO,
    filename: str,
    title: str = "",
    evidence_type: str = "other",
    document_date: date | None = None,
    notes: str = "",
    targets: list[tuple[str, UUID]] | None = None,
    derived_from_id: UUID | None = None,
    derivation_note: str = "",
    request_id: str = "",
    ip_address: str | None = None,
) -> UploadEvidenceResult:
    """Inspect bytes, write once to private CAS, save EvidenceItem/links, and log custody."""
    clean_type = validate_evidence_type(evidence_type)
    doc_date = document_date or ist_today()
    clean_notes = notes.strip()[:2000]
    clean_deriv_note = " ".join(derivation_note.split())[:200]
    max_bytes = int(getattr(settings, "EVIDENCE_MAX_UPLOAD_BYTES", EVIDENCE_MAX_BYTES))

    inspected = inspect_evidence_stream(stream, filename=filename, max_bytes=max_bytes)
    clean_title = normalize_evidence_title(title, inspected.clean_filename)

    resolved_targets = _resolve_targets_for_business(actor.business_id, targets or [])

    parent: EvidenceItem | None = None
    if derived_from_id is not None:
        parent = (
            EvidenceItem.objects.for_business(actor.business_id)
            .filter(id=derived_from_id, removed_at__isnull=True)
            .first()
        )
        if parent is None:
            raise NotFound("Original evidence item not found")

    _, created_disk = store_cas_stream(
        stream,
        expected_sha256=inspected.sha256,
        relpath=inspected.cas_relpath,
    )

    now = utc_now()
    with transaction.atomic():
        blob, created_db = _get_or_create_stored_blob(
            sha256=inspected.sha256,
            byte_size=inspected.byte_size,
            detected_mime=inspected.detected_mime,
            storage_relpath=inspected.cas_relpath,
        )
        reused_in_business = EvidenceItem.objects.for_business(actor.business_id).filter(
            sha256=inspected.sha256
        ).exists() or (not created_disk and not created_db)

        item = EvidenceItem.objects.create(
            business_id=actor.business_id,
            blob=blob,
            sha256=inspected.sha256,
            byte_size=inspected.byte_size,
            detected_mime=inspected.detected_mime,
            original_filename=inspected.clean_filename,
            title=clean_title,
            evidence_type=clean_type,
            document_date=doc_date,
            notes=clean_notes,
            derived_from=parent,
            derivation_note=clean_deriv_note if parent is not None else "",
            last_verified_at=now,
            last_verified_ok=True,
        )

        action = "evidence.derived_uploaded" if parent is not None else "evidence.uploaded"
        summary = (
            f"Uploaded derived copy '{clean_title}' from '{parent.title}'"
            if parent is not None
            else f"Uploaded evidence '{clean_title}' ({short_sha256(inspected.sha256)})"
        )
        changes: dict[str, object] = {
            "sha256": inspected.sha256,
            "byte_size": inspected.byte_size,
            "mime": inspected.detected_mime,
            "document_date": doc_date.isoformat(),
            "reused_blob": reused_in_business,
        }
        if parent is not None:
            changes["derived_from_id"] = str(parent.id)
            if clean_deriv_note:
                changes["derivation_note"] = clean_deriv_note

        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action=action,
            target_type="evidence",
            target_id=item.id,
            summary=summary,
            changes=changes,
            request_id=request_id,
            ip_address=ip_address,
        )

        for target in resolved_targets:
            EvidenceLink.objects.create(
                business_id=actor.business_id,
                evidence=item,
                target_type=target.target_type,
                target_id=target.target_id,
                target_label=target.label[:255],
                created_by_email=actor.actor_email,
            )
            record_audit_event(
                business_id=actor.business_id,
                actor_user_id=actor.user_id,
                actor_email=actor.actor_email,
                action="evidence.linked",
                target_type="evidence",
                target_id=item.id,
                summary=f"Linked '{clean_title}' to {target.target_type} {target.label}",
                changes={
                    "target_type": target.target_type,
                    "target_id": str(target.target_id),
                    "target_label": target.label,
                },
                request_id=request_id,
                ip_address=ip_address,
            )

    loaded = get_evidence_detail(actor, item.id)
    return UploadEvidenceResult(item=loaded, reused_blob=reused_in_business)


def list_evidence(
    actor: ActorContext,
    *,
    query: str = "",
    evidence_type: str = "",
    target_type: str = "",
    target_id: UUID | None = None,
    include_removed: bool = False,
) -> list[EvidenceItem]:
    """List tenant-scoped evidence items matching optional search and link filters."""
    qs = (
        EvidenceItem.objects.for_business(actor.business_id)
        .select_related("blob", "derived_from")
        .prefetch_related("links", "derived_versions")
    )
    if not include_removed:
        qs = qs.filter(removed_at__isnull=True)
    if evidence_type.strip():
        qs = qs.filter(evidence_type=validate_evidence_type(evidence_type))
    if target_type.strip() or target_id is not None:
        if not target_type.strip() or target_id is None:
            raise ValidationFailed("Provide both target_type and target_id when filtering links")
        clean_target_type = validate_target_type(target_type)
        qs = qs.filter(links__target_type=clean_target_type, links__target_id=target_id).distinct()
    q = query.strip()
    if q:
        qs = qs.filter(
            Q(title__icontains=q)
            | Q(original_filename__icontains=q)
            | Q(sha256__icontains=q)
            | Q(notes__icontains=q)
        )
    return list(qs)


def get_evidence_detail(actor: ActorContext, evidence_id: UUID) -> EvidenceItem:
    """Return one tenant-scoped EvidenceItem with links and derived versions."""
    try:
        return (
            EvidenceItem.objects.for_business(actor.business_id)
            .select_related("blob", "derived_from")
            .prefetch_related("links", "derived_versions")
            .get(id=evidence_id)
        )
    except EvidenceItem.DoesNotExist as exc:
        raise NotFound("Evidence item not found") from exc


def verify_evidence(
    actor: ActorContext,
    evidence_id: UUID,
    *,
    request_id: str = "",
    ip_address: str | None = None,
) -> VerificationResult:
    """Recompute stored SHA-256 on disk, compare against record, and write custody audit."""
    now = utc_now()
    with transaction.atomic():
        item = _lock_evidence(actor.business_id, evidence_id)
        computed = compute_stored_sha256(item.blob.storage_relpath)
        ok = computed is not None and computed == item.sha256
        item.last_verified_at = now
        item.last_verified_ok = ok
        item.save(update_fields=["last_verified_at", "last_verified_ok", "updated_at"])

        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="evidence.verified" if ok else "evidence.verification_failed",
            target_type="evidence",
            target_id=item.id,
            summary=(
                f"Verified SHA-256 of '{item.title}'"
                if ok
                else f"Integrity check FAILED for '{item.title}'"
            ),
            changes={
                "expected_sha256": item.sha256,
                "computed_sha256": computed or "missing_on_disk",
                "verified": ok,
            },
            request_id=request_id,
            ip_address=ip_address,
        )
    return VerificationResult(
        item=get_evidence_detail(actor, evidence_id),
        verified=ok,
        expected_sha256=item.sha256,
        computed_sha256=computed,
        verified_at=now,
    )


def open_evidence_content(
    actor: ActorContext,
    evidence_id: UUID,
    *,
    disposition: str = "attachment",
    request_id: str = "",
    ip_address: str | None = None,
) -> tuple[EvidenceItem, BinaryIO]:
    """Verify hash integrity before serving private bytes and log custody access."""
    clean_disp = "inline" if disposition == "inline" else "attachment"
    tampered = False
    with transaction.atomic():
        item = _lock_evidence(actor.business_id, evidence_id)
        computed = compute_stored_sha256(item.blob.storage_relpath)
        if computed is None or computed != item.sha256:
            now = utc_now()
            item.last_verified_at = now
            item.last_verified_ok = False
            item.save(update_fields=["last_verified_at", "last_verified_ok", "updated_at"])
            record_audit_event(
                business_id=actor.business_id,
                actor_user_id=actor.user_id,
                actor_email=actor.actor_email,
                action="evidence.verification_failed",
                target_type="evidence",
                target_id=item.id,
                summary=f"Refused tampered or missing file '{item.title}' on access",
                changes={
                    "expected_sha256": item.sha256,
                    "computed_sha256": computed or "missing_on_disk",
                },
                request_id=request_id,
                ip_address=ip_address,
            )
            tampered = True
        else:
            action = "evidence.viewed" if clean_disp == "inline" else "evidence.downloaded"
            verb = "Previewed" if clean_disp == "inline" else "Downloaded"
            record_audit_event(
                business_id=actor.business_id,
                actor_user_id=actor.user_id,
                actor_email=actor.actor_email,
                action=action,
                target_type="evidence",
                target_id=item.id,
                summary=f"{verb} '{item.title}' ({short_sha256(item.sha256)})",
                changes={"sha256": item.sha256, "disposition": clean_disp},
                request_id=request_id,
                ip_address=ip_address,
            )
    if tampered:
        raise Conflict("Stored file failed SHA-256 verification and cannot be served safely.")
    return item, open_cas_file(item.blob.storage_relpath)


def link_evidence(
    actor: ActorContext,
    evidence_id: UUID,
    *,
    target_type: str,
    target_id: UUID,
    request_id: str = "",
    ip_address: str | None = None,
) -> tuple[EvidenceItem, EvidenceLink, bool]:
    """Attach an EvidenceItem to an invoice, payment, transaction, or customer."""
    clean_type = validate_target_type(target_type)
    target = resolve_target(actor.business_id, clean_type, target_id)
    if target is None:
        raise NotFound("Record to link was not found in your business")

    with transaction.atomic():
        item = _lock_evidence(actor.business_id, evidence_id)
        if item.removed_at is not None:
            raise Conflict("Marked-removed evidence cannot be linked to new records")
        existing = EvidenceLink.objects.filter(
            business_id=actor.business_id,
            evidence=item,
            target_type=target.target_type,
            target_id=target.target_id,
        ).first()
        if existing is not None:
            return get_evidence_detail(actor, evidence_id), existing, False

        link = EvidenceLink.objects.create(
            business_id=actor.business_id,
            evidence=item,
            target_type=target.target_type,
            target_id=target.target_id,
            target_label=target.label[:255],
            created_by_email=actor.actor_email,
        )
        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="evidence.linked",
            target_type="evidence",
            target_id=item.id,
            summary=f"Linked '{item.title}' to {target.target_type} {target.label}",
            changes={
                "target_type": target.target_type,
                "target_id": str(target.target_id),
                "target_label": target.label,
            },
            request_id=request_id,
            ip_address=ip_address,
        )
    return get_evidence_detail(actor, evidence_id), link, True


def unlink_evidence(
    actor: ActorContext,
    evidence_id: UUID,
    link_id: UUID,
    *,
    request_id: str = "",
    ip_address: str | None = None,
) -> EvidenceItem:
    """Remove a link while preserving the EvidenceItem, stored bytes, and audit record."""
    with transaction.atomic():
        item = _lock_evidence(actor.business_id, evidence_id)
        try:
            link = EvidenceLink.objects.select_for_update().get(
                business_id=actor.business_id,
                evidence=item,
                id=link_id,
            )
        except EvidenceLink.DoesNotExist as exc:
            raise NotFound("Evidence link not found") from exc

        t_type, t_id, t_label = link.target_type, link.target_id, link.target_label
        link.delete()
        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="evidence.unlinked",
            target_type="evidence",
            target_id=item.id,
            summary=f"Unlinked '{item.title}' from {t_type} {t_label or t_id}",
            changes={
                "target_type": t_type,
                "target_id": str(t_id),
                "target_label": t_label,
            },
            request_id=request_id,
            ip_address=ip_address,
        )
    return get_evidence_detail(actor, evidence_id)


def mark_evidence_removed(
    actor: ActorContext,
    evidence_id: UUID,
    *,
    reason: str,
    confirm_removed: bool,
    request_id: str = "",
    ip_address: str | None = None,
) -> EvidenceItem:
    """Mark an evidence item removed without erasing the CAS file or audit history."""
    if not confirm_removed:
        raise ValidationFailed(
            "Explicit confirmation is required before marking evidence removed",
            details={"fields": {"confirm_removed": "Confirm removal to proceed"}},
        )
    clean_reason = " ".join(reason.split())[:200]
    if not clean_reason:
        raise ValidationFailed(
            "Say why this evidence item is being removed",
            details={"fields": {"reason": "Reason is required"}},
        )

    with transaction.atomic():
        item = _lock_evidence(actor.business_id, evidence_id)
        if item.removed_at is not None:
            raise Conflict("This evidence item is already marked removed")
        item.removed_at = utc_now()
        item.removed_by_email = actor.actor_email
        item.removal_reason = clean_reason
        item.save(
            update_fields=["removed_at", "removed_by_email", "removal_reason", "updated_at"]
        )
        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="evidence.removed",
            target_type="evidence",
            target_id=item.id,
            summary=f"Marked evidence '{item.title}' removed: {clean_reason}",
            changes={"reason": clean_reason, "sha256": item.sha256},
            request_id=request_id,
            ip_address=ip_address,
        )
    return get_evidence_detail(actor, evidence_id)


def restore_evidence(
    actor: ActorContext,
    evidence_id: UUID,
    *,
    request_id: str = "",
    ip_address: str | None = None,
) -> EvidenceItem:
    """Restore a previously marked-removed evidence item and record it in the diary."""
    with transaction.atomic():
        item = _lock_evidence(actor.business_id, evidence_id)
        if item.removed_at is None:
            raise Conflict("This evidence item is already active")
        prev_reason = item.removal_reason
        item.removed_at = None
        item.removed_by_email = ""
        item.removal_reason = ""
        item.save(
            update_fields=["removed_at", "removed_by_email", "removal_reason", "updated_at"]
        )
        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="evidence.restored",
            target_type="evidence",
            target_id=item.id,
            summary=f"Restored evidence '{item.title}'",
            changes={"previous_removal_reason": prev_reason, "sha256": item.sha256},
            request_id=request_id,
            ip_address=ip_address,
        )
    return get_evidence_detail(actor, evidence_id)


def list_evidence_history(actor: ActorContext, evidence_id: UUID) -> list[AuditEvent]:
    """Return the chain-of-custody audit diary for one tenant-scoped evidence item."""
    item = get_evidence_detail(actor, evidence_id)
    return list(
        AuditEvent.objects.filter(
            business_id=actor.business_id,
            target_type="evidence",
            target_id=item.id,
        ).order_by("-recorded_at", "-id")[:100]
    )
