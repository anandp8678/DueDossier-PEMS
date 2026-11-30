# ADR-0001: Self-hostable stack (Django + Ninja, PostgreSQL, React SPA)
- Status: accepted

## Context
Supabase was evaluated and rejected: cost at pilot scale, privacy of evidence, availability in India
(blocked 24 Feb–3 Mar 2026) and a second system to operate.

## Decision
Django 5.2 LTS + Django Ninja; PostgreSQL (NUMERIC(14,2) money, never SQLite); React/TS/Vite SPA served
by Django; Docker Compose (web, scheduler, db, caddy); no Redis/Celery.

## Consequences
One deployable unit, private local file storage, full control of data residency.
