"""Authentication, session lifecycle, password change, and locale preference endpoints."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import UUID

from flask import Blueprint, Response, current_app, jsonify, request
from pydantic import ValidationError
from sqlalchemy import select

from app import get_db_session
from app.models.user import User, UserSession
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    PreferencesUpdateRequest,
    format_validation_error,
    serialize_user,
)
from app.security.rate_limit import (
    SlidingWindowRateLimiter,
    build_login_rate_limit_key,
)
from app.security.rbac import get_current_user, require_auth
from app.security.tokens import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    InvalidTokenError,
    clear_auth_cookies,
    create_access_token,
    decode_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    password_needs_rehash,
    set_auth_cookies,
    verify_password,
)
from app.services import audit_service

auth_bp = Blueprint("auth", __name__, url_prefix="/api/v1/auth")


def _issue_session_response(user: User) -> tuple[Response, int]:
    """Create a fresh UserSession, sign cookies, commit, and return the user payload."""
    db = get_db_session()
    now = datetime.now(timezone.utc)
    access_ttl_minutes: int = current_app.config["ACCESS_TOKEN_TTL_MINUTES"]
    refresh_ttl_days: int = current_app.config["REFRESH_TOKEN_TTL_DAYS"]
    cookie_secure: bool = current_app.config["COOKIE_SECURE"]

    raw_refresh = generate_refresh_token()
    user_session = UserSession(
        user_id=user.id,
        refresh_token_hash=hash_refresh_token(raw_refresh),
        ip_address=audit_service.get_client_ip(),
        user_agent=(request.user_agent.string or "")[:512] or None,
        expires_at=now + timedelta(days=refresh_ttl_days),
    )
    db.add(user_session)
    db.flush()

    access_token = create_access_token(
        user_id=user.id,
        role=user.role,
        campus_id=user.campus_id,
        session_id=user_session.id,
        secret_key=current_app.config["JWT_SECRET_KEY"],
        ttl_minutes=access_ttl_minutes,
        now=now,
    )
    db.commit()

    response = jsonify({"user": serialize_user(user)})
    set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=raw_refresh,
        access_ttl_minutes=access_ttl_minutes,
        refresh_ttl_days=refresh_ttl_days,
        secure=cookie_secure,
    )
    return response, 200


@auth_bp.post("/login")
def login() -> tuple[Response, int]:
    payload = request.get_json(silent=True) or {}
    try:
        body = LoginRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    if current_app.config.get("LOGIN_RATE_LIMIT_ENABLED", True):
        limiter: SlidingWindowRateLimiter | None = current_app.extensions.get(
            "login_rate_limiter"
        )
        if limiter is not None:
            rate_key = build_login_rate_limit_key(
                audit_service.get_client_ip(),
                body.email,
            )
            decision = limiter.check_and_record(rate_key)
            if not decision.allowed:
                resp = jsonify(
                    {
                        "error": "rate_limit_exceeded",
                        "message": "Too many login attempts. Please try again later.",
                        "retry_after": decision.retry_after,
                    }
                )
                resp.headers["Retry-After"] = str(decision.retry_after)
                resp.headers["X-RateLimit-Limit"] = str(decision.limit)
                resp.headers["X-RateLimit-Remaining"] = str(decision.remaining)
                return resp, 429

    db = get_db_session()
    user = db.scalar(select(User).where(User.email == body.email))
    if user is None or not user.is_active or not verify_password(user.password_hash, body.password):
        return (
            jsonify(
                {
                    "error": "invalid_credentials",
                    "message": "Invalid email or password.",
                }
            ),
            401,
        )

    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(body.password)
        user.updated_at = datetime.now(timezone.utc)

    return _issue_session_response(user)


@auth_bp.post("/refresh")
def refresh() -> tuple[Response, int]:
    cookie_secure: bool = current_app.config["COOKIE_SECURE"]
    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    if not raw_refresh:
        resp = jsonify(
            {
                "error": "refresh_required",
                "message": "Refresh token is missing.",
            }
        )
        clear_auth_cookies(resp, secure=cookie_secure)
        return resp, 401

    db = get_db_session()
    now = datetime.now(timezone.utc)
    token_hash = hash_refresh_token(raw_refresh)
    existing_session = db.scalar(
        select(UserSession).where(UserSession.refresh_token_hash == token_hash)
    )
    if (
        existing_session is None
        or existing_session.revoked_at is not None
        or existing_session.expires_at <= now
    ):
        resp = jsonify(
            {
                "error": "invalid_refresh_token",
                "message": "Refresh token is invalid, revoked, or expired.",
            }
        )
        clear_auth_cookies(resp, secure=cookie_secure)
        return resp, 401

    user = db.get(User, existing_session.user_id)
    if user is None or not user.is_active:
        existing_session.revoked_at = now
        db.commit()
        resp = jsonify(
            {
                "error": "account_inactive",
                "message": "Account is inactive.",
            }
        )
        clear_auth_cookies(resp, secure=cookie_secure)
        return resp, 401

    # Rotate refresh token by revoking the previous session before issuing a new one.
    existing_session.revoked_at = now
    return _issue_session_response(user)


@auth_bp.post("/logout")
def logout() -> tuple[Response, int]:
    db = get_db_session()
    now = datetime.now(timezone.utc)
    changed = False

    raw_access = request.cookies.get(ACCESS_COOKIE_NAME)
    if raw_access:
        try:
            payload = decode_access_token(
                raw_access,
                secret_key=current_app.config["JWT_SECRET_KEY"],
            )
            sess = db.scalar(
                select(UserSession).where(
                    UserSession.id == UUID(payload.sid),
                    UserSession.user_id == UUID(payload.sub),
                )
            )
            if sess is not None and sess.revoked_at is None:
                sess.revoked_at = now
                changed = True
        except (InvalidTokenError, ValueError):
            pass

    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME)
    if raw_refresh:
        sess = db.scalar(
            select(UserSession).where(
                UserSession.refresh_token_hash == hash_refresh_token(raw_refresh)
            )
        )
        if sess is not None and sess.revoked_at is None:
            sess.revoked_at = now
            changed = True

    if changed:
        db.commit()

    response = jsonify({"status": "ok"})
    clear_auth_cookies(response, secure=current_app.config["COOKIE_SECURE"])
    return response, 200


@auth_bp.get("/me")
@require_auth
def get_me() -> tuple[Response, int]:
    user = get_current_user()
    return jsonify({"user": serialize_user(user)}), 200


@auth_bp.post("/change-password")
@require_auth
def change_password() -> tuple[Response, int]:
    payload = request.get_json(silent=True) or {}
    try:
        body = ChangePasswordRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    user = get_current_user()
    if not verify_password(user.password_hash, body.current_password):
        return (
            jsonify(
                {
                    "error": "invalid_current_password",
                    "message": "Current password is incorrect.",
                }
            ),
            400,
        )

    db = get_db_session()
    before = {"must_change_password": user.must_change_password}
    user.password_hash = hash_password(body.new_password)
    user.must_change_password = False
    user.updated_at = datetime.now(timezone.utc)

    audit_service.record(
        db,
        campus_id=user.campus_id,
        actor_user_id=user.id,
        actor_role=user.role,
        action="PASSWORD_CHANGED",
        entity_type="user",
        entity_id=user.id,
        before_data=before,
        after_data={"must_change_password": False},
    )
    db.commit()

    return jsonify({"user": serialize_user(user)}), 200


@auth_bp.patch("/me/preferences")
@require_auth
def update_preferences() -> tuple[Response, int]:
    payload = request.get_json(silent=True) or {}
    try:
        body = PreferencesUpdateRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    db = get_db_session()
    user = get_current_user()
    user.preferred_locale = body.preferred_locale
    user.updated_at = datetime.now(timezone.utc)
    db.commit()

    return jsonify({"user": serialize_user(user)}), 200
