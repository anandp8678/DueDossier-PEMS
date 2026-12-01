# DueDossier-PEMS

Payment and Evidence Management System — a privacy-conscious delayed-payment records and evidence
workspace for Indian micro and small businesses. **Not** an accounting system, legal service or
collections agency.

Now includes the **multi-tenant business & authentication foundation** and **responsive App Shell (`/home` & `/settings`)**: micro/small business records, owner signup/login/logout with temporary lockout, strict per-business isolation, immutable action diary (ORM + PostgreSQL trigger), desktop sidebar + top search/add/profile bar collapsing to a mobile bottom bar, stage-aware Home views, and Business Profile + Settings. Payment tracking builds on top of this base next.

## Layout
| Path | What |
|---|---|
| `backend/` | Django 5.2 + Django Ninja API (`apps/core`, `apps/businesses`, `apps/accounts`) |
| `frontend/` | React + TypeScript + Vite + Tailwind SPA (built, then served by Django) |
| `deploy/` | Caddyfile (TLS reverse proxy) |
| `docs/` | OpenAPI export, ADRs |

## Run locally (without Docker)
Root `.env` is the single environment file used by both `config.settings.dev` and Docker Compose (`.env.local` is neither required nor loaded, and the frontend reads no `VITE_*` variables). `config.settings.dev` loads `<repo>/.env` automatically when present (copy `.env.example` to `.env`), falling back to exported shell variables; `config.settings.test` (`uv run pytest`) reads shell environment variables directly:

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
- UTC storage, Asia/Kolkata display, Indian digit grouping.
- Layer rule enforced by import-linter (`apps.core` is lowest; domain code never imports Django).
- Standard error body: `{"error": {"code", "message", "details", "request_id"}}`.
- No Redis/Celery; scheduler is one in-process command.

## Status of verification
See `docs/STAGE1_STATUS.md`.
