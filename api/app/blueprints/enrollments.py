"""Registrar-managed enrollments and section roster endpoints."""

from __future__ import annotations

from uuid import UUID

from flask import Blueprint, Response, jsonify, request
from pydantic import ValidationError

from app import get_db_session
from app.schemas.auth import format_validation_error
from app.schemas.enrollments import (
    CreateEnrollmentRequest,
    UpdateEnrollmentRequest,
    VALID_ENROLLMENT_FILTER_STATUSES,
)
from app.security.rbac import get_current_campus_id, get_current_user, require_role
from app.services import enrollment_service
from app.services.enrollment_service import EnrollmentError

enrollments_bp = Blueprint("enrollments", __name__, url_prefix="/api/v1")

DEFAULT_PAGE = 1
DEFAULT_PAGE_SIZE = 25
MAX_PAGE_SIZE = 100


@enrollments_bp.errorhandler(EnrollmentError)
def _handle_enrollment_error(exc: EnrollmentError) -> tuple[Response, int]:
    get_db_session().rollback()
    body = {"error": exc.code, "message": exc.message, **exc.extra}
    return jsonify(body), exc.status_code


def _parse_path_uuid(raw_id: str, *, error_code: str, message: str) -> UUID:
    try:
        return UUID(raw_id)
    except ValueError as exc:
        raise EnrollmentError(error_code, message, 404) from exc


def _parse_uuid_query(param_name: str) -> UUID | None:
    raw = request.args.get(param_name, "").strip()
    if not raw:
        return None
    try:
        return UUID(raw)
    except ValueError as exc:
        raise EnrollmentError(
            f"invalid_{param_name}",
            f"{param_name} must be a valid UUID.",
            422,
        ) from exc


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
        raise EnrollmentError(
            f"invalid_{param_name}",
            f"{param_name} must be a positive integer.",
            422,
        ) from exc
    if val <= 0:
        raise EnrollmentError(
            f"invalid_{param_name}",
            f"{param_name} must be greater than 0.",
            422,
        )
    if max_value is not None and val > max_value:
        raise EnrollmentError(
            f"invalid_{param_name}",
            f"{param_name} must be at most {max_value}.",
            422,
        )
    return val


@enrollments_bp.get("/enrollments")
@require_role("ADMIN")
def list_enrollments() -> tuple[Response, int]:
    page = _parse_positive_int_query("page", default=DEFAULT_PAGE)
    page_size = _parse_positive_int_query(
        "page_size",
        default=DEFAULT_PAGE_SIZE,
        max_value=MAX_PAGE_SIZE,
    )
    section_id = _parse_uuid_query("section_id")
    student_id = _parse_uuid_query("student_id")
    semester_id = _parse_uuid_query("semester_id")

    raw_status = request.args.get("status", "").strip().upper()
    status_filter: str | None = None
    if raw_status:
        if raw_status not in VALID_ENROLLMENT_FILTER_STATUSES:
            raise EnrollmentError(
                "invalid_status",
                "status must be one of ENROLLED, DROPPED, WITHDRAWN, or COMPLETED.",
                422,
            )
        status_filter = raw_status

    payload = enrollment_service.list_enrollments(
        get_db_session(),
        campus_id=get_current_campus_id(),
        page=page,
        page_size=page_size,
        section_id=section_id,
        student_id=student_id,
        semester_id=semester_id,
        status=status_filter,
    )
    return jsonify(payload), 200


@enrollments_bp.post("/enrollments")
@require_role("ADMIN")
def create_enrollment() -> tuple[Response, int]:
    raw_body = request.get_json(silent=True)
    try:
        body = CreateEnrollmentRequest.model_validate(
            raw_body if isinstance(raw_body, dict) else {}
        )
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    result = enrollment_service.create_enrollment(
        get_db_session(),
        campus_id=get_current_campus_id(),
        actor=get_current_user(),
        body=body,
    )
    return jsonify(result), 201


@enrollments_bp.patch("/enrollments/<enrollment_id>")
@require_role("ADMIN")
def update_enrollment(enrollment_id: str) -> tuple[Response, int]:
    target_id = _parse_path_uuid(
        enrollment_id,
        error_code="enrollment_not_found",
        message="Enrollment not found.",
    )
    raw_body = request.get_json(silent=True)
    try:
        body = UpdateEnrollmentRequest.model_validate(
            raw_body if isinstance(raw_body, dict) else {}
        )
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    enrollment = enrollment_service.update_enrollment(
        get_db_session(),
        campus_id=get_current_campus_id(),
        actor=get_current_user(),
        enrollment_id=target_id,
        body=body,
    )
    return jsonify({"enrollment": enrollment}), 200


@enrollments_bp.get("/sections/<section_id>/roster")
@require_role("ADMIN", "INSTRUCTOR")
def get_section_roster(section_id: str) -> tuple[Response, int]:
    target_id = _parse_path_uuid(
        section_id,
        error_code="section_not_found",
        message="Section not found.",
    )
    raw_include = request.args.get("include_dropped", "").strip().lower()
    if raw_include in ("", "false"):
        include_dropped = False
    elif raw_include == "true":
        include_dropped = True
    else:
        raise EnrollmentError(
            "invalid_include_dropped",
            "include_dropped must be 'true' or 'false'.",
            422,
        )

    payload = enrollment_service.get_section_roster(
        get_db_session(),
        campus_id=get_current_campus_id(),
        actor=get_current_user(),
        section_id=target_id,
        include_dropped=include_dropped,
    )
    return jsonify(payload), 200
