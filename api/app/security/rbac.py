"""Server-side authentication, RBAC, and campus_id scoping decorators."""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timezone
from functools import wraps
from typing import Any, TypeVar
from uuid import UUID

from flask import Response, current_app, g, jsonify, request
from sqlalchemy import select

from app import get_db_session
from app.models.user import User, UserSession
from app.security.tokens import ACCESS_COOKIE_NAME, InvalidTokenError, decode_access_token

VALID_ROLES = frozenset({"ADMIN", "INSTRUCTOR", "STUDENT"})

F = TypeVar("F", bound=Callable[..., Any])


def _auth_error(code: str, message: str, status: int) -> tuple[Response, int]:
    return jsonify({"error": code, "message": message}), status


def _authenticate_request() -> tuple[Response, int] | None:
    """Verify `sbu_access` cookie against PostgreSQL user & session state."""
    raw_token = request.cookies.get(ACCESS_COOKIE_NAME)
    if not raw_token:
        return _auth_error("authentication_required", "Authentication required.", 401)

    try:
        payload = decode_access_token(
            raw_token,
            secret_key=current_app.config["JWT_SECRET_KEY"],
        )
        user_id = UUID(payload.sub)
        campus_id = UUID(payload.campus_id)
        session_id = UUID(payload.sid)
    except (InvalidTokenError, ValueError):
        return _auth_error("invalid_token", "Access token is invalid or expired.", 401)

    db = get_db_session()
    user = db.scalar(
        select(User).where(
            User.id == user_id,
            User.campus_id == campus_id,
        )
    )
    if user is None or not user.is_active or user.role != payload.role:
        return _auth_error("session_invalid", "Account is inactive or credentials changed.", 401)

    now = datetime.now(timezone.utc)
    user_session = db.scalar(
        select(UserSession).where(
            UserSession.id == session_id,
            UserSession.user_id == user.id,
        )
    )
    if (
        user_session is None
        or user_session.revoked_at is not None
        or user_session.expires_at <= now
    ):
        return _auth_error("session_revoked", "Session has been revoked or expired.", 401)

    g.current_user = user
    g.current_session = user_session
    g.campus_id = user.campus_id
    return None


def require_auth(fn: F) -> F:
    """Require a valid, active, unrevoked session and bind user + campus_id on `flask.g`."""

    @wraps(fn)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        error = _authenticate_request()
        if error is not None:
            return error
        return fn(*args, **kwargs)

    return wrapper  # type: ignore[return-value]


def require_role(*roles: str) -> Callable[[F], F]:
    """Require authentication and membership in one of the allowed SBU roles."""
    if not roles:
        raise ValueError("require_role() requires at least one role.")
    invalid = set(roles) - VALID_ROLES
    if invalid:
        raise ValueError(f"Unknown role(s) in require_role(): {sorted(invalid)}")
    allowed_roles = frozenset(roles)

    def decorator(fn: F) -> F:
        @wraps(fn)
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            error = _authenticate_request()
            if error is not None:
                return error
            user: User = g.current_user
            if user.role not in allowed_roles:
                return _auth_error("forbidden", "Insufficient permissions.", 403)
            return fn(*args, **kwargs)

        return wrapper  # type: ignore[return-value]

    return decorator


def get_current_user() -> User:
    """Return the authenticated User bound by `@require_auth` / `@require_role`."""
    return g.current_user


def get_current_session() -> UserSession:
    """Return the active UserSession bound by `@require_auth` / `@require_role`."""
    return g.current_session


def get_current_campus_id() -> UUID:
    """Return the authenticated user's `campus_id` for mandatory query scoping."""
    return g.campus_id
