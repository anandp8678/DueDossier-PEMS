"""Private filesystem content-addressed storage (CAS) under PRIVATE_STORAGE_ROOT.

Files are addressed by SHA-256 and never placed under any public static path.
"""

from __future__ import annotations

import contextlib
import hashlib
import os
import stat
import uuid
from pathlib import Path
from typing import BinaryIO

from django.conf import settings

from apps.core.domain.evidence import CHUNK_BYTES


def get_private_storage_root() -> Path:
    """Return the resolved root directory for private evidence blobs."""
    return Path(settings.PRIVATE_STORAGE_ROOT).resolve()


def resolve_cas_path(relpath: str) -> Path:
    """Resolve a CAS relative path safely inside PRIVATE_STORAGE_ROOT."""
    root = get_private_storage_root()
    candidate = (root / relpath).resolve()
    if not candidate.is_relative_to(root):
        raise ValueError("Invalid evidence storage path escapes PRIVATE_STORAGE_ROOT")
    return candidate


def store_cas_stream(
    stream: BinaryIO,
    *,
    expected_sha256: str,
    relpath: str,
) -> tuple[Path, bool]:
    """Write bytes atomically by SHA-256; returns (path, created_new_file).

    If the target CAS file already exists on disk, the stream is verified against
    `expected_sha256` without overwriting the existing file.
    """
    root = get_private_storage_root()
    target = resolve_cas_path(relpath)
    tmp_dir = root / "tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    target.parent.mkdir(parents=True, exist_ok=True)

    tmp_path = tmp_dir / f"{uuid.uuid4().hex}.part"
    hasher = hashlib.sha256()
    stream.seek(0)
    try:
        with tmp_path.open("wb") as handle:
            while chunk := stream.read(CHUNK_BYTES):
                hasher.update(chunk)
                handle.write(chunk)
            handle.flush()
            os.fsync(handle.fileno())
        if hasher.hexdigest() != expected_sha256:
            raise ValueError("Uploaded stream hash changed during storage write")
        if target.exists():
            tmp_path.unlink(missing_ok=True)
            return target, False
        os.replace(tmp_path, target)
        _mark_read_only_if_supported(target)
        return target, True
    except BaseException:
        tmp_path.unlink(missing_ok=True)
        raise


def _mark_read_only_if_supported(path: Path) -> None:
    if os.name == "nt":
        return
    with contextlib.suppress(OSError):
        path.chmod(stat.S_IRUSR | stat.S_IRGRP | stat.S_IROTH)


def compute_stored_sha256(relpath: str) -> str | None:
    """Recompute the SHA-256 digest directly from stored bytes, or None if missing."""
    target = resolve_cas_path(relpath)
    if not target.is_file():
        return None
    hasher = hashlib.sha256()
    with target.open("rb") as handle:
        while chunk := handle.read(CHUNK_BYTES):
            hasher.update(chunk)
    return hasher.hexdigest()


def open_cas_file(relpath: str) -> BinaryIO:
    """Open an immutable stored CAS file in binary read mode."""
    target = resolve_cas_path(relpath)
    return target.open("rb")
