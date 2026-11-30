from django.http import HttpRequest
from ninja import Router, Status

from apps.accounts.auth import SessionAuth, require_csrf
from apps.accounts.models import User
from apps.accounts.schemas import (
    AuthSessionOut,
    LoginIn,
    SessionBusinessOut,
    SignupIn,
    UserOut,
)
from apps.accounts.services import (
    authenticate_with_lockout,
    get_session_details,
    logout_user,
    signup_business_and_owner,
)
from apps.businesses.models import Business
from apps.core.api import HealthOut
from apps.core.context import get_actor

router = Router(tags=["auth"])
_session_auth = SessionAuth()


def _to_session_out(user: User, business: Business) -> AuthSessionOut:
    return AuthSessionOut(
        user=UserOut(
            id=user.id,
            email=user.email,
            role=user.role,
            recorded_at=user.recorded_at,
        ),
        business=SessionBusinessOut(
            id=business.id,
            name=business.name,
            enterprise_type=business.enterprise_type,
            gstin=business.gstin,
            udyam_number=business.udyam_number,
            recorded_at=business.recorded_at,
            updated_at=business.updated_at,
        ),
    )


@router.post("/signup", response={201: AuthSessionOut}, summary="Sign up owner and business")
def signup(request: HttpRequest, payload: SignupIn) -> Status[AuthSessionOut]:
    require_csrf(request)
    user, business = signup_business_and_owner(
        request,
        email=payload.email,
        password=payload.password,
        business_name=payload.business_name,
        enterprise_type=payload.enterprise_type,
        gstin=payload.gstin,
        udyam_number=payload.udyam_number,
    )
    return Status(201, _to_session_out(user, business))


@router.post("/login", response=AuthSessionOut, summary="Log in with email and password")
def login_view(request: HttpRequest, payload: LoginIn) -> AuthSessionOut:
    require_csrf(request)
    user, business = authenticate_with_lockout(
        request,
        email=payload.email,
        password=payload.password,
    )
    return _to_session_out(user, business)


@router.post("/logout", response=HealthOut, auth=_session_auth, summary="Log out current session")
def logout_view(request: HttpRequest) -> dict[str, str]:
    actor = get_actor(request)
    logout_user(request, actor)
    return {"status": "ok"}


@router.get("/me", response=AuthSessionOut, auth=_session_auth, summary="Current session user")
def me(request: HttpRequest) -> AuthSessionOut:
    actor = get_actor(request)
    user, business = get_session_details(actor)
    return _to_session_out(user, business)
