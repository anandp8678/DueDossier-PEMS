from __future__ import annotations

import io
import zipfile

import pytest

from apps.core.domain.errors import ValidationFailed
from apps.core.domain.evidence import (
    EVIDENCE_MAX_BYTES,
    cas_relative_path,
    inspect_evidence_stream,
    is_audio_mime,
    is_inline_preview_mime,
    short_sha256,
)


def _make_ooxml(marker: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("[Content_Types].xml", "<Types/>")
        zf.writestr(marker, "<xml/>")
    return buf.getvalue()


def test_accepts_pdf_images_office_and_text_exports():
    pdf = inspect_evidence_stream(io.BytesIO(b"%PDF-1.7\n1 0 obj\n%%EOF"), filename="inv.pdf")
    assert pdf.detected_mime == "application/pdf"
    assert is_inline_preview_mime(pdf.detected_mime) is True
    assert pdf.cas_relpath == cas_relative_path(pdf.sha256)
    assert short_sha256(pdf.sha256).endswith(pdf.sha256[-8:])

    png = inspect_evidence_stream(
        io.BytesIO(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"), filename="wa.png"
    )
    assert png.detected_mime == "image/png"

    jpg = inspect_evidence_stream(io.BytesIO(b"\xff\xd8\xff\xe0\x00\x10JFIF"), filename="photo.jpg")
    assert jpg.detected_mime == "image/jpeg"

    webp = inspect_evidence_stream(
        io.BytesIO(b"RIFF\x24\x00\x00\x00WEBPVP8 "), filename="shot.webp"
    )
    assert webp.detected_mime == "image/webp"

    docx = inspect_evidence_stream(
        io.BytesIO(_make_ooxml("word/document.xml")), filename="po.docx"
    )
    assert (
        docx.detected_mime
        == "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    assert is_inline_preview_mime(docx.detected_mime) is False

    xlsx = inspect_evidence_stream(
        io.BytesIO(_make_ooxml("xl/workbook.xml")), filename="ledger.xlsx"
    )
    assert (
        xlsx.detected_mime
        == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )

    csv = inspect_evidence_stream(
        io.BytesIO(b"date,amount\n2026-12-01,1500.00\n"), filename="bank.csv"
    )
    assert csv.detected_mime == "text/csv"

    eml = inspect_evidence_stream(
        io.BytesIO(b"From: buyer@example.in\r\nSubject: Payment next week\r\n\r\nConfirmed."),
        filename="reply.eml",
    )
    assert eml.detected_mime == "message/rfc822"


@pytest.mark.parametrize(
    ("filename", "payload"),
    [
        ("fake.pdf", b"MZ\x90\x00\x03\x00\x00\x00renamed-exe"),
        ("fake.png", b"\x7fELF\x02\x01\x01\x00"),
        ("script.txt", b"#!/bin/sh\nrm -rf /\n"),
        ("vector.svg", b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
        ("page.html", b"<!doctype html><html><body>hi</body></html>"),
        ("archive.zip", b"PK\x03\x04not-a-valid-zip"),
        ("empty.pdf", b""),
    ],
)
def test_refuses_disguised_executable_script_svg_zip_and_empty(filename: str, payload: bytes):
    with pytest.raises(ValidationFailed):
        inspect_evidence_stream(io.BytesIO(payload), filename=filename)


def test_refuses_generic_zip_disguised_as_docx():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("random.txt", "hello")
    with pytest.raises(ValidationFailed):
        inspect_evidence_stream(io.BytesIO(buf.getvalue()), filename="evil.docx")


def test_refuses_oversized_file():
    payload = b"%PDF-1.4\n" + (b"0" * 100)
    with pytest.raises(ValidationFailed, match="too large"):
        inspect_evidence_stream(io.BytesIO(payload), filename="big.pdf", max_bytes=50)
    assert EVIDENCE_MAX_BYTES == 25 * 1024 * 1024


def test_deterministic_hash():
    data = b"%PDF-1.5\nconsistent-bytes"
    first = inspect_evidence_stream(io.BytesIO(data), filename="a.pdf")
    second = inspect_evidence_stream(io.BytesIO(data), filename="b.pdf")
    assert first.sha256 == second.sha256
    assert first.cas_relpath == second.cas_relpath


def test_accepts_audio_recordings_download_only_and_rejects_script_shebang():
    mp3 = inspect_evidence_stream(io.BytesIO(b"ID3\x03\x00\x00\x00call"), filename="call.mp3")
    assert mp3.detected_mime == "audio/mpeg"
    assert is_audio_mime(mp3.detected_mime) is True
    assert is_inline_preview_mime(mp3.detected_mime) is False

    amr = inspect_evidence_stream(io.BytesIO(b"#!AMR\nframe-data"), filename="voice.amr")
    assert amr.detected_mime == "audio/amr"
    assert is_audio_mime(amr.detected_mime) is True

    wav = inspect_evidence_stream(io.BytesIO(b"RIFF\x24\x00\x00\x00WAVEfmt "), filename="call.wav")
    assert wav.detected_mime == "audio/wav"

    with pytest.raises(ValidationFailed):
        inspect_evidence_stream(io.BytesIO(b"#!/bin/bash\nwhoami"), filename="call.amr")
