# Stage 1 status (what was and was not verified)

Verified in the build sandbox:
- Backend: 48 pytest tests (incl. Hypothesis property tests for money), ruff, mypy --strict, import-linter — all pass.
  Run against **PostgreSQL 16** (target is 18; CI uses 18).
- Frontend: typecheck, eslint, 10 Vitest tests, production build — all pass.
- Gunicorn serving the built SPA + API on one port — smoke-tested.
- OpenAPI export and generated TS types.

NOT verified (could not run here):
- `docker build` / `docker compose up` (no Docker daemon in the sandbox). Files are written but untested.
- GitHub Actions workflow (never executed).
- Plan items B1.12 (Hindi/Malayalam PDF spike) and B1.13 (Windows Compose spike). WeasyPrint is deliberately
  not a dependency yet; the Dockerfile only installs its system libraries/fonts.
- Argon2 hashing is configured but not exercised by tests (tests use a fast hasher).

Open owner decisions: code licence (none chosen — repo has no LICENSE), single vs multi-user MVP,
imports timing, deployment target, ODR/Section 63 wording confirmation, name clearance.
