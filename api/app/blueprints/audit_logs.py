"""Read-only Admin Audit Log Viewer HTTP API endpoint (/api/v1/audit-logs)."""

from __future__ import annotations

from datetime import date, datetime, timezone
from uuid import UUID

from flask import Blueprint, Response, jsonify, request

from app import get_db_session
from app.security.rbac import get_current_campus_id, require_role
from app.services import audit_service
from app.services.audit_service import AuditLogError

audit_logs_bp = Blueprint("audit_logs", __name__, url_prefix="/api/v1/audit-logs")

DEFAULT_PAGE = 1
DEFAULT_PAGE_SIZE = 25
MAX_PAGE_SIZE = 100


@audit_logs_bp.errorhandler(AuditLogError)
def _handle_audit_log_error(exc: AuditLogError) -> tuple[Response, int]:
    get_db_session().rollback()
    return jsonify({"error": exc.code, "message": exc.message}), exc.status_code


def _parse_positive_int_query(
    param_name: str,
    *,
    default: int,
    max_value: int | None = None,
) -> int:
    raw = request.args.get(param_name, "").strip()
    if not raw:
        return default
    try:
        val = int(raw)
    except ValueError as exc:
        raise AuditLogError(
            f"invalid_{param_name}",
            f"{param_name} must be a positive integer.",
            422,
        ) from exc
    if val <= 0:
        raise AuditLogError(
            f"invalid_{param_name}",
            f"{param_name} must be greater than 0.",
            422,
        )
    if max_value is not None and val > max_value:
        raise AuditLogError(
            f"invalid_{param_name}",
            f"{param_name} must be at most {max_value}.",
            422,
        )
    return val


def _parse_uuid_query(param_name: str) -> UUID | None:
    raw = request.args.get(param_name, "").strip()
    if not raw:
        return None
    try:
        return UUID(raw)
    except ValueError as exc:
        raise AuditLogError(
            f"invalid_{param_name}",
            f"{param_name} must be a valid UUID.",
            422,
        ) from exc


def _parse_iso_datetime_query(
    param_name: str,
    *,
    end_of_day: bool = False,
) -> datetime | None:
    raw = request.args.get(param_name, "").strip()
    if not raw:
        return None

    if len(raw) == 10 and raw[4] == "-" and raw[7] == "-":
        try:
            parsed_date = date.fromisoformat(raw)
        except ValueError as exc:
            raise AuditLogError(
                f"invalid_{param_name}",
                f"Query parameter '{param_name}' must be an ISO date (YYYY-MM-DD) or ISO timestamp.",
                422,
            ) from exc
        if end_of_day:
            return datetime(
                parsed_date.year,
                parsed_date.month,
                parsed_date.day,
                23,
                59,
                59,
                999999,
                tzinfo=timezone.utc,
            )
        return datetime(
            parsed_date.year,
            parsed_date.month,
            parsed_date.day,
            0,
            0,
            0,
            tzinfo=timezone.utc,
        )

    try:
        parsed_dt = datetime.fromisoformat(raw)
    except ValueError as exc:
        raise AuditLogError(
            f"invalid_{param_name}",
            f"Query parameter '{param_name}' must be an ISO date (YYYY-MM-DD) or ISO timestamp.",
            422,
        ) from exc

    if parsed_dt.tzinfo is None:
        return parsed_dt.replace(tzinfo=timezone.utc)
    return parsed_dt


@audit_logs_bp.get("")
@require_role("ADMIN")
def list_audit_logs() -> tuple[Response, int]:
    """Return paginated, campus-scoped audit log entries (strictly read-only)."""
    page = _parse_positive_int_query("page", default=DEFAULT_PAGE)
    page_size = _parse_positive_int_query(
        "page_size",
        default=DEFAULT_PAGE_SIZE,
        max_value=MAX_PAGE_SIZE,
    )
    date_from = _parse_iso_datetime_query("from", end_of_day=False)
    date_to = _parse_iso_datetime_query("to", end_of_day=True)
    actor_user_id = _parse_uuid_query("actor_user_id")
    student_id = _parse_uuid_query("student_id")

    action = request.args.get("action", "").strip() or None
    entity_type = request.args.get("entity_type", "").strip() or None
    q = request.args.get("q", "").strip() or None

    payload = audit_service.list_audit_logs(
        get_db_session(),
        campus_id=get_current_campus_id(),
        page=page,
        page_size=page_size,
        date_from=date_from,
        date_to=date_to,
        actor_user_id=actor_user_id,
        action=action,
        entity_type=entity_type,
        student_id=student_id,
        q=q,
    )
    return jsonify(payload), 200
