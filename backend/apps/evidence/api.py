from __future__ import annotations

from datetime import date
from typing import Annotated, BinaryIO, cast
from uuid import UUID

from django.http import FileResponse, HttpRequest
from ninja import File, Form, Router, Status, UploadedFile

from apps.core.context import get_actor, get_client_ip
from apps.core.domain.errors import ValidationFailed
from apps.core.domain.evidence import (
    EVIDENCE_INTEGRITY_DISCLAIMER,
    RECORDING_CONSENT_NOTICE,
    is_audio_mime,
    is_inline_preview_mime,
    short_sha256,
)
from apps.evidence.models import EvidenceItem, EvidenceLink
from apps.evidence.schemas import (
    EvidenceDerivedSummaryOut,
    EvidenceHistoryItemOut,
    EvidenceHistoryOut,
    EvidenceItemOut,
    EvidenceLinkIn,
    EvidenceLinkOut,
    EvidenceListOut,
    EvidenceRemoveIn,
    EvidenceVerifyOut,
)
from apps.evidence.services import (
    get_evidence_detail,
    link_evidence,
    list_evidence,
    list_evidence_history,
    mark_evidence_removed,
    open_evidence_content,
    restore_evidence,
    unlink_evidence,
    upload_evidence,
    verify_evidence,
)

router = Router(tags=["evidence"])


def _target_path(target_type: str, target_id: UUID) -> str:
    if target_type == "customer":
        return f"/customers/{target_id}"
    if target_type == "invoice":
        return f"/invoices/{target_id}"
    if target_type == "payment":
        return "/payments"
    if target_type == "transaction":
        return "/transactions"
    return "/evidence"


def _to_link_out(link: EvidenceLink) -> EvidenceLinkOut:
    return EvidenceLinkOut(
        id=link.id,
        target_type=link.target_type,
        target_id=link.target_id,
        target_label=link.target_label,
        target_path=_target_path(link.target_type, link.target_id),
        recorded_at=link.recorded_at,
    )


def _to_item_out(item: EvidenceItem, *, reused_blob: bool = False) -> EvidenceItemOut:
    derived_versions = [
        EvidenceDerivedSummaryOut(
            id=d.id,
            title=d.title,
            sha256=d.sha256,
            short_sha256=short_sha256(d.sha256),
            derivation_note=d.derivation_note,
            recorded_at=d.recorded_at,
            removed_at=d.removed_at,
        )
        for d in item.derived_versions.all()
    ]
    audio = is_audio_mime(item.detected_mime)
    return EvidenceItemOut(
        id=item.id,
        title=item.title,
        evidence_type=item.evidence_type,
        original_filename=item.original_filename,
        detected_mime=item.detected_mime,
        byte_size=item.byte_size,
        sha256=item.sha256,
        short_sha256=short_sha256(item.sha256),
        document_date=item.document_date,
        recorded_at=item.recorded_at,
        updated_at=item.updated_at,
        notes=item.notes,
        can_preview_inline=is_inline_preview_mime(item.detected_mime),
        is_audio=audio,
        consent_notice=RECORDING_CONSENT_NOTICE if audio else "",
        derived_from_id=item.derived_from_id,
        derived_from_title=item.derived_from.title if item.derived_from is not None else "",
        derivation_note=item.derivation_note,
        derived_versions=derived_versions,
        last_verified_at=item.last_verified_at,
        last_verified_ok=item.last_verified_ok,
        removed_at=item.removed_at,
        removed_by_email=item.removed_by_email,
        removal_reason=item.removal_reason,
        reused_blob=reused_blob,
        integrity_notice=EVIDENCE_INTEGRITY_DISCLAIMER,
        links=[_to_link_out(link) for link in item.links.all()],
    )


@router.get("", response=EvidenceListOut, summary="List evidence items for own business")
def list_evidence_view(
    request: HttpRequest,
    q: str = "",
    evidence_type: str = "",
    target_type: str = "",
    target_id: UUID | None = None,
    include_removed: bool = False,
) -> EvidenceListOut:
    actor = get_actor(request)
    items = list_evidence(
        actor,
        query=q,
        evidence_type=evidence_type,
        target_type=target_type,
        target_id=target_id,
        include_removed=include_removed,
    )
    out = [_to_item_out(item) for item in items]
    return EvidenceListOut(items=out, total=len(out))


@router.post("", response={201: EvidenceItemOut}, summary="Upload and fingerprint an evidence file")
def upload_evidence_view(
    request: HttpRequest,
    file: Annotated[UploadedFile, File(...)],
    title: Annotated[str, Form("")] = "",
    evidence_type: Annotated[str, Form("other")] = "other",
    document_date: Annotated[date | None, Form(None)] = None,
    notes: Annotated[str, Form("")] = "",
    target_type: Annotated[str, Form("")] = "",
    target_id: Annotated[UUID | None, Form(None)] = None,
    derived_from_id: Annotated[UUID | None, Form(None)] = None,
    derivation_note: Annotated[str, Form("")] = "",
) -> Status[EvidenceItemOut]:
    actor = get_actor(request)
    targets: list[tuple[str, UUID]] = []
    clean_target_type = target_type.strip()
    if clean_target_type or target_id is not None:
        if not clean_target_type or target_id is None:
            raise ValidationFailed(
                "Provide both target_type and target_id when attaching on upload",
                details={"fields": {"target_type": "Select both target type and record"}},
            )
        targets.append((clean_target_type, target_id))

    if file.file is None:
        raise ValidationFailed(
            "Select a file to upload", details={"fields": {"file": "File is missing"}}
        )

    result = upload_evidence(
        actor,
        stream=cast(BinaryIO, file.file),
        filename=file.name or "evidence-file",
        title=title,
        evidence_type=evidence_type,
        document_date=document_date,
        notes=notes,
        targets=targets,
        derived_from_id=derived_from_id,
        derivation_note=derivation_note,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return Status(201, _to_item_out(result.item, reused_blob=result.reused_blob))


@router.get("/{evidence_id}", response=EvidenceItemOut, summary="Get single evidence item details")
def get_evidence_view(request: HttpRequest, evidence_id: UUID) -> EvidenceItemOut:
    actor = get_actor(request)
    return _to_item_out(get_evidence_detail(actor, evidence_id))


@router.get(
    "/{evidence_id}/history",
    response=EvidenceHistoryOut,
    summary="List chain-of-custody audit trail for an evidence item",
)
def evidence_history_view(request: HttpRequest, evidence_id: UUID) -> EvidenceHistoryOut:
    actor = get_actor(request)
    events = list_evidence_history(actor, evidence_id)
    out = [
        EvidenceHistoryItemOut(
            id=ev.id,
            action=ev.action,
            summary=ev.summary,
            actor_email=ev.actor_email,
            changes=ev.changes,
            recorded_at=ev.recorded_at,
        )
        for ev in events
    ]
    return EvidenceHistoryOut(items=out, total=len(out))


@router.post(
    "/{evidence_id}/verify",
    response=EvidenceVerifyOut,
    summary="Recompute SHA-256 on disk and verify file integrity",
)
def verify_evidence_view(request: HttpRequest, evidence_id: UUID) -> EvidenceVerifyOut:
    actor = get_actor(request)
    res = verify_evidence(
        actor,
        evidence_id,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return EvidenceVerifyOut(
        item=_to_item_out(res.item),
        verified=res.verified,
        expected_sha256=res.expected_sha256,
        computed_sha256=res.computed_sha256,
        verified_at=res.verified_at,
        integrity_notice=EVIDENCE_INTEGRITY_DISCLAIMER,
    )


@router.get("/{evidence_id}/content", summary="Serve verified private evidence file to owner")
def evidence_content_view(
    request: HttpRequest, evidence_id: UUID, disposition: str = "attachment"
) -> FileResponse:
    actor = get_actor(request)
    requested_disp = "inline" if disposition == "inline" else "attachment"
    item, handle = open_evidence_content(
        actor,
        evidence_id,
        disposition=requested_disp,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    allow_inline = requested_disp == "inline" and is_inline_preview_mime(item.detected_mime)
    response = FileResponse(
        handle,
        as_attachment=not allow_inline,
        filename=item.original_filename,
        content_type=item.detected_mime,
    )
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "no-store"
    if allow_inline:
        response["X-Frame-Options"] = "SAMEORIGIN"
        response["Content-Security-Policy"] = (
            "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; "
            "object-src 'self'; frame-ancestors 'self'"
        )
    else:
        response["Content-Security-Policy"] = "sandbox"
    return response


@router.post("/{evidence_id}/links", response=EvidenceItemOut, summary="Link evidence to a record")
def link_evidence_view(
    request: HttpRequest, evidence_id: UUID, payload: EvidenceLinkIn
) -> EvidenceItemOut:
    actor = get_actor(request)
    item, _, _ = link_evidence(
        actor,
        evidence_id,
        target_type=payload.target_type,
        target_id=payload.target_id,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_item_out(item)


@router.delete(
    "/{evidence_id}/links/{link_id}",
    response=EvidenceItemOut,
    summary="Remove a link while preserving the evidence file and audit trail",
)
def unlink_evidence_view(
    request: HttpRequest, evidence_id: UUID, link_id: UUID
) -> EvidenceItemOut:
    actor = get_actor(request)
    item = unlink_evidence(
        actor,
        evidence_id,
        link_id,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_item_out(item)


@router.post(
    "/{evidence_id}/remove",
    response=EvidenceItemOut,
    summary="Mark an evidence item removed without erasing its stored bytes or history",
)
def remove_evidence_view(
    request: HttpRequest, evidence_id: UUID, payload: EvidenceRemoveIn
) -> EvidenceItemOut:
    actor = get_actor(request)
    item = mark_evidence_removed(
        actor,
        evidence_id,
        reason=payload.reason,
        confirm_removed=payload.confirm_removed,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_item_out(item)


@router.post(
    "/{evidence_id}/restore",
    response=EvidenceItemOut,
    summary="Restore a previously marked-removed evidence item",
)
def restore_evidence_view(request: HttpRequest, evidence_id: UUID) -> EvidenceItemOut:
    actor = get_actor(request)
    item = restore_evidence(
        actor,
        evidence_id,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_item_out(item)
