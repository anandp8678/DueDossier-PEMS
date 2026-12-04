"""Pure-Python evidence validation, content sniffing, and SHA-256 CAS helpers.

No Django or Ninja imports allowed in this module.
"""

from __future__ import annotations

import hashlib
import os
import posixpath
import re
import zipfile
from dataclasses import dataclass
from pathlib import PurePosixPath
from typing import BinaryIO, Final

from apps.core.domain.errors import ValidationFailed

EVIDENCE_MAX_BYTES: Final = 25 * 1024 * 1024  # 25 MiB per file
CHUNK_BYTES: Final = 64 * 1024

EVIDENCE_TYPES: Final[frozenset[str]] = frozenset(
    {
        "purchase_order",
        "delivery_proof",
        "chat_screenshot",
        "email",
        "bank_statement",
        "other",
    }
)

EVIDENCE_LINK_TARGET_TYPES: Final[frozenset[str]] = frozenset(
    {
        "customer",
        "transaction",
        "invoice",
        "payment",
    }
)

EVIDENCE_INTEGRITY_DISCLAIMER: Final = (
    "A SHA-256 fingerprint proves the file has not changed since upload. "
    "It does not prove the document was genuine when created or sent."
)

RECORDING_CONSENT_NOTICE: Final = (
    "DueDossier does not record calls. Call recordings may require the other party's "
    "consent under applicable law — have this wording and admissibility reviewed by a lawyer."
)

INLINE_PREVIEW_MIMES: Final[frozenset[str]] = frozenset(
    {
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
    }
)

AUDIO_MIMES: Final[frozenset[str]] = frozenset(
    {
        "audio/mpeg",
        "audio/mp4",
        "audio/wav",
        "audio/ogg",
        "audio/amr",
    }
)

_OLE2_MAGIC: Final = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
_OLE2_MIMES_BY_EXT: Final[dict[str, str]] = {
    ".doc": "application/msword",
    ".xls": "application/vnd.ms-excel",
    ".ppt": "application/vnd.ms-powerpoint",
    ".msg": "application/vnd.ms-outlook",
}

_OOXML_MARKERS: Final[tuple[tuple[str, str, str], ...]] = (
    (
        "word/document.xml",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".docx",
    ),
    (
        "xl/workbook.xml",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ".xlsx",
    ),
    (
        "ppt/presentation.xml",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ".pptx",
    ),
)

_ODF_MIMES: Final[dict[str, str]] = {
    "application/vnd.oasis.opendocument.text": ".odt",
    "application/vnd.oasis.opendocument.spreadsheet": ".ods",
}

_TEXT_MIMES_BY_EXT: Final[dict[str, str]] = {
    ".csv": "text/csv",
    ".tsv": "text/tab-separated-values",
    ".txt": "text/plain",
    ".eml": "message/rfc822",
}

_ACTIVE_SIGNATURES: Final[tuple[bytes, ...]] = (
    b"MZ",  # Windows PE/EXE/DLL
    b"\x7fELF",  # Linux ELF
    b"\xfe\xed\xfa\xce",
    b"\xfe\xed\xfa\xcf",
    b"\xce\xfa\xed\xfe",
    b"\xcf\xfa\xed\xfe",
    b"\xca\xfe\xba\xbe",  # Mach-O / Java class
    b"#!",  # Unix shell / script shebang
)

_DISALLOWED_TEXT_PREFIXES: Final[tuple[bytes, ...]] = (
    b"<!doctype html",
    b"<html",
    b"<script",
    b"<svg",
    b"<?php",
)

_HEIC_BRANDS: Final[frozenset[bytes]] = frozenset(
    {b"heic", b"heix", b"mif1", b"msf1", b"hevc", b"hevx"}
)
_M4A_BRANDS: Final[frozenset[bytes]] = frozenset({b"M4A ", b"M4B ", b"mp42", b"isom"})

_SAFE_FILENAME_RE: Final = re.compile(r"[^A-Za-z0-9._\-\s()]")
_SHA256_RE: Final = re.compile(r"^[0-9a-f]{64}$")


@dataclass(frozen=True, slots=True)
class InspectedUpload:
    """Verified content metadata produced from real bytes on upload."""

    sha256: str
    byte_size: int
    detected_mime: str
    canonical_extension: str
    cas_relpath: str
    clean_filename: str


def cas_relative_path(sha256_hex: str) -> str:
    """Return sharded POSIX relative path inside PRIVATE_STORAGE_ROOT for a SHA-256."""
    cleaned = sha256_hex.strip().lower()
    if not _SHA256_RE.match(cleaned):
        raise ValueError("Invalid SHA-256 hex digest")
    return posixpath.join("blobs", "sha256", cleaned[:2], cleaned[2:4], cleaned)


def short_sha256(sha256_hex: str) -> str:
    """Shortened readable fingerprint for UI badges (full hash remains in metadata/reports)."""
    cleaned = sha256_hex.strip().lower()
    if len(cleaned) <= 16:
        return cleaned
    return f"{cleaned[:8]}…{cleaned[-8:]}"


def is_inline_preview_mime(mime: str) -> bool:
    """Only raster images and PDFs are served for in-browser preview; everything else downloads."""
    return mime in INLINE_PREVIEW_MIMES


def is_audio_mime(mime: str) -> bool:
    """Return True if the verified MIME type represents an uploaded audio recording."""
    return mime in AUDIO_MIMES


def sanitize_filename(filename: str) -> str:
    """Strip paths and unsafe characters while keeping a readable basename."""
    base = os.path.basename(filename.replace("\\", "/")).strip()
    cleaned = _SAFE_FILENAME_RE.sub("_", base).strip(". ")
    if not cleaned:
        return "evidence-file"
    return cleaned[:200]


def normalize_evidence_title(title: str | None, fallback_filename: str) -> str:
    """Use supplied title or fall back cleanly to the filename."""
    cleaned = " ".join((title or "").split())
    if cleaned:
        return cleaned[:200]
    fallback = sanitize_filename(fallback_filename)
    return fallback[:200] or "Evidence item"


def validate_evidence_type(value: str) -> str:
    """Validate normalized evidence category slug."""
    cleaned = value.strip().lower()
    if cleaned not in EVIDENCE_TYPES:
        raise ValidationFailed(
            "Choose a valid evidence type",
            details={"fields": {"evidence_type": "Choose a valid evidence type"}},
        )
    return cleaned


def validate_target_type(value: str) -> str:
    """Validate linkable target entity type."""
    cleaned = value.strip().lower()
    if cleaned not in EVIDENCE_LINK_TARGET_TYPES:
        raise ValidationFailed(
            "Choose a valid record type to link (invoice, payment, transaction, or customer)",
            details={"fields": {"target_type": "Unsupported record type"}},
        )
    return cleaned


def _refuse_file(message: str) -> ValidationFailed:
    return ValidationFailed(message, details={"fields": {"file": message}})


def _detect_zip_office(stream: BinaryIO) -> tuple[str, str] | None:
    stream.seek(0)
    try:
        with zipfile.ZipFile(stream) as zf:
            names = set(zf.namelist())
            if "[Content_Types].xml" in names:
                for marker, mime, ext in _OOXML_MARKERS:
                    if marker in names:
                        return mime, ext
            if "mimetype" in names:
                raw_mime = zf.read("mimetype")[:128].decode("ascii", errors="ignore").strip()
                odf_ext = _ODF_MIMES.get(raw_mime)
                if odf_ext is not None:
                    return raw_mime, odf_ext
    except zipfile.BadZipFile:
        return None
    return None


def _looks_like_clean_text(sample: bytes, ext: str) -> bool:
    if not sample or b"\x00" in sample:
        return False
    lowered_head = sample.lstrip(b"\xef\xbb\xbf \t\r\n").lower()
    if any(lowered_head.startswith(prefix) for prefix in _DISALLOWED_TEXT_PREFIXES):
        return False
    try:
        text = sample.decode("utf-8")
    except UnicodeDecodeError:
        try:
            text = sample.decode("latin-1")
        except UnicodeDecodeError:
            return False
    disallowed_ctrl = sum(1 for ch in text if ord(ch) < 32 and ch not in ("\r", "\n", "\t"))
    if disallowed_ctrl > 0:
        return False
    if ext == ".eml":
        head_lines = text[:4096].lower()
        return any(
            hdr in head_lines
            for hdr in ("from:", "subject:", "date:", "mime-version:", "received:", "to:")
        )
    return True


def _detect_magic_format(
    head: bytes, stream: BinaryIO, ext: str
) -> tuple[str, str]:
    # Check AMR speech recordings before shell shebang (#!) check.
    if head.startswith((b"#!AMR\n", b"#!AMR-WB\n")):
        return "audio/amr", ".amr"

    for sig in _ACTIVE_SIGNATURES:
        if head.startswith(sig):
            raise _refuse_file("Executable or script files are not allowed as evidence.")

    stripped = head.lstrip(b"\xef\xbb\xbf \t\r\n").lower()
    if any(stripped.startswith(prefix) for prefix in _DISALLOWED_TEXT_PREFIXES):
        raise _refuse_file("HTML, SVG, and script files are not allowed as evidence.")

    if head.startswith((b"%PDF-1.", b"%PDF-2.")):
        return "application/pdf", ".pdf"

    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", ".png"
    if head.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", ".jpg"
    if len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp", ".webp"
    if head.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif", ".gif"
    if head.startswith((b"II*\x00", b"MM\x00*")):
        return "image/tiff", ".tiff"
    if len(head) >= 18 and head[:2] == b"BM":
        dib_size = int.from_bytes(head[14:18], "little")
        if dib_size in {12, 40, 52, 56, 108, 124}:
            return "image/bmp", ".bmp"
    if len(head) >= 12 and head[4:8] == b"ftyp" and head[8:12] in _HEIC_BRANDS:
        return "image/heic", ".heic"

    # Safe audio formats for call recordings (download-only, consent warning in UI).
    if len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WAVE":
        return "audio/wav", ".wav"
    if head.startswith(b"OggS"):
        return "audio/ogg", ".ogg"
    if head.startswith(b"ID3") or (
        ext == ".mp3" and len(head) >= 2 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0
    ):
        return "audio/mpeg", ".mp3"
    if ext == ".m4a" and len(head) >= 12 and head[4:8] == b"ftyp" and head[8:12] in _M4A_BRANDS:
        return "audio/mp4", ".m4a"

    if head.startswith(b"PK\x03\x04"):
        office = _detect_zip_office(stream)
        if office is not None:
            return office
        raise _refuse_file(
            "Generic archive or ZIP files are not allowed. "
            "Upload a PDF, image, audio, Office document, or export."
        )

    if head.startswith(_OLE2_MAGIC):
        ole_mime = _OLE2_MIMES_BY_EXT.get(ext)
        if ole_mime is not None:
            return ole_mime, ext
        raise _refuse_file(
            "Unsupported Office/binary file extension; save as PDF, DOC, XLS, PPT, or MSG."
        )

    text_mime = _TEXT_MIMES_BY_EXT.get(ext)
    if text_mime is not None and _looks_like_clean_text(head, ext):
        return text_mime, ext

    raise _refuse_file(
        "File type could not be verified or is not allowed. "
        "Supported formats: PDF, images, audio recordings, Office files, EML, CSV, and TXT."
    )


def inspect_evidence_stream(
    stream: BinaryIO,
    *,
    filename: str,
    max_bytes: int = EVIDENCE_MAX_BYTES,
) -> InspectedUpload:
    """Stream-hash a seekable binary file, enforce max size, and inspect real file contents."""
    stream.seek(0)
    hasher = hashlib.sha256()
    byte_size = 0
    head_chunks: list[bytes] = []
    head_len = 0
    max_head = 64 * 1024

    while chunk := stream.read(CHUNK_BYTES):
        byte_size += len(chunk)
        if byte_size > max_bytes:
            limit_mb = max_bytes // (1024 * 1024)
            raise _refuse_file(f"File is too large. Maximum allowed size is {limit_mb} MB.")
        hasher.update(chunk)
        if head_len < max_head:
            take = chunk[: max_head - head_len]
            head_chunks.append(take)
            head_len += len(take)

    if byte_size == 0:
        raise _refuse_file("File is empty.")

    head = b"".join(head_chunks)
    clean_name = sanitize_filename(filename)
    ext = PurePosixPath(clean_name.lower()).suffix
    detected_mime, canonical_ext = _detect_magic_format(head, stream, ext)

    # For text-based exports, ensure no NUL bytes appear past the first 64 KiB sample.
    if detected_mime.startswith("text/") or detected_mime == "message/rfc822":
        stream.seek(max_head)
        while tail := stream.read(CHUNK_BYTES):
            if b"\x00" in tail:
                raise _refuse_file("Text/export file contains binary NUL bytes and was refused.")

    digest = hasher.hexdigest()
    stream.seek(0)
    return InspectedUpload(
        sha256=digest,
        byte_size=byte_size,
        detected_mime=detected_mime,
        canonical_extension=canonical_ext,
        cas_relpath=cas_relative_path(digest),
        clean_filename=clean_name,
    )
