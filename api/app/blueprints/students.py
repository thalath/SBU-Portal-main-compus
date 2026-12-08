"""Student directory, Monastic/Lay profile CRUD, and student self-profile endpoints."""

from __future__ import annotations

from uuid import UUID

from flask import Blueprint, Response, jsonify, request
from pydantic import ValidationError

from app import get_db_session
from app.schemas.auth import format_validation_error
from app.schemas.students import (
    CreateStudentRequest,
    UpdateStudentRequest,
    VALID_DEGREE_LEVELS,
    VALID_ENROLLMENT_STATUSES,
    VALID_FOUNDATION_STATUSES,
    VALID_STUDENT_TYPES,
    VALID_STUDY_SHIFTS,
)
from app.security.rbac import get_current_campus_id, get_current_user, require_role
from app.services import student_service
from app.services.student_service import StudentError

students_bp = Blueprint("students", __name__, url_prefix="/api/v1")

DEFAULT_PAGE = 1
DEFAULT_PAGE_SIZE = 25
MAX_PAGE_SIZE = 100


@students_bp.errorhandler(StudentError)
def _handle_student_error(exc: StudentError) -> tuple[Response, int]:
    get_db_session().rollback()
    return jsonify({"error": exc.code, "message": exc.message}), exc.status_code


def _parse_path_uuid(raw_id: str) -> UUID:
    try:
        return UUID(raw_id)
    except ValueError as exc:
        raise StudentError("student_not_found", "Student profile not found.", 404) from exc


def _parse_uuid_query(param_name: str) -> UUID | None:
    raw = request.args.get(param_name, "").strip()
    if not raw:
        return None
    try:
        return UUID(raw)
    except ValueError as exc:
        raise StudentError(
            f"invalid_{param_name}",
            f"{param_name} must be a valid UUID.",
            422,
        ) from exc


def _parse_enum_query(param_name: str, allowed: frozenset[str]) -> str | None:
    raw = request.args.get(param_name, "").strip().upper()
    if not raw:
        return None
    if raw not in allowed:
        raise StudentError(
            f"invalid_{param_name}",
            f"{param_name} must be one of {', '.join(sorted(allowed))}.",
            422,
        )
    return raw


def _parse_positive_int_query(
    param_name: str,
    *,
    default: int | None = None,
    max_value: int | None = None,
) -> int | None:
    raw = request.args.get(param_name, "").strip()
    if not raw:
        return default
    try:
        val = int(raw)
    except ValueError as exc:
        raise StudentError(
            f"invalid_{param_name}",
            f"{param_name} must be a positive integer.",
            422,
        ) from exc
    if val <= 0:
        raise StudentError(
            f"invalid_{param_name}",
            f"{param_name} must be greater than 0.",
            422,
        )
    if max_value is not None and val > max_value:
        raise StudentError(
            f"invalid_{param_name}",
            f"{param_name} must be at most {max_value}.",
            422,
        )
    return val


@students_bp.get("/students")
@require_role("ADMIN")
def list_students() -> tuple[Response, int]:
    page = _parse_positive_int_query("page", default=DEFAULT_PAGE)
    page_size = _parse_positive_int_query(
        "page_size",
        default=DEFAULT_PAGE_SIZE,
        max_value=MAX_PAGE_SIZE,
    )
    assert page is not None and page_size is not None

    faculty_id = _parse_uuid_query("faculty_id")
    major_id = _parse_uuid_query("major_id")
    degree_level = _parse_enum_query("degree_level", VALID_DEGREE_LEVELS)
    generation = _parse_positive_int_query("generation", default=None)
    student_type = _parse_enum_query("student_type", VALID_STUDENT_TYPES)
    foundation_year_status = _parse_enum_query(
        "foundation_year_status",
        VALID_FOUNDATION_STATUSES,
    )
    study_shift = _parse_enum_query("study_shift", VALID_STUDY_SHIFTS)
    enrollment_status = _parse_enum_query("enrollment_status", VALID_ENROLLMENT_STATUSES)
    q = request.args.get("q", "").strip() or None

    payload = student_service.list_students(
        get_db_session(),
        campus_id=get_current_campus_id(),
        page=page,
        page_size=page_size,
        q=q,
        faculty_id=faculty_id,
        major_id=major_id,
        degree_level=degree_level,
        generation=generation,
        student_type=student_type,
        foundation_year_status=foundation_year_status,
        study_shift=study_shift,
        enrollment_status=enrollment_status,
    )
    return jsonify(payload), 200


@students_bp.post("/students")
@require_role("ADMIN")
def create_student() -> tuple[Response, int]:
    raw_body = request.get_json(silent=True)
    try:
        body = CreateStudentRequest.model_validate(raw_body if isinstance(raw_body, dict) else {})
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    student = student_service.create_student(
        get_db_session(),
        campus_id=get_current_campus_id(),
        actor=get_current_user(),
        body=body,
    )
    return jsonify({"student": student}), 201


@students_bp.get("/students/<student_id>")
@require_role("ADMIN")
def get_student(student_id: str) -> tuple[Response, int]:
    target_id = _parse_path_uuid(student_id)
    student = student_service.get_student_by_id(
        get_db_session(),
        campus_id=get_current_campus_id(),
        student_id=target_id,
    )
    return jsonify({"student": student}), 200


@students_bp.patch("/students/<student_id>")
@require_role("ADMIN")
def update_student(student_id: str) -> tuple[Response, int]:
    target_id = _parse_path_uuid(student_id)
    raw_body = request.get_json(silent=True)
    try:
        body = UpdateStudentRequest.model_validate(raw_body if isinstance(raw_body, dict) else {})
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    student = student_service.update_student(
        get_db_session(),
        campus_id=get_current_campus_id(),
        actor=get_current_user(),
        student_id=target_id,
        body=body,
    )
    return jsonify({"student": student}), 200


@students_bp.get("/student/me/profile")
@require_role("STUDENT")
def get_my_student_profile() -> tuple[Response, int]:
    student = student_service.get_student_by_user_id(
        get_db_session(),
        campus_id=get_current_campus_id(),
        user_id=get_current_user().id,
    )
    return jsonify({"student": student}), 200
