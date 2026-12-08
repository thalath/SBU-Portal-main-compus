"""Append-only audit logging service for sensitive SBU Academic Portal mutations."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from flask import has_request_context, request
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog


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
