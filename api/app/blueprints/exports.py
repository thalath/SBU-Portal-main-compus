"""UTF-8 BOM CSV export HTTP endpoints (/api/v1/exports/*)."""

from __future__ import annotations

from uuid import UUID

from flask import Blueprint, Response, jsonify, request

from app import get_db_session
from app.schemas.students import (
    VALID_DEGREE_LEVELS,
    VALID_ENROLLMENT_STATUSES,
    VALID_FOUNDATION_STATUSES,
    VALID_STUDENT_TYPES,
    VALID_STUDY_SHIFTS,
)
from app.security.rbac import get_current_campus_id, get_current_user, require_role
from app.services import export_service
from app.services.export_service import ExportError

exports_bp = Blueprint("exports", __name__, url_prefix="/api/v1/exports")


@exports_bp.errorhandler(ExportError)
def _handle_export_error(exc: ExportError) -> tuple[Response, int]:
    get_db_session().rollback()
    return jsonify({"error": exc.code, "message": exc.message}), exc.status_code


def _csv_attachment(filename: str, csv_bytes: bytes) -> Response:
    return Response(
        csv_bytes,
        status=200,
        mimetype="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


def _parse_section_uuid(raw_id: str) -> UUID:
    try:
        return UUID(raw_id)
    except ValueError as exc:
        raise ExportError("section_not_found", "Section not found.", 404) from exc


def _parse_uuid_query(param_name: str) -> UUID | None:
    raw = request.args.get(param_name, "").strip()
    if not raw:
        return None
    try:
        return UUID(raw)
    except ValueError as exc:
        raise ExportError(
            f"invalid_{param_name}",
            f"{param_name} must be a valid UUID.",
            422,
        ) from exc


def _parse_enum_query(param_name: str, allowed: frozenset[str]) -> str | None:
    raw = request.args.get(param_name, "").strip().upper()
    if not raw:
        return None
    if raw not in allowed:
        raise ExportError(
            f"invalid_{param_name}",
            f"{param_name} must be one of {', '.join(sorted(allowed))}.",
            422,
        )
    return raw


def _parse_positive_int_query(param_name: str) -> int | None:
    raw = request.args.get(param_name, "").strip()
    if not raw:
        return None
    try:
        val = int(raw)
    except ValueError as exc:
        raise ExportError(
            f"invalid_{param_name}",
            f"{param_name} must be a positive integer.",
            422,
        ) from exc
    if val <= 0:
        raise ExportError(
            f"invalid_{param_name}",
            f"{param_name} must be greater than 0.",
            422,
        )
    return val


@exports_bp.get("/students.csv")
@require_role("ADMIN")
def export_students_csv() -> Response:
    filename, csv_bytes = export_service.export_students_csv(
        get_db_session(),
        campus_id=get_current_campus_id(),
        q=request.args.get("q"),
        faculty_id=_parse_uuid_query("faculty_id"),
        major_id=_parse_uuid_query("major_id"),
        degree_level=_parse_enum_query("degree_level", VALID_DEGREE_LEVELS),
        generation=_parse_positive_int_query("generation"),
        student_type=_parse_enum_query("student_type", VALID_STUDENT_TYPES),
        foundation_year_status=_parse_enum_query(
            "foundation_year_status", VALID_FOUNDATION_STATUSES
        ),
        study_shift=_parse_enum_query("study_shift", VALID_STUDY_SHIFTS),
        enrollment_status=_parse_enum_query(
            "enrollment_status", VALID_ENROLLMENT_STATUSES
        ),
    )
    return _csv_attachment(filename, csv_bytes)


@exports_bp.get("/sections/<section_id>/roster.csv")
@require_role("ADMIN", "INSTRUCTOR")
def export_section_roster_csv(section_id: str) -> Response:
    parsed_id = _parse_section_uuid(section_id)
    include_dropped = request.args.get("include_dropped", "").strip().lower() in {
        "1",
        "true",
        "yes",
    }
    filename, csv_bytes = export_service.export_section_roster_csv(
        get_db_session(),
        campus_id=get_current_campus_id(),
        actor=get_current_user(),
        section_id=parsed_id,
        include_dropped=include_dropped,
    )
    return _csv_attachment(filename, csv_bytes)


@exports_bp.get("/sections/<section_id>/grades.csv")
@require_role("ADMIN", "INSTRUCTOR")
def export_section_grades_csv(section_id: str) -> Response:
    parsed_id = _parse_section_uuid(section_id)
    filename, csv_bytes = export_service.export_section_grades_csv(
        get_db_session(),
        campus_id=get_current_campus_id(),
        actor=get_current_user(),
        section_id=parsed_id,
    )
    return _csv_attachment(filename, csv_bytes)
