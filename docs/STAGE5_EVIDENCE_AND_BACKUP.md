# Stage 5 — Private Evidence Vault & Integrity Trail

## What Stage 5 Adds

- **Private Content-Addressed Storage (`PRIVATE_STORAGE_ROOT`)**
  - Files are stored outside static/public web paths (`backend/var/private` in local dev, `/data/private` in Docker via the `private` named volume) under `blobs/sha256/<ab>/<cd>/<sha256>`.
  - Uploading identical bytes reuses the single physical CAS file without overwriting or duplicating bytes on disk.
  - Originals are immutable; cropped or rotated copies are uploaded as separate `EvidenceItem` records linked with `derived_from`.
- **Content Sniffing & Upload Limits (`apps/core/domain/evidence.py`)**
  - Maximum upload size: **25 MB** per file (`EVIDENCE_MAX_BYTES`).
  - Real file signatures and internal archive structures are verified before storage (`PDF`, `JPEG`/`PNG`/`WEBP`/`GIF`/`BMP`/`TIFF`/`HEIC`, `DOCX`/`XLSX`/`PPTX`/`ODT`/`ODS`, legacy `DOC`/`XLS`/`PPT`/`MSG`, and clean `EML`/`CSV`/`TSV`/`TXT`). Disguised executables (`MZ`, ELF, `#!`), `.svg`, `.html`, and generic `.zip` archives are refused (`422`).
- **SHA-256 Fingerprinting & Verification Scope**
  - SHA-256 is computed on arrival, stored on both `StoredBlob` and `EvidenceItem`, displayed in the UI (`short_sha256` + full hash), and verified on demand (`POST /api/evidence/{id}/verify`) and before serving bytes (`GET /api/evidence/{id}/content`).
  - **Honesty rule**: A SHA-256 hash proves only that the stored bytes did not change after upload; it never proves a document was genuine when created or sent.
- **Linking, Soft Removal & Custody Diary**
  - Evidence can be linked to one or many records (`invoice`, `payment`, `transaction`, `customer`) validated strictly against the owner's business via layer-safe resolvers (`apps/businesses/workspace.py`). Unlinking preserves the file and logs `evidence.unlinked`.
  - Every upload, inline preview (`evidence.viewed`), attachment download (`evidence.downloaded`), link/unlink, verification (`evidence.verified` / `evidence.verification_failed`), removal (`evidence.removed`), and restore (`evidence.restored`) writes to the immutable `AuditEvent` Action Diary.
  - Physical deletes are blocked in ORM + PostgreSQL triggers on `StoredBlob` and `EvidenceItem`. UI removal requires a warning acknowledgment + `"REMOVE"` confirmation + reason, marking the record removed without erasing bytes straight away.

---

## Backup & Restore Runbook (Database + Evidence Files Together)

> **Important:** Database backups alone are **not** sufficient once Stage 5 evidence files are uploaded. Back up **both** PostgreSQL (`pgdata`) **and** `PRIVATE_STORAGE_ROOT` (`private` Docker volume or `backend/var/private`) from the same backup window so every `StoredBlob.storage_relpath` row exists on disk.

### Docker Compose Backup

```bash
# 1. PostgreSQL dump
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-duedossier}" -Fc "${POSTGRES_DB:-duedossier}" > backup-db.dump

# 2. Private CAS evidence volume snapshot
docker run --rm -v duedossier_private:/data/private:ro -v "$(pwd)":/out alpine \
  tar -czf /out/backup-evidence.tar.gz -C /data/private .
```

### Docker Compose Restore

```bash
docker compose up -d db
docker compose exec -T db pg_restore -U "${POSTGRES_USER:-duedossier}" -d "${POSTGRES_DB:-duedossier}" --clean --if-exists < backup-db.dump
docker run --rm -v duedossier_private:/data/private -v "$(pwd)":/in alpine \
  tar -xzf /in/backup-evidence.tar.gz -C /data/private
docker compose up -d
```

### Local (Non-Docker) Backup

Back up the PostgreSQL database with `pg_dump` alongside the folder configured by `PRIVATE_STORAGE_ROOT` (defaults to `backend/var/private`). Restarting `runserver` or Docker containers preserves all uploaded evidence and SHA-256 custody records cleanly.
