# DueDossier-PEMS

Payment and Evidence Management System — a privacy-conscious delayed-payment records and evidence
workspace for Indian micro and small businesses. **Not** an accounting system, legal service or
collections agency.

Now includes the **multi-tenant business & authentication foundation**, **responsive App Shell (`/home` & `/settings`)**, and **Stage 3 Customers & Transactions (`/customers`, `/transactions`)**: micro/small business records, owner signup/login/logout with lockout, strict per-business isolation, immutable action diary (ORM + PostgreSQL trigger), customer & multi-contact directory (archive + delete protection), sale/delivery transactions with two-dates tracking and visible corrections, agreed payment terms, and an informational MSMED 45-day/15-day statutory limit helper.

**Stage 4 Receivables (`/invoices`, `/payments`, `/overdue`, Home dashboard)**: record invoices made elsewhere (Tally, Vyapar, Excel) with line items whose totals and tax are calculated, never typed; header corrections and credit notes logged in the diary; payments by bank transfer, UPI, cheque or cash applied to one or many invoices, with any surplus kept as customer credit; wrong payments cancelled by reversals, never edited or deleted (PostgreSQL trigger); live balances and paid / part paid / not yet due / overdue status from India-time dates; an overdue list (most days late first); and a dashboard with total owed, overdue, due this week, received in the last 30 days, ageing buckets and top debtors.

**Stage 5 Evidence Vault (`/evidence`, embedded on Invoices, Customers & Payments)**: private CAS storage (`PRIVATE_STORAGE_ROOT`) with real-content inspection up to 25 MB (PDF, images, audio recordings, Office, EML, CSV/TXT), SHA-256 fingerprinting and on-demand verification, multi-target linking across invoices/payments/transactions/customers, inline image/PDF preview and safe attachment downloads, derived cropped/rotated versions leaving originals untouched, full chain-of-custody entries in the Action Diary, and hard-confirmed soft removal. See [`docs/STAGE5_EVIDENCE_AND_BACKUP.md`](docs/STAGE5_EVIDENCE_AND_BACKUP.md) for backup & restore steps covering both PostgreSQL and private files.

**Stage 6 Follow-ups & Reminders (`/follow-ups`, Home due-today panel, embedded on Customers & Invoices)**: recording-only communication log (phone call, WhatsApp, SMS, email, visit, letter) with contact link, India-time happened-vs-entered guard preventing future timeline errors, immutable originals with visible amendments, follow-up reminders (`overdue`, `due_today`, `due_tomorrow` in IST) with prompt-to-log on completion, factual copy-only message helper wordings, personal-data view audit logging, and audio call-recording consent reminders. See [`docs/STAGE6_COMMUNICATIONS.md`](docs/STAGE6_COMMUNICATIONS.md).

## Layout
| Path | What |
|---|---|
| `backend/` | Django 5.2 + Django Ninja API (`apps/core`, `apps/businesses`, `apps/accounts`, `apps/parties`, `apps/commerce`, `apps/receivables`, `apps/evidence`, `apps/communications`) |
| `frontend/` | React + TypeScript + Vite + Tailwind SPA (built, then served by Django) |
| `deploy/` | Caddyfile (TLS reverse proxy) |
| `docs/` | OpenAPI export, ADRs |

## Run locally (without Docker)
Root `.env` is the single environment file used by both `config.settings.dev` and Docker Compose (`.env.local` is neither required nor loaded, and the frontend reads no `VITE_*` variables). `config.settings.dev` loads `<repo>/.env` automatically when present (copy `.env.example` to `.env`), falling back to exported shell variables; `config.settings.test` (`uv run pytest`) reads shell environment variables directly, and its database user needs permission to create the test database (`ALTER ROLE duedossier CREATEDB;` as the postgres superuser):

```bash
# database (any PostgreSQL 16+; 18 is the target)
export POSTGRES_PASSWORD=dev DJANGO_SECRET_KEY=dev-only
cd backend && uv sync && uv run python manage.py migrate && uv run python manage.py runserver
cd frontend && npm ci && npm run dev        # http://localhost:5173 (proxies /api)
```

## Run with Docker
```bash
cp .env.example .env     # edit secrets
docker compose up --build   # https://localhost via Caddy
```

## Checks (same as CI)
`make lint` · `make test` · `make api-types` (regenerates TS types from OpenAPI)

## Rules baked in
- Money is `Decimal`, `NUMERIC(14,2)`, ROUND_HALF_UP via one helper, **string** in the API; floats are rejected.
- UTC storage, Asia/Kolkata display, Indian digit grouping. "Today" and overdue days use the India date.
- Balances are never stored: invoice total − credit notes − net payments, computed in one SQL query (`apps/receivables/balances.py`).
- Payments, allocations, invoice lines and credit notes are append-only; a wrong payment gets a reversal.
- Layer rule enforced by import-linter (`apps.core` is lowest; domain code never imports Django).
- Standard error body: `{"error": {"code", "message", "details", "request_id"}}`.
- No Redis/Celery; scheduler is one in-process command.

## Status of verification
See `docs/STAGE1_STATUS.md`.
