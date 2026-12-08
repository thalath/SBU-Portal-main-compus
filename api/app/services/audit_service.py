"""Append-only audit logging and read-only query service for SBU Academic Portal."""

from __future__ import annotations

from datetime import datetime
import math
from typing import Any
import unicodedata
from uuid import UUID

from flask import has_request_context, request
from sqlalchemy import String, and_, cast, func, or_, select
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.grading import Enrollment, Grade
from app.models.user import User


class AuditLogError(Exception):
    """Domain error carrying an HTTP status code and machine-readable code."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def get_client_ip() -> str | None:
    """Extract the originating client IP address from the active Flask request."""
    if not has_request_context():
        return None
    forwarded = request.headers.get("X-Forwarded-For", "").strip()
    if forwarded:
        first_ip = forwarded.split(",")[0].strip()
        return first_ip[:64] if first_ip else None
    remote = (request.remote_addr or "").strip()
    return remote[:64] if remote else None


def record(
    session: Session,
    *,
    campus_id: UUID | str,
    actor_user_id: UUID | str | None,
    actor_role: str,
    action: str,
    entity_type: str,
    entity_id: UUID | str | None = None,
    before_data: dict[str, Any] | None = None,
    after_data: dict[str, Any] | None = None,
    reason: str | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    """Append an immutable AuditLog entry within the caller's database transaction."""
    resolved_ip = ip_address if ip_address is not None else get_client_ip()
    entry = AuditLog(
        campus_id=UUID(str(campus_id)),
        actor_user_id=UUID(str(actor_user_id)) if actor_user_id is not None else None,
        actor_role=actor_role,
        action=action,
        entity_type=entity_type,
        entity_id=UUID(str(entity_id)) if entity_id is not None else None,
        before_data=before_data,
        after_data=after_data,
        reason=reason,
        ip_address=resolved_ip[:64] if resolved_ip else None,
    )
    session.add(entry)
    session.flush()
    return entry


def serialize_audit_log(entry: AuditLog, actor: User | None) -> dict[str, Any]:
    """Serialize an AuditLog row with its optional actor summary."""
    return {
        "id": str(entry.id),
        "campus_id": str(entry.campus_id),
        "actor_user_id": str(entry.actor_user_id) if entry.actor_user_id is not None else None,
        "actor_role": entry.actor_role,
        "actor": (
            {
                "id": str(actor.id),
                "email": actor.email,
                "role": actor.role,
                "full_name_kh": actor.full_name_kh,
                "full_name_en": actor.full_name_en,
            }
            if actor is not None
            else None
        ),
        "action": entry.action,
        "entity_type": entry.entity_type,
        "entity_id": str(entry.entity_id) if entry.entity_id is not None else None,
        "before_data": entry.before_data,
        "after_data": entry.after_data,
        "reason": entry.reason,
        "ip_address": entry.ip_address,
        "created_at": entry.created_at.isoformat(),
    }


def list_audit_logs(
    db: Session,
    *,
    campus_id: UUID,
    page: int = 1,
    page_size: int = 25,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    actor_user_id: UUID | None = None,
    action: str | None = None,
    entity_type: str | None = None,
    student_id: UUID | None = None,
    q: str | None = None,
) -> dict[str, Any]:
    """Return campus-scoped, paginated, read-only audit log entries."""
    if date_from is not None and date_to is not None and date_to < date_from:
        raise AuditLogError(
            "invalid_date_range",
            "Query parameter 'to' must be on or after 'from'.",
            422,
        )

    filters: list[Any] = [AuditLog.campus_id == campus_id]

    if date_from is not None:
        filters.append(AuditLog.created_at >= date_from)
    if date_to is not None:
        filters.append(AuditLog.created_at <= date_to)
    if actor_user_id is not None:
        filters.append(AuditLog.actor_user_id == actor_user_id)
    if action is not None:
        normalized_action = action.strip().upper()
        if normalized_action:
            filters.append(AuditLog.action == normalized_action)
    if entity_type is not None:
        normalized_entity_type = entity_type.strip().lower()
        if normalized_entity_type:
            filters.append(func.lower(AuditLog.entity_type) == normalized_entity_type)

    if student_id is not None:
        student_id_str = str(student_id)
        enrollment_ids_subq = select(Enrollment.id).where(
            Enrollment.campus_id == campus_id,
            Enrollment.student_id == student_id,
        )
        grade_ids_subq = (
            select(Grade.id)
            .join(Enrollment, Enrollment.id == Grade.enrollment_id)
            .where(
                Grade.campus_id == campus_id,
                Enrollment.student_id == student_id,
            )
        )
        filters.append(
            or_(
                and_(
                    func.lower(AuditLog.entity_type) == "student",
                    AuditLog.entity_id == student_id,
                ),
                and_(
                    func.lower(AuditLog.entity_type) == "enrollment",
                    AuditLog.entity_id.in_(enrollment_ids_subq),
                ),
                and_(
                    func.lower(AuditLog.entity_type) == "grade",
                    AuditLog.entity_id.in_(grade_ids_subq),
                ),
                AuditLog.before_data["student_id"].astext == student_id_str,
                AuditLog.after_data["student_id"].astext == student_id_str,
            )
        )

    if q is not None:
        normalized_q = unicodedata.normalize("NFC", q.strip())
        if normalized_q:
            pattern = f"%{normalized_q}%"
            filters.append(
                or_(
                    AuditLog.reason.ilike(pattern),
                    AuditLog.action.ilike(pattern),
                    AuditLog.entity_type.ilike(pattern),
                    cast(AuditLog.entity_id, String).ilike(pattern),
                    User.email.ilike(pattern),
                    User.full_name_en.ilike(pattern),
                    User.full_name_kh.ilike(pattern),
                )
            )

    total = int(
        db.scalar(
            select(func.count(AuditLog.id))
            .select_from(AuditLog)
            .outerjoin(User, User.id == AuditLog.actor_user_id)
            .where(*filters)
        )
        or 0
    )
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    rows = db.execute(
        select(AuditLog, User)
        .outerjoin(User, User.id == AuditLog.actor_user_id)
        .where(*filters)
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return {
        "items": [serialize_audit_log(entry, actor) for entry, actor in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }
