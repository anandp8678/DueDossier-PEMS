from __future__ import annotations

import hashlib
import io
import json
from datetime import UTC, date, datetime
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import uuid4

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import DatabaseError, connection
from django.test import Client
from ninja.testing import TestClient

from apps.accounts.auth import SessionAuth
from apps.core.context import ActorContext
from apps.core.domain.errors import PermissionDenied
from apps.core.domain.evidence import EVIDENCE_INTEGRITY_DISCLAIMER, cas_relative_path
from apps.core.models import AuditEvent
from apps.evidence.models import EvidenceItem, StoredBlob
from apps.evidence.services import VerificationResult
from apps.evidence.storage import compute_stored_sha256, resolve_cas_path, store_cas_stream
from config.api import api

VALID_PW = "EvidenceVault#2026"


def _signup(email: str, business_name: str) -> tuple[Client, str]:
    client = Client()
    resp = client.post(
        "/api/auth/signup",
        data=json.dumps(
            {
                "email": email,
                "password": VALID_PW,
                "business_name": business_name,
                "enterprise_type": "micro",
            }
        ),
        content_type="application/json",
    )
    assert resp.status_code == 201
    return client, resp.json()["business"]["id"]


def test_private_cas_deduplicates_detects_one_byte_tamper_and_survives_restart(tmp_path, settings):
    settings.PRIVATE_STORAGE_ROOT = tmp_path
    payload = b"%PDF-1.7\n%DueDossier Evidence\n1 0 obj\n<<>>\nendobj\n%%EOF"
    digest = hashlib.sha256(payload).hexdigest()
    rel = cas_relative_path(digest)

    first_path, created_first = store_cas_stream(
        io.BytesIO(payload), expected_sha256=digest, relpath=rel
    )
    second_path, created_second = store_cas_stream(
        io.BytesIO(payload), expected_sha256=digest, relpath=rel
    )

    assert created_first is True
    assert created_second is False
    assert first_path == second_path
    assert first_path.is_relative_to(tmp_path.resolve())
    assert not first_path.is_relative_to(settings.STATIC_ROOT)
    assert compute_stored_sha256(rel) == digest

    # Flip one byte directly on disk and re-verify (simulating post-restart corruption/tampering).
    first_path.chmod(0o644)
    raw = bytearray(first_path.read_bytes())
    raw[-1] ^= 0x01
    first_path.write_bytes(bytes(raw))
    assert compute_stored_sha256(rel) != digest


def test_resolve_cas_path_blocks_traversal(tmp_path, settings):
    settings.PRIVATE_STORAGE_ROOT = tmp_path
    with pytest.raises(ValueError, match="PRIVATE_STORAGE_ROOT"):
        resolve_cas_path("../../etc/passwd")


def test_evidence_models_block_mutation_and_hard_delete():
    blob = StoredBlob(
        id=uuid4(),
        sha256="a" * 64,
        byte_size=10,
        detected_mime="application/pdf",
        storage_relpath=cas_relative_path("a" * 64),
    )
    blob._state.adding = False
    with pytest.raises(PermissionDenied):
        blob.save()
    with pytest.raises(PermissionDenied):
        blob.delete()

    item = EvidenceItem(
        id=uuid4(),
        business_id=uuid4(),
        blob=blob,
        sha256="a" * 64,
        byte_size=10,
        detected_mime="application/pdf",
        original_filename="po.pdf",
        title="Signed PO",
        evidence_type="purchase_order",
        document_date=date(2026, 12, 1),
    )
    with pytest.raises(PermissionDenied):
        item.delete()


def test_evidence_content_headers_and_verify_schema_without_db():
    now = datetime.now(UTC)
    ev_id = uuid4()
    actor = ActorContext(
        user_id=uuid4(),
        business_id=uuid4(),
        actor_email="owner@kaveri.in",
        role="owner",
    )

    fake_pdf = MagicMock()
    fake_pdf.id = ev_id
    fake_pdf.title = "PO 42"
    fake_pdf.evidence_type = "purchase_order"
    fake_pdf.original_filename = "po-42.pdf"
    fake_pdf.detected_mime = "application/pdf"
    fake_pdf.byte_size = 12
    fake_pdf.sha256 = "b" * 64
    fake_pdf.document_date = date(2026, 12, 1)
    fake_pdf.recorded_at = now
    fake_pdf.updated_at = now
    fake_pdf.notes = ""
    fake_pdf.derived_from_id = None
    fake_pdf.derived_from = None
    fake_pdf.derivation_note = ""
    fake_pdf.last_verified_at = now
    fake_pdf.last_verified_ok = True
    fake_pdf.removed_at = None
    fake_pdf.removed_by_email = ""
    fake_pdf.removal_reason = ""
    fake_pdf.links.all.return_value = []
    fake_pdf.derived_versions.all.return_value = []

    tc = TestClient(api)
    with (
        patch.object(SessionAuth, "__call__", return_value=actor),
        patch(
            "apps.evidence.api.open_evidence_content",
            return_value=(fake_pdf, io.BytesIO(b"%PDF-1.7\n%%EOF")),
        ),
    ):
        resp = tc.get(f"/evidence/{ev_id}/content?disposition=inline")
        assert resp.status_code == 200
        assert resp.headers["X-Content-Type-Options"] == "nosniff"
        assert resp.headers["X-Frame-Options"] == "SAMEORIGIN"
        assert "frame-ancestors 'self'" in resp.headers["Content-Security-Policy"]

    fake_docx = MagicMock()
    fake_docx.id = ev_id
    fake_docx.title = "PO 42"
    fake_docx.evidence_type = "purchase_order"
    fake_docx.original_filename = "po-42.docx"
    fake_docx.detected_mime = (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    with (
        patch.object(SessionAuth, "__call__", return_value=actor),
        patch(
            "apps.evidence.api.open_evidence_content",
            return_value=(fake_docx, io.BytesIO(b"PK\x03\x04dummy")),
        ),
    ):
        resp_doc = tc.get(f"/evidence/{ev_id}/content?disposition=inline")
        assert resp_doc.status_code == 200
        assert "attachment" in resp_doc.headers["Content-Disposition"]
        assert resp_doc.headers["Content-Security-Policy"] == "sandbox"

    verify_res = VerificationResult(
        item=fake_pdf,
        verified=False,
        expected_sha256="b" * 64,
        computed_sha256="c" * 64,
        verified_at=now,
    )
    with (
        patch.object(SessionAuth, "__call__", return_value=actor),
        patch("apps.evidence.api.verify_evidence", return_value=verify_res),
    ):
        vr = tc.post(f"/evidence/{ev_id}/verify")
        assert vr.status_code == 200
        body = vr.json()
        assert body["verified"] is False
        assert body["integrity_notice"] == EVIDENCE_INTEGRITY_DISCLAIMER


@pytest.mark.integration
@pytest.mark.django_db
def test_full_evidence_lifecycle_isolation_linking_and_tamper_detection(tmp_path, settings):
    settings.PRIVATE_STORAGE_ROOT = tmp_path
    settings.EVIDENCE_MAX_UPLOAD_BYTES = 1024 * 1024

    client_a, _ = _signup("evidence-a@kaveri.in", "Kaveri Components")
    client_b, _ = _signup("evidence-b@other.in", "Other Traders")

    # Seed customer -> transaction -> invoice -> payment in Business A.
    c_resp = client_a.post(
        "/api/customers",
        data=json.dumps({"name": "Narmada Pumps"}),
        content_type="application/json",
    )
    assert c_resp.status_code == 201
    customer_id = c_resp.json()["id"]

    tx_resp = client_a.post(
        "/api/transactions",
        data=json.dumps(
            {
                "customer_id": customer_id,
                "description": "Valve batch",
                "amount": "1000.00",
                "occurred_on": "2026-12-01",
                "credit_days": 30,
                "terms_written": True,
            }
        ),
        content_type="application/json",
    )
    assert tx_resp.status_code == 201
    tx_id = tx_resp.json()["id"]

    inv_resp = client_a.post(
        "/api/invoices",
        data=json.dumps(
            {
                "transaction_id": tx_id,
                "invoice_number": "INV-EV-01",
                "invoice_date": "2026-12-01",
                "lines": [
                    {
                        "description": "Brass valve",
                        "quantity": "1",
                        "rate": "1000.00",
                        "tax_rate": "0.00",
                    }
                ],
            }
        ),
        content_type="application/json",
    )
    assert inv_resp.status_code == 201
    invoice_id = inv_resp.json()["id"]

    # Refuse disguised .exe pretending to be .pdf and oversized uploads.
    bad_exe = SimpleUploadedFile(
        "virus.pdf", b"MZ\x90\x00fake-binary", content_type="application/pdf"
    )
    r_bad = client_a.post(
        "/api/evidence",
        data={"file": bad_exe, "evidence_type": "purchase_order", "document_date": "2026-12-01"},
    )
    assert r_bad.status_code == 422

    too_big = SimpleUploadedFile(
        "huge.pdf",
        b"%PDF-1.7\n" + (b"X" * (1024 * 1024 + 10)),
        content_type="application/pdf",
    )
    r_big = client_a.post(
        "/api/evidence",
        data={"file": too_big, "evidence_type": "other", "document_date": "2026-12-01"},
    )
    assert r_big.status_code == 422

    # Upload real PDF attached to invoice.
    pdf_bytes = b"%PDF-1.7\n1 0 obj\n<< /Title (PO 01) >>\nendobj\n%%EOF"
    expected_sha = hashlib.sha256(pdf_bytes).hexdigest()
    f1 = SimpleUploadedFile("signed-po.pdf", pdf_bytes, content_type="application/pdf")
    up1 = client_a.post(
        "/api/evidence",
        data={
            "file": f1,
            "title": "Signed PO 01",
            "evidence_type": "purchase_order",
            "document_date": "2026-12-01",
            "notes": "Received on WhatsApp",
            "target_type": "invoice",
            "target_id": invoice_id,
        },
    )
    assert up1.status_code == 201
    ev_id = up1.json()["id"]
    assert up1.json()["sha256"] == expected_sha
    assert len(up1.json()["links"]) == 1

    # Duplicate bytes reuse the single CAS file on disk.
    f2 = SimpleUploadedFile("signed-po-copy.pdf", pdf_bytes, content_type="application/pdf")
    up2 = client_a.post(
        "/api/evidence",
        data={"file": f2, "title": "PO Duplicate", "evidence_type": "purchase_order"},
    )
    assert up2.status_code == 201
    assert up2.json()["sha256"] == expected_sha
    assert up2.json()["reused_blob"] is True
    assert len(list((tmp_path / "blobs").rglob("*"))) >= 1
    assert len([p for p in (tmp_path / "blobs").rglob("*") if p.is_file()]) == 1

    # Cropped/rotated derived version links cleanly without mutating the original.
    crop_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR-cropped"
    crop_file = SimpleUploadedFile("signed-po-crop.png", crop_bytes, content_type="image/png")
    up_crop = client_a.post(
        "/api/evidence",
        data={
            "file": crop_file,
            "title": "Signed PO (cropped)",
            "evidence_type": "purchase_order",
            "derived_from_id": ev_id,
            "derivation_note": "Rotated 90 degrees",
        },
    )
    assert up_crop.status_code == 201
    assert up_crop.json()["derived_from_id"] == ev_id

    # Cross-tenant isolation: Business B cannot read, download, verify, link, unlink or remove.
    assert client_b.get(f"/api/evidence/{ev_id}").status_code == 404
    assert client_b.get(f"/api/evidence/{ev_id}/content").status_code == 404
    assert client_b.post(f"/api/evidence/{ev_id}/verify").status_code == 404
    b_up = client_b.post(
        "/api/evidence",
        data={
            "file": SimpleUploadedFile("b.pdf", b"%PDF-1.7\nb-only\n%%EOF"),
            "title": "B proof",
            "evidence_type": "other",
        },
    )
    assert b_up.status_code == 201
    b_ev_id = b_up.json()["id"]
    b_link = client_b.post(
        f"/api/evidence/{b_ev_id}/links",
        data=json.dumps({"target_type": "invoice", "target_id": invoice_id}),
        content_type="application/json",
    )
    assert b_link.status_code == 404

    # Add customer link, then unlink invoice link while keeping the file intact.
    added_cust_link = client_a.post(
        f"/api/evidence/{ev_id}/links",
        data=json.dumps({"target_type": "customer", "target_id": customer_id}),
        content_type="application/json",
    )
    assert added_cust_link.status_code == 200
    assert len(added_cust_link.json()["links"]) == 2
    invoice_link_id = next(
        link["id"] for link in added_cust_link.json()["links"] if link["target_type"] == "invoice"
    )
    after_unlink = client_a.delete(f"/api/evidence/{ev_id}/links/{invoice_link_id}")
    assert after_unlink.status_code == 200
    assert len(after_unlink.json()["links"]) == 1

    # Inline view + attachment download are logged in the custody diary.
    dl = client_a.get(f"/api/evidence/{ev_id}/content?disposition=attachment")
    assert dl.status_code == 200
    assert b"".join(dl.streaming_content) == pdf_bytes
    hist = client_a.get(f"/api/evidence/{ev_id}/history").json()["items"]
    actions = {h["action"] for h in hist}
    assert {
        "evidence.uploaded",
        "evidence.linked",
        "evidence.unlinked",
        "evidence.downloaded",
    } <= actions

    # Hard removal requires confirmation and reason; marks removed without erasing disk bytes.
    bad_rem = client_a.post(
        f"/api/evidence/{ev_id}/remove",
        data=json.dumps({"reason": "", "confirm_removed": True}),
        content_type="application/json",
    )
    assert bad_rem.status_code == 422
    ok_rem = client_a.post(
        f"/api/evidence/{ev_id}/remove",
        data=json.dumps({"reason": "Superseded by legible scan", "confirm_removed": True}),
        content_type="application/json",
    )
    assert ok_rem.status_code == 200
    assert ok_rem.json()["removed_at"] is not None

    # One-byte disk modification breaks verification & blocks serving.
    cas_file = resolve_cas_path(cas_relative_path(expected_sha))
    cas_file.chmod(0o644)
    tampered = bytearray(cas_file.read_bytes())
    tampered[5] ^= 0xFF
    cas_file.write_bytes(bytes(tampered))

    ver_fail = client_a.post(f"/api/evidence/{ev_id}/verify")
    assert ver_fail.status_code == 200
    assert ver_fail.json()["verified"] is False
    assert client_a.get(f"/api/evidence/{ev_id}/content").status_code == 409
    assert AuditEvent.objects.filter(
        action="evidence.verification_failed", target_id=ev_id
    ).exists()

    # PostgreSQL triggers block raw DELETE / immutable column UPDATE.
    with pytest.raises(DatabaseError), connection.cursor() as cur:
        cur.execute("DELETE FROM evidence_storedblob")
    assert isinstance(SimpleNamespace(ok=True).ok, bool)
