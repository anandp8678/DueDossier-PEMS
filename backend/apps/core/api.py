import logging

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.http import HttpRequest, JsonResponse
from django.middleware.csrf import get_token
from ninja import Router, Schema, Status

log = logging.getLogger("apps.core.api")
router = Router(tags=["system"])


class HealthOut(Schema):
    status: str


@router.get("/health", response=HealthOut, summary="Liveness")
def health(request: HttpRequest) -> dict[str, str]:
    return {"status": "ok"}


@router.get("/ready", response={200: HealthOut, 503: HealthOut}, summary="Readiness (DB)")
def ready(request: HttpRequest) -> Status[HealthOut]:
    try:
        with connection.cursor() as cur:
            cur.execute("SELECT 1")
        executor = MigrationExecutor(connection)
        plan = executor.migration_plan(executor.loader.graph.leaf_nodes())
    except Exception:
        log.exception("Database readiness check failed")
        return Status(503, HealthOut(status="database_unavailable"))
    if plan:
        log.error("Database has %d unapplied migration(s); run manage.py migrate", len(plan))
        return Status(503, HealthOut(status="migrations_pending"))
    return Status(200, HealthOut(status="ready"))


@router.get("/csrf", response=HealthOut, summary="Set the CSRF cookie for the SPA")
def csrf(request: HttpRequest) -> dict[str, str]:
    get_token(request)
    return {"status": "ok"}


def not_found_json(request: HttpRequest) -> JsonResponse:
    rid = getattr(request, "request_id", None) or "-"
    return JsonResponse(
        {"error": {"code": "not_found", "message": "Not found", "details": {}, "request_id": rid}},
        status=404,
    )
