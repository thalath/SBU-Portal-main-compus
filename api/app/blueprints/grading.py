"""Grading workflow, section listing, override, and published academic summary API endpoints."""

from __future__ import annotations

from decimal import Decimal
from typing import Any
from uuid import UUID

from flask import Blueprint, Response, jsonify, request
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import get_db_session
from app.models.academic import Faculty, Major
from app.models.grading import Grade
from app.models.student import Student
from app.schemas.auth import format_validation_error
from app.schemas.grading import (
    BulkDraftGradesRequest,
    GradeOverrideRequest,
    ReturnGradesRequest,
)
from app.security.rbac import get_current_campus_id, get_current_user, require_role
from app.services.gpa_service import (
    ONE_DECIMAL,
    compute_student_academic_summary,
    format_decimal,
)
from app.services.grading_service import (
    GradingError,
    get_section_grade_sheet,
    list_sections_for_actor,
    override_locked_grade,
    publish_and_lock_section_grades,
    return_section_grades,
    save_draft_grades,
    submit_section_grades,
)

grading_bp = Blueprint("grading", __name__, url_prefix="/api/v1")

VALID_GRADE_STATUSES = frozenset({"DRAFT", "SUBMITTED", "PUBLISHED_LOCKED"})


@grading_bp.errorhandler(GradingError)
def _handle_grading_error(exc: GradingError) -> tuple[Response, int]:
    get_db_session().rollback()
    return jsonify({"error": exc.code, "message": exc.message}), exc.status_code


def _parse_path_uuid(raw_value: str, *, error_code: str, message: str) -> UUID:
    try:
        return UUID(raw_value)
    except ValueError as exc:
        raise GradingError(error_code, message, 404) from exc


def _parse_section_filters() -> tuple[str | None, UUID | None]:
    raw_status = request.args.get("grade_status", "").strip().upper()
    grade_status: str | None = None
    if raw_status:
        if raw_status not in VALID_GRADE_STATUSES:
            raise GradingError(
                "invalid_grade_status",
                "grade_status must be one of DRAFT, SUBMITTED, or PUBLISHED_LOCKED.",
                422,
            )
        grade_status = raw_status

    raw_semester = request.args.get("semester_id", "").strip()
    semester_id: UUID | None = None
    if raw_semester:
        try:
            semester_id = UUID(raw_semester)
        except ValueError as exc:
            raise GradingError(
                "invalid_semester_id",
                "semester_id must be a valid UUID.",
                422,
            ) from exc

    return grade_status, semester_id


def _serialize_grade(grade: Grade) -> dict[str, Any]:
    return {
        "id": str(grade.id),
        "enrollment_id": str(grade.enrollment_id),
        "letter_grade": grade.letter_grade,
        "grade_points": (
            format_decimal(Decimal(grade.grade_points), ONE_DECIMAL)
            if grade.grade_points is not None
            else None
        ),
        "is_published": grade.is_published,
        "submitted_at": grade.submitted_at.isoformat() if grade.submitted_at else None,
        "locked_at": grade.locked_at.isoformat() if grade.locked_at else None,
        "updated_at": grade.updated_at.isoformat(),
    }


def _serialize_student_summary_profile(
    student: Student,
    faculty: Faculty,
    major: Major,
) -> dict[str, Any]:
    return {
        "id": str(student.id),
        "student_code": student.student_code,
        "full_name_kh": student.full_name_kh,
        "full_name_en": student.full_name_en,
        "student_type": student.student_type,
        "monastic_title_kh": student.monastic_title_kh,
        "monastic_title_en": student.monastic_title_en,
        "pagoda_name_kh": student.pagoda_name_kh,
        "pagoda_name_en": student.pagoda_name_en,
        "degree_level": student.degree_level,
        "generation": student.generation,
        "study_shift": student.study_shift,
        "foundation_year_status": student.foundation_year_status,
        "enrollment_status": student.enrollment_status,
        "faculty": {
            "id": str(faculty.id),
            "code": faculty.code,
            "name_kh": faculty.name_kh,
            "name_en": faculty.name_en,
        },
        "major": {
            "id": str(major.id),
            "code": major.code,
            "name_kh": major.name_kh,
            "name_en": major.name_en,
        },
    }


def _load_student_academic_payload(
    session: Session,
    *,
    campus_id: UUID,
    student_id: UUID | None = None,
    user_id: UUID | None = None,
) -> dict[str, Any]:
    stmt = (
        select(Student, Faculty, Major)
        .join(Faculty, Faculty.id == Student.faculty_id)
        .join(Major, Major.id == Student.major_id)
        .where(Student.campus_id == campus_id)
    )
    if student_id is not None:
        stmt = stmt.where(Student.id == student_id)
    elif user_id is not None:
        stmt = stmt.where(Student.user_id == user_id)
    else:
        raise GradingError("student_not_found", "Student profile not found.", 404)

    row = session.execute(stmt).first()
    if row is None:
        raise GradingError("student_not_found", "Student profile not found.", 404)

    student, faculty, major = row[0], row[1], row[2]
    summary = compute_student_academic_summary(
        session,
        campus_id=campus_id,
        student_id=student.id,
    )
    return {
        "student": _serialize_student_summary_profile(student, faculty, major),
        "summary": summary.to_dict(),
    }


@grading_bp.get("/instructor/me/sections")
@require_role("INSTRUCTOR")
def list_instructor_sections() -> tuple[Response, int]:
    grade_status, semester_id = _parse_section_filters()
    db = get_db_session()
    items = list_sections_for_actor(
        db,
        campus_id=get_current_campus_id(),
        actor=get_current_user(),
        grade_status=grade_status,
        semester_id=semester_id,
    )
    return jsonify({"items": items, "total": len(items)}), 200


@grading_bp.get("/admin/sections")
@require_role("ADMIN")
def list_admin_sections() -> tuple[Response, int]:
    grade_status, semester_id = _parse_section_filters()
    db = get_db_session()
    items = list_sections_for_actor(
        db,
        campus_id=get_current_campus_id(),
        actor=get_current_user(),
        grade_status=grade_status,
        semester_id=semester_id,
    )
    return jsonify({"items": items, "total": len(items)}), 200


@grading_bp.get("/sections/<section_id>/grades")
@require_role("ADMIN", "INSTRUCTOR")
def get_grades_for_section(section_id: str) -> tuple[Response, int]:
    parsed_id = _parse_path_uuid(
        section_id,
        error_code="section_not_found",
        message="Section not found.",
    )
    db = get_db_session()
    payload = get_section_grade_sheet(
        db,
        campus_id=get_current_campus_id(),
        section_id=parsed_id,
        actor=get_current_user(),
    )
    return jsonify(payload), 200


@grading_bp.put("/sections/<section_id>/grades")
@require_role("ADMIN", "INSTRUCTOR")
def put_draft_grades(section_id: str) -> tuple[Response, int]:
    parsed_id = _parse_path_uuid(
        section_id,
        error_code="section_not_found",
        message="Section not found.",
    )
    raw_body = request.get_json(silent=True)
    try:
        body = BulkDraftGradesRequest.model_validate(raw_body if isinstance(raw_body, dict) else {})
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    db = get_db_session()
    payload = save_draft_grades(
        db,
        campus_id=get_current_campus_id(),
        section_id=parsed_id,
        actor=get_current_user(),
        entries=[(entry.enrollment_id, entry.letter_grade) for entry in body.grades],
    )
    db.commit()
    return jsonify(payload), 200


@grading_bp.post("/sections/<section_id>/grades/submit")
@require_role("ADMIN", "INSTRUCTOR")
def submit_grades(section_id: str) -> tuple[Response, int]:
    parsed_id = _parse_path_uuid(
        section_id,
        error_code="section_not_found",
        message="Section not found.",
    )
    db = get_db_session()
    payload = submit_section_grades(
        db,
        campus_id=get_current_campus_id(),
        section_id=parsed_id,
        actor=get_current_user(),
    )
    db.commit()
    return jsonify(payload), 200


@grading_bp.post("/sections/<section_id>/grades/return")
@require_role("ADMIN")
def return_grades(section_id: str) -> tuple[Response, int]:
    parsed_id = _parse_path_uuid(
        section_id,
        error_code="section_not_found",
        message="Section not found.",
    )
    raw_body = request.get_json(silent=True)
    if raw_body is None:
        raw_body = {}
    elif not isinstance(raw_body, dict):
        return (
            jsonify({"error": "validation_error", "message": "Request body must be a JSON object."}),
            422,
        )

    try:
        body = ReturnGradesRequest.model_validate(raw_body)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    db = get_db_session()
    payload = return_section_grades(
        db,
        campus_id=get_current_campus_id(),
        section_id=parsed_id,
        actor=get_current_user(),
        comment=body.comment,
    )
    db.commit()
    return jsonify(payload), 200


@grading_bp.post("/sections/<section_id>/grades/publish-lock")
@require_role("ADMIN")
def publish_lock_grades(section_id: str) -> tuple[Response, int]:
    parsed_id = _parse_path_uuid(
        section_id,
        error_code="section_not_found",
        message="Section not found.",
    )
    db = get_db_session()
    payload = publish_and_lock_section_grades(
        db,
        campus_id=get_current_campus_id(),
        section_id=parsed_id,
        actor=get_current_user(),
    )
    db.commit()
    return jsonify(payload), 200


@grading_bp.post("/grades/<grade_id>/override")
@require_role("ADMIN")
def override_grade(grade_id: str) -> tuple[Response, int]:
    parsed_id = _parse_path_uuid(
        grade_id,
        error_code="grade_not_found",
        message="Grade not found.",
    )
    raw_body = request.get_json(silent=True)
    try:
        body = GradeOverrideRequest.model_validate(raw_body if isinstance(raw_body, dict) else {})
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    db = get_db_session()
    updated = override_locked_grade(
        db,
        campus_id=get_current_campus_id(),
        grade_id=parsed_id,
        actor=get_current_user(),
        new_letter_grade=body.letter_grade,
        reason=body.reason,
    )
    db.commit()
    return jsonify({"grade": _serialize_grade(updated)}), 200


@grading_bp.get("/student/me/grades")
@require_role("STUDENT")
def get_my_published_grades() -> tuple[Response, int]:
    db = get_db_session()
    payload = _load_student_academic_payload(
        db,
        campus_id=get_current_campus_id(),
        user_id=get_current_user().id,
    )
    return jsonify(payload), 200


@grading_bp.get("/students/<student_id>/academic-summary")
@require_role("ADMIN")
def get_student_academic_summary(student_id: str) -> tuple[Response, int]:
    parsed_id = _parse_path_uuid(
        student_id,
        error_code="student_not_found",
        message="Student profile not found.",
    )
    db = get_db_session()
    payload = _load_student_academic_payload(
        db,
        campus_id=get_current_campus_id(),
        student_id=parsed_id,
    )
    return jsonify(payload), 200
