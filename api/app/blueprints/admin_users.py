"""ADMIN-only user management endpoints scoped by campus_id with immutable audit logging."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from flask import Blueprint, Response, jsonify, request
from pydantic import ValidationError
from sqlalchemy import or_, select, update

from app import get_db_session
from app.models.user import User, UserSession
from app.schemas.admin_users import CreateUserRequest, UpdateUserRequest
from app.schemas.auth import format_validation_error, serialize_user
from app.security.rbac import get_current_campus_id, get_current_user, require_role
from app.security.tokens import hash_password
from app.services import audit_service

admin_users_bp = Blueprint("admin_users", __name__, url_prefix="/api/v1/admin/users")


def _audit_snapshot(user: User) -> dict[str, Any]:
    """Capture non-sensitive user fields for audit_logs before_data/after_data."""
    return {
        "email": user.email,
        "role": user.role,
        "full_name_kh": user.full_name_kh,
        "full_name_en": user.full_name_en,
        "preferred_locale": user.preferred_locale,
        "is_active": user.is_active,
        "must_change_password": user.must_change_password,
    }


@admin_users_bp.get("")
@require_role("ADMIN")
def list_users() -> tuple[Response, int]:
    db = get_db_session()
    campus_id = get_current_campus_id()

    stmt = select(User).where(User.campus_id == campus_id)

    role_filter = request.args.get("role", "").strip().upper()
    if role_filter in {"ADMIN", "INSTRUCTOR", "STUDENT"}:
        stmt = stmt.where(User.role == role_filter)

    active_filter = request.args.get("is_active", "").strip().lower()
    if active_filter in {"true", "false"}:
        stmt = stmt.where(User.is_active.is_(active_filter == "true"))

    search = request.args.get("q", "").strip()
    if search:
        pattern = f"%{search}%"
        stmt = stmt.where(
            or_(
                User.email.ilike(pattern),
                User.full_name_kh.ilike(pattern),
                User.full_name_en.ilike(pattern),
            )
        )

    users = db.scalars(stmt.order_by(User.created_at.desc())).all()
    return (
        jsonify(
            {
                "items": [serialize_user(user) for user in users],
                "total": len(users),
            }
        ),
        200,
    )


@admin_users_bp.post("")
@require_role("ADMIN")
def create_user() -> tuple[Response, int]:
    payload = request.get_json(silent=True) or {}
    try:
        body = CreateUserRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    db = get_db_session()
    actor = get_current_user()
    campus_id = get_current_campus_id()

    existing = db.scalar(select(User.id).where(User.email == body.email))
    if existing is not None:
        return (
            jsonify(
                {
                    "error": "email_already_exists",
                    "message": "A user with this email already exists.",
                }
            ),
            409,
        )

    user = User(
        campus_id=campus_id,
        email=body.email,
        password_hash=hash_password(body.temporary_password),
        role=body.role,
        full_name_kh=body.full_name_kh,
        full_name_en=body.full_name_en,
        preferred_locale=body.preferred_locale,
        is_active=True,
        must_change_password=True,
    )
    db.add(user)
    db.flush()

    audit_service.record(
        db,
        campus_id=campus_id,
        actor_user_id=actor.id,
        actor_role=actor.role,
        action="USER_CREATED",
        entity_type="user",
        entity_id=user.id,
        before_data=None,
        after_data=_audit_snapshot(user),
    )
    db.commit()

    return jsonify({"user": serialize_user(user)}), 201


@admin_users_bp.patch("/<user_id>")
@require_role("ADMIN")
def update_user(user_id: str) -> tuple[Response, int]:
    try:
        target_id = UUID(user_id)
    except ValueError:
        return jsonify({"error": "user_not_found", "message": "User not found."}), 404

    payload = request.get_json(silent=True) or {}
    try:
        body = UpdateUserRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    db = get_db_session()
    actor = get_current_user()
    campus_id = get_current_campus_id()

    target = db.scalar(
        select(User).where(
            User.id == target_id,
            User.campus_id == campus_id,
        )
    )
    if target is None:
        return jsonify({"error": "user_not_found", "message": "User not found."}), 404

    if target.id == actor.id and body.is_active is False:
        return (
            jsonify(
                {
                    "error": "cannot_deactivate_self",
                    "message": "You cannot deactivate your own account.",
                }
            ),
            400,
        )

    before_data = _audit_snapshot(target)
    was_active = target.is_active
    old_role = target.role
    now = datetime.now(timezone.utc)

    revoke_sessions = False

    if body.role is not None and body.role != old_role:
        target.role = body.role
        revoke_sessions = True

    if body.full_name_kh is not None:
        target.full_name_kh = body.full_name_kh

    if body.full_name_en is not None:
        target.full_name_en = body.full_name_en

    if body.preferred_locale is not None:
        target.preferred_locale = body.preferred_locale

    if body.is_active is not None:
        target.is_active = body.is_active
        if body.is_active is False:
            revoke_sessions = True

    if body.temporary_password is not None:
        target.password_hash = hash_password(body.temporary_password)
        target.must_change_password = True
        revoke_sessions = True

    target.updated_at = now

    if revoke_sessions:
        db.execute(
            update(UserSession)
            .where(
                UserSession.user_id == target.id,
                UserSession.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )

    action = "USER_DEACTIVATED" if (was_active and target.is_active is False) else "USER_UPDATED"
    audit_service.record(
        db,
        campus_id=campus_id,
        actor_user_id=actor.id,
        actor_role=actor.role,
        action=action,
        entity_type="user",
        entity_id=target.id,
        before_data=before_data,
        after_data=_audit_snapshot(target),
    )
    db.commit()

    return jsonify({"user": serialize_user(target)}), 200
