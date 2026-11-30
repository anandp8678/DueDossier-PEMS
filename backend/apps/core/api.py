from django.db import connection
from django.http import HttpRequest, JsonResponse
from django.views.decorators.csrf import ensure_csrf_cookie
from ninja import Router, Schema, Status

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
    except Exception:
        return Status(503, HealthOut(status="database_unavailable"))
    return Status(200, HealthOut(status="ready"))


@router.get("/csrf", response=HealthOut, summary="Set the CSRF cookie for the SPA")
@ensure_csrf_cookie
def csrf(request: HttpRequest) -> dict[str, str]:
    return {"status": "ok"}


def not_found_json(request: HttpRequest) -> JsonResponse:
    rid = getattr(request, "request_id", "-")
    return JsonResponse(
        {"error": {"code": "not_found", "message": "Not found", "details": {}, "request_id": rid}},
        status=404,
    )
