.PHONY: up down test lint api-types
up: ; docker compose up --build
down: ; docker compose down
test: ; cd backend && uv run pytest && cd ../frontend && npm test
lint: ; cd backend && uv run ruff check . && uv run mypy . && uv run lint-imports && cd ../frontend && npm run lint && npm run typecheck
api-types: ; cd backend && uv run python manage.py export_openapi_schema --api config.api.api --output ../docs/openapi.json && cd ../frontend && npm run gen:api
