"""Academic catalog CRUD endpoints: Faculties, Majors, and Courses (campus-scoped)."""

from __future__ import annotations

from uuid import UUID

from flask import Blueprint, Response, jsonify, request
from pydantic import ValidationError
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError

from app import get_db_session
from app.models.academic import Course, Faculty, Major
from app.schemas.academic import (
    CreateCourseRequest,
    CreateFacultyRequest,
    CreateMajorRequest,
    CreateSectionRequest,
    CreateSemesterRequest,
    UpdateCourseRequest,
    UpdateFacultyRequest,
    UpdateMajorRequest,
    UpdateSectionRequest,
    UpdateSemesterRequest,
    VALID_SEMESTER_STATUSES,
    VALID_SHIFTS,
    serialize_course,
    serialize_faculty,
    serialize_major,
)
from app.schemas.auth import format_validation_error
from app.security.rbac import get_current_campus_id, require_auth, require_role
from app.services import academic_service
from app.services.academic_service import AcademicError

academic_bp = Blueprint("academic", __name__, url_prefix="/api/v1")

VALID_GRADE_STATUSES = frozenset({"DRAFT", "SUBMITTED", "PUBLISHED_LOCKED"})


@academic_bp.errorhandler(AcademicError)
def _handle_academic_error(exc: AcademicError) -> tuple[Response, int]:
    get_db_session().rollback()
    return jsonify({"error": exc.code, "message": exc.message}), exc.status_code


def _parse_path_uuid(raw_id: str) -> UUID | None:
    try:
        return UUID(raw_id)
    except ValueError:
        return None


def _parse_uuid_query(param_name: str) -> tuple[UUID | None, tuple[Response, int] | None]:
    raw = request.args.get(param_name, "").strip()
    if not raw:
        return None, None
    try:
        return UUID(raw), None
    except ValueError:
        return None, (
            jsonify(
                {
                    "error": f"invalid_{param_name}",
                    "message": f"{param_name} must be a valid UUID.",
                }
            ),
            422,
        )


def _parse_bool_query(param_name: str) -> tuple[bool | None, tuple[Response, int] | None]:
    raw = request.args.get(param_name, "").strip().lower()
    if not raw:
        return None, None
    if raw == "true":
        return True, None
    if raw == "false":
        return False, None
    return None, (
        jsonify(
            {
                "error": f"invalid_{param_name}",
                "message": f"{param_name} must be 'true' or 'false'.",
            }
        ),
        422,
    )


# ---------------------------------------------------------------------------
# Faculties: GET / POST / PATCH /api/v1/faculties
# ---------------------------------------------------------------------------


@academic_bp.get("/faculties")
@require_auth
def list_faculties() -> tuple[Response, int]:
    is_active, err = _parse_bool_query("is_active")
    if err is not None:
        return err

    db = get_db_session()
    campus_id = get_current_campus_id()

    stmt = select(Faculty).where(Faculty.campus_id == campus_id)
    if is_active is not None:
        stmt = stmt.where(Faculty.is_active.is_(is_active))

    search = request.args.get("q", "").strip()
    if search:
        pattern = f"%{search}%"
        stmt = stmt.where(
            or_(
                Faculty.code.ilike(pattern),
                Faculty.name_kh.ilike(pattern),
                Faculty.name_en.ilike(pattern),
            )
        )

    faculties = db.scalars(stmt.order_by(Faculty.code.asc())).all()
    return (
        jsonify(
            {
                "items": [serialize_faculty(f) for f in faculties],
                "total": len(faculties),
            }
        ),
        200,
    )


@academic_bp.post("/faculties")
@require_role("ADMIN")
def create_faculty() -> tuple[Response, int]:
    payload = request.get_json(silent=True) or {}
    try:
        body = CreateFacultyRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    db = get_db_session()
    campus_id = get_current_campus_id()

    existing = db.scalar(
        select(Faculty.id).where(
            Faculty.campus_id == campus_id,
            Faculty.code == body.code,
        )
    )
    if existing is not None:
        return (
            jsonify(
                {
                    "error": "faculty_code_exists",
                    "message": f"Faculty code '{body.code}' already exists in this campus.",
                }
            ),
            409,
        )

    faculty = Faculty(
        campus_id=campus_id,
        code=body.code,
        name_kh=body.name_kh,
        name_en=body.name_en,
        is_active=body.is_active,
    )
    db.add(faculty)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return (
            jsonify(
                {
                    "error": "faculty_code_exists",
                    "message": f"Faculty code '{body.code}' already exists in this campus.",
                }
            ),
            409,
        )

    return jsonify({"faculty": serialize_faculty(faculty)}), 201


@academic_bp.patch("/faculties/<faculty_id>")
@require_role("ADMIN")
def update_faculty(faculty_id: str) -> tuple[Response, int]:
    target_id = _parse_path_uuid(faculty_id)
    if target_id is None:
        return jsonify({"error": "faculty_not_found", "message": "Faculty not found."}), 404

    payload = request.get_json(silent=True) or {}
    try:
        body = UpdateFacultyRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    db = get_db_session()
    campus_id = get_current_campus_id()

    faculty = db.scalar(
        select(Faculty).where(
            Faculty.id == target_id,
            Faculty.campus_id == campus_id,
        )
    )
    if faculty is None:
        return jsonify({"error": "faculty_not_found", "message": "Faculty not found."}), 404

    if body.code is not None and body.code != faculty.code:
        duplicate = db.scalar(
            select(Faculty.id).where(
                Faculty.campus_id == campus_id,
                Faculty.code == body.code,
                Faculty.id != faculty.id,
            )
        )
        if duplicate is not None:
            return (
                jsonify(
                    {
                        "error": "faculty_code_exists",
                        "message": f"Faculty code '{body.code}' already exists in this campus.",
                    }
                ),
                409,
            )
        faculty.code = body.code

    if body.name_kh is not None:
        faculty.name_kh = body.name_kh
    if body.name_en is not None:
        faculty.name_en = body.name_en
    if body.is_active is not None:
        faculty.is_active = body.is_active

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return (
            jsonify(
                {
                    "error": "faculty_code_exists",
                    "message": f"Faculty code '{faculty.code}' already exists in this campus.",
                }
            ),
            409,
        )

    return jsonify({"faculty": serialize_faculty(faculty)}), 200


# ---------------------------------------------------------------------------
# Majors: GET / POST / PATCH /api/v1/majors
# ---------------------------------------------------------------------------


@academic_bp.get("/majors")
@require_auth
def list_majors() -> tuple[Response, int]:
    faculty_id, err = _parse_uuid_query("faculty_id")
    if err is not None:
        return err

    is_active, err = _parse_bool_query("is_active")
    if err is not None:
        return err

    db = get_db_session()
    campus_id = get_current_campus_id()

    stmt = (
        select(Major, Faculty)
        .join(Faculty, Faculty.id == Major.faculty_id)
        .where(
            Major.campus_id == campus_id,
            Faculty.campus_id == campus_id,
        )
    )
    if faculty_id is not None:
        stmt = stmt.where(Major.faculty_id == faculty_id)
    if is_active is not None:
        stmt = stmt.where(Major.is_active.is_(is_active))

    search = request.args.get("q", "").strip()
    if search:
        pattern = f"%{search}%"
        stmt = stmt.where(
            or_(
                Major.code.ilike(pattern),
                Major.name_kh.ilike(pattern),
                Major.name_en.ilike(pattern),
            )
        )

    rows = db.execute(stmt.order_by(Faculty.code.asc(), Major.code.asc())).all()
    return (
        jsonify(
            {
                "items": [serialize_major(major, faculty) for major, faculty in rows],
                "total": len(rows),
            }
        ),
        200,
    )


@academic_bp.post("/majors")
@require_role("ADMIN")
def create_major() -> tuple[Response, int]:
    payload = request.get_json(silent=True) or {}
    try:
        body = CreateMajorRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    db = get_db_session()
    campus_id = get_current_campus_id()

    faculty = db.scalar(
        select(Faculty).where(
            Faculty.id == body.faculty_id,
            Faculty.campus_id == campus_id,
        )
    )
    if faculty is None:
        return (
            jsonify(
                {
                    "error": "faculty_not_found",
                    "message": "Parent faculty not found in this campus.",
                }
            ),
            404,
        )

    existing = db.scalar(
        select(Major.id).where(
            Major.campus_id == campus_id,
            Major.code == body.code,
        )
    )
    if existing is not None:
        return (
            jsonify(
                {
                    "error": "major_code_exists",
                    "message": f"Major code '{body.code}' already exists in this campus.",
                }
            ),
            409,
        )

    major = Major(
        campus_id=campus_id,
        faculty_id=faculty.id,
        code=body.code,
        name_kh=body.name_kh,
        name_en=body.name_en,
        is_active=body.is_active,
    )
    db.add(major)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return (
            jsonify(
                {
                    "error": "major_code_exists",
                    "message": f"Major code '{body.code}' already exists in this campus.",
                }
            ),
            409,
        )

    return jsonify({"major": serialize_major(major, faculty)}), 201


@academic_bp.patch("/majors/<major_id>")
@require_role("ADMIN")
def update_major(major_id: str) -> tuple[Response, int]:
    target_id = _parse_path_uuid(major_id)
    if target_id is None:
        return jsonify({"error": "major_not_found", "message": "Major not found."}), 404

    payload = request.get_json(silent=True) or {}
    try:
        body = UpdateMajorRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    db = get_db_session()
    campus_id = get_current_campus_id()

    row = db.execute(
        select(Major, Faculty)
        .join(Faculty, Faculty.id == Major.faculty_id)
        .where(
            Major.id == target_id,
            Major.campus_id == campus_id,
        )
    ).first()
    if row is None:
        return jsonify({"error": "major_not_found", "message": "Major not found."}), 404

    major, faculty = row

    if body.faculty_id is not None and body.faculty_id != major.faculty_id:
        new_faculty = db.scalar(
            select(Faculty).where(
                Faculty.id == body.faculty_id,
                Faculty.campus_id == campus_id,
            )
        )
        if new_faculty is None:
            return (
                jsonify(
                    {
                        "error": "faculty_not_found",
                        "message": "Parent faculty not found in this campus.",
                    }
                ),
                404,
            )
        major.faculty_id = new_faculty.id
        faculty = new_faculty

    if body.code is not None and body.code != major.code:
        duplicate = db.scalar(
            select(Major.id).where(
                Major.campus_id == campus_id,
                Major.code == body.code,
                Major.id != major.id,
            )
        )
        if duplicate is not None:
            return (
                jsonify(
                    {
                        "error": "major_code_exists",
                        "message": f"Major code '{body.code}' already exists in this campus.",
                    }
                ),
                409,
            )
        major.code = body.code

    if body.name_kh is not None:
        major.name_kh = body.name_kh
    if body.name_en is not None:
        major.name_en = body.name_en
    if body.is_active is not None:
        major.is_active = body.is_active

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return (
            jsonify(
                {
                    "error": "major_code_exists",
                    "message": f"Major code '{major.code}' already exists in this campus.",
                }
            ),
            409,
        )

    return jsonify({"major": serialize_major(major, faculty)}), 200


# ---------------------------------------------------------------------------
# Courses: GET / POST / PATCH /api/v1/courses
# ---------------------------------------------------------------------------


@academic_bp.get("/courses")
@require_auth
def list_courses() -> tuple[Response, int]:
    major_id, err = _parse_uuid_query("major_id")
    if err is not None:
        return err

    faculty_id, err = _parse_uuid_query("faculty_id")
    if err is not None:
        return err

    is_active, err = _parse_bool_query("is_active")
    if err is not None:
        return err

    db = get_db_session()
    campus_id = get_current_campus_id()

    stmt = (
        select(Course, Major, Faculty)
        .join(Major, Major.id == Course.major_id)
        .join(Faculty, Faculty.id == Major.faculty_id)
        .where(
            Course.campus_id == campus_id,
            Major.campus_id == campus_id,
            Faculty.campus_id == campus_id,
        )
    )
    if major_id is not None:
        stmt = stmt.where(Course.major_id == major_id)
    if faculty_id is not None:
        stmt = stmt.where(Major.faculty_id == faculty_id)
    if is_active is not None:
        stmt = stmt.where(Course.is_active.is_(is_active))

    search = request.args.get("q", "").strip()
    if search:
        pattern = f"%{search}%"
        stmt = stmt.where(
            or_(
                Course.course_code.ilike(pattern),
                Course.title_kh.ilike(pattern),
                Course.title_en.ilike(pattern),
            )
        )

    rows = db.execute(stmt.order_by(Course.course_code.asc())).all()
    return (
        jsonify(
            {
                "items": [serialize_course(course, major, faculty) for course, major, faculty in rows],
                "total": len(rows),
            }
        ),
        200,
    )


@academic_bp.post("/courses")
@require_role("ADMIN")
def create_course() -> tuple[Response, int]:
    payload = request.get_json(silent=True) or {}
    try:
        body = CreateCourseRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    db = get_db_session()
    campus_id = get_current_campus_id()

    parent = db.execute(
        select(Major, Faculty)
        .join(Faculty, Faculty.id == Major.faculty_id)
        .where(
            Major.id == body.major_id,
            Major.campus_id == campus_id,
            Faculty.campus_id == campus_id,
        )
    ).first()
    if parent is None:
        return (
            jsonify(
                {
                    "error": "major_not_found",
                    "message": "Parent major not found in this campus.",
                }
            ),
            404,
        )
    major, faculty = parent

    existing = db.scalar(
        select(Course.id).where(
            Course.campus_id == campus_id,
            Course.course_code == body.course_code,
        )
    )
    if existing is not None:
        return (
            jsonify(
                {
                    "error": "course_code_exists",
                    "message": f"Course code '{body.course_code}' already exists in this campus.",
                }
            ),
            409,
        )

    course = Course(
        campus_id=campus_id,
        major_id=major.id,
        course_code=body.course_code,
        title_kh=body.title_kh,
        title_en=body.title_en,
        credits=body.credits,
        is_active=body.is_active,
    )
    db.add(course)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return (
            jsonify(
                {
                    "error": "course_code_exists",
                    "message": f"Course code '{body.course_code}' already exists in this campus.",
                }
            ),
            409,
        )

    return jsonify({"course": serialize_course(course, major, faculty)}), 201


@academic_bp.patch("/courses/<course_id>")
@require_role("ADMIN")
def update_course(course_id: str) -> tuple[Response, int]:
    target_id = _parse_path_uuid(course_id)
    if target_id is None:
        return jsonify({"error": "course_not_found", "message": "Course not found."}), 404

    payload = request.get_json(silent=True) or {}
    try:
        body = UpdateCourseRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    db = get_db_session()
    campus_id = get_current_campus_id()

    row = db.execute(
        select(Course, Major, Faculty)
        .join(Major, Major.id == Course.major_id)
        .join(Faculty, Faculty.id == Major.faculty_id)
        .where(
            Course.id == target_id,
            Course.campus_id == campus_id,
        )
    ).first()
    if row is None:
        return jsonify({"error": "course_not_found", "message": "Course not found."}), 404

    course, major, faculty = row

    if body.major_id is not None and body.major_id != course.major_id:
        new_parent = db.execute(
            select(Major, Faculty)
            .join(Faculty, Faculty.id == Major.faculty_id)
            .where(
                Major.id == body.major_id,
                Major.campus_id == campus_id,
                Faculty.campus_id == campus_id,
            )
        ).first()
        if new_parent is None:
            return (
                jsonify(
                    {
                        "error": "major_not_found",
                        "message": "Parent major not found in this campus.",
                    }
                ),
                404,
            )
        major, faculty = new_parent
        course.major_id = major.id

    if body.course_code is not None and body.course_code != course.course_code:
        duplicate = db.scalar(
            select(Course.id).where(
                Course.campus_id == campus_id,
                Course.course_code == body.course_code,
                Course.id != course.id,
            )
        )
        if duplicate is not None:
            return (
                jsonify(
                    {
                        "error": "course_code_exists",
                        "message": f"Course code '{body.course_code}' already exists in this campus.",
                    }
                ),
                409,
            )
        course.course_code = body.course_code

    if body.title_kh is not None:
        course.title_kh = body.title_kh
    if body.title_en is not None:
        course.title_en = body.title_en
    if body.credits is not None:
        course.credits = body.credits
    if body.is_active is not None:
        course.is_active = body.is_active

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return (
            jsonify(
                {
                    "error": "course_code_exists",
                    "message": f"Course code '{course.course_code}' already exists in this campus.",
                }
            ),
            409,
        )

    return jsonify({"course": serialize_course(course, major, faculty)}), 200


# ---------------------------------------------------------------------------
# Semesters: GET / POST / PATCH /api/v1/semesters
# ---------------------------------------------------------------------------


@academic_bp.get("/semesters")
@require_auth
def list_semesters() -> tuple[Response, int]:
    raw_status = request.args.get("status", "").strip().upper()
    status_filter: str | None = None
    if raw_status:
        if raw_status not in VALID_SEMESTER_STATUSES:
            return (
                jsonify(
                    {
                        "error": "invalid_status",
                        "message": "status must be one of UPCOMING, ACTIVE, or CLOSED.",
                    }
                ),
                422,
            )
        status_filter = raw_status

    academic_year = request.args.get("academic_year", "").strip() or None
    items = academic_service.list_semesters(
        get_db_session(),
        campus_id=get_current_campus_id(),
        status=status_filter,
        academic_year=academic_year,
    )
    return jsonify({"items": items, "total": len(items)}), 200


@academic_bp.post("/semesters")
@require_role("ADMIN")
def create_semester() -> tuple[Response, int]:
    payload = request.get_json(silent=True) or {}
    try:
        body = CreateSemesterRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    semester = academic_service.create_semester(
        get_db_session(),
        campus_id=get_current_campus_id(),
        body=body,
    )
    return jsonify({"semester": semester}), 201


@academic_bp.patch("/semesters/<semester_id>")
@require_role("ADMIN")
def update_semester(semester_id: str) -> tuple[Response, int]:
    target_id = _parse_path_uuid(semester_id)
    if target_id is None:
        return jsonify({"error": "semester_not_found", "message": "Semester not found."}), 404

    payload = request.get_json(silent=True) or {}
    try:
        body = UpdateSemesterRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    semester = academic_service.update_semester(
        get_db_session(),
        campus_id=get_current_campus_id(),
        semester_id=target_id,
        body=body,
    )
    return jsonify({"semester": semester}), 200


# ---------------------------------------------------------------------------
# Sections: GET / POST / PATCH /api/v1/sections
# ---------------------------------------------------------------------------


@academic_bp.get("/sections")
@require_auth
def list_sections() -> tuple[Response, int]:
    semester_id, err = _parse_uuid_query("semester_id")
    if err is not None:
        return err

    course_id, err = _parse_uuid_query("course_id")
    if err is not None:
        return err

    instructor_id, err = _parse_uuid_query("instructor_id")
    if err is not None:
        return err

    raw_shift = request.args.get("shift", "").strip().upper()
    shift_filter: str | None = None
    if raw_shift:
        if raw_shift not in VALID_SHIFTS:
            return (
                jsonify(
                    {
                        "error": "invalid_shift",
                        "message": "shift must be MORNING or AFTERNOON.",
                    }
                ),
                422,
            )
        shift_filter = raw_shift

    raw_grade_status = request.args.get("grade_status", "").strip().upper()
    grade_status_filter: str | None = None
    if raw_grade_status:
        if raw_grade_status not in VALID_GRADE_STATUSES:
            return (
                jsonify(
                    {
                        "error": "invalid_grade_status",
                        "message": "grade_status must be DRAFT, SUBMITTED, or PUBLISHED_LOCKED.",
                    }
                ),
                422,
            )
        grade_status_filter = raw_grade_status

    items = academic_service.list_sections(
        get_db_session(),
        campus_id=get_current_campus_id(),
        semester_id=semester_id,
        course_id=course_id,
        instructor_id=instructor_id,
        shift=shift_filter,
        grade_status=grade_status_filter,
    )
    return jsonify({"items": items, "total": len(items)}), 200


@academic_bp.post("/sections")
@require_role("ADMIN")
def create_section() -> tuple[Response, int]:
    payload = request.get_json(silent=True) or {}
    try:
        body = CreateSectionRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    section = academic_service.create_section(
        get_db_session(),
        campus_id=get_current_campus_id(),
        body=body,
    )
    return jsonify({"section": section}), 201


@academic_bp.patch("/sections/<section_id>")
@require_role("ADMIN")
def update_section(section_id: str) -> tuple[Response, int]:
    target_id = _parse_path_uuid(section_id)
    if target_id is None:
        return jsonify({"error": "section_not_found", "message": "Section not found."}), 404

    payload = request.get_json(silent=True) or {}
    try:
        body = UpdateSectionRequest.model_validate(payload)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    section = academic_service.update_section(
        get_db_session(),
        campus_id=get_current_campus_id(),
        section_id=target_id,
        body=body,
    )
    return jsonify({"section": section}), 200
