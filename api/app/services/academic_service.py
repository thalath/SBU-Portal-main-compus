"""Domain service for SBU semesters and Mon-Sat Morning/Afternoon sections."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.academic import Course, Section, Semester
from app.models.grading import Enrollment
from app.models.user import User
from app.schemas.academic import (
    CreateSectionRequest,
    CreateSemesterRequest,
    UpdateSectionRequest,
    UpdateSemesterRequest,
    serialize_section,
    serialize_semester,
)

ACTIVE_ENROLLMENT_STATUS = "ENROLLED"


class AcademicError(Exception):
    """Domain error carrying an HTTP status code and machine-readable code."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def _resolve_active_instructor(
    db: Session,
    *,
    campus_id: UUID,
    instructor_id: UUID | None,
) -> User | None:
    if instructor_id is None:
        return None
    instructor = db.scalar(
        select(User).where(
            User.id == instructor_id,
            User.campus_id == campus_id,
            User.role == "INSTRUCTOR",
            User.is_active.is_(True),
        )
    )
    if instructor is None:
        raise AcademicError(
            "invalid_instructor",
            "instructor_id must reference an active INSTRUCTOR in this campus.",
            422,
        )
    return instructor


def _count_enrolled_by_section(
    db: Session,
    *,
    campus_id: UUID,
    section_ids: list[UUID],
) -> dict[UUID, int]:
    if not section_ids:
        return {}
    rows = db.execute(
        select(Enrollment.section_id, func.count(Enrollment.id))
        .where(
            Enrollment.campus_id == campus_id,
            Enrollment.section_id.in_(section_ids),
            Enrollment.status == ACTIVE_ENROLLMENT_STATUS,
        )
        .group_by(Enrollment.section_id)
    ).all()
    return {section_id: int(count) for section_id, count in rows}


# ---------------------------------------------------------------------------
# Semesters
# ---------------------------------------------------------------------------


def list_semesters(
    db: Session,
    *,
    campus_id: UUID,
    status: str | None = None,
    academic_year: str | None = None,
) -> list[dict[str, Any]]:
    stmt = select(Semester).where(Semester.campus_id == campus_id)
    if status is not None:
        stmt = stmt.where(Semester.status == status)
    if academic_year is not None:
        stmt = stmt.where(Semester.academic_year == academic_year)

    semesters = db.scalars(
        stmt.order_by(Semester.start_date.desc(), Semester.term_number.desc())
    ).all()
    return [serialize_semester(sem) for sem in semesters]


def create_semester(
    db: Session,
    *,
    campus_id: UUID,
    body: CreateSemesterRequest,
) -> dict[str, Any]:
    duplicate = db.scalar(
        select(Semester.id).where(
            Semester.campus_id == campus_id,
            Semester.academic_year == body.academic_year,
            Semester.term_number == body.term_number,
        )
    )
    if duplicate is not None:
        raise AcademicError(
            "semester_exists",
            f"Semester {body.academic_year} Term {body.term_number} already exists.",
            409,
        )

    semester = Semester(
        campus_id=campus_id,
        academic_year=body.academic_year,
        term_number=body.term_number,
        start_date=body.start_date,
        end_date=body.end_date,
        grade_submission_deadline=body.grade_submission_deadline,
        status=body.status,
    )
    db.add(semester)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AcademicError(
            "semester_exists",
            f"Semester {body.academic_year} Term {body.term_number} already exists.",
            409,
        ) from exc

    return serialize_semester(semester)


def update_semester(
    db: Session,
    *,
    campus_id: UUID,
    semester_id: UUID,
    body: UpdateSemesterRequest,
) -> dict[str, Any]:
    semester = db.scalar(
        select(Semester).where(
            Semester.id == semester_id,
            Semester.campus_id == campus_id,
        )
    )
    if semester is None:
        raise AcademicError("semester_not_found", "Semester not found.", 404)

    new_year = body.academic_year if body.academic_year is not None else semester.academic_year
    new_term = body.term_number if body.term_number is not None else semester.term_number
    new_start = body.start_date if body.start_date is not None else semester.start_date
    new_end = body.end_date if body.end_date is not None else semester.end_date

    if new_end < new_start:
        raise AcademicError(
            "invalid_date_range",
            "end_date must be on or after start_date.",
            422,
        )

    if (new_year, new_term) != (semester.academic_year, semester.term_number):
        duplicate = db.scalar(
            select(Semester.id).where(
                Semester.campus_id == campus_id,
                Semester.academic_year == new_year,
                Semester.term_number == new_term,
                Semester.id != semester.id,
            )
        )
        if duplicate is not None:
            raise AcademicError(
                "semester_exists",
                f"Semester {new_year} Term {new_term} already exists.",
                409,
            )

    semester.academic_year = new_year
    semester.term_number = new_term
    semester.start_date = new_start
    semester.end_date = new_end
    if body.grade_submission_deadline is not None:
        semester.grade_submission_deadline = body.grade_submission_deadline
    if body.status is not None:
        semester.status = body.status

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AcademicError(
            "semester_exists",
            f"Semester {new_year} Term {new_term} already exists.",
            409,
        ) from exc

    return serialize_semester(semester)


# ---------------------------------------------------------------------------
# Sections (Mon-Sat, MORNING/AFTERNOON only)
# ---------------------------------------------------------------------------


def list_sections(
    db: Session,
    *,
    campus_id: UUID,
    semester_id: UUID | None = None,
    course_id: UUID | None = None,
    instructor_id: UUID | None = None,
    shift: str | None = None,
    grade_status: str | None = None,
) -> list[dict[str, Any]]:
    stmt = (
        select(Section, Course, Semester, User)
        .join(Course, Course.id == Section.course_id)
        .join(Semester, Semester.id == Section.semester_id)
        .outerjoin(User, User.id == Section.instructor_id)
        .where(
            Section.campus_id == campus_id,
            Course.campus_id == campus_id,
            Semester.campus_id == campus_id,
        )
    )

    if semester_id is not None:
        stmt = stmt.where(Section.semester_id == semester_id)
    if course_id is not None:
        stmt = stmt.where(Section.course_id == course_id)
    if instructor_id is not None:
        stmt = stmt.where(Section.instructor_id == instructor_id)
    if shift is not None:
        stmt = stmt.where(Section.shift == shift)
    if grade_status is not None:
        stmt = stmt.where(Section.grade_status == grade_status)

    rows = db.execute(
        stmt.order_by(
            Semester.start_date.desc(),
            Semester.term_number.desc(),
            Course.course_code.asc(),
            Section.section_code.asc(),
        )
    ).all()

    section_ids = [row[0].id for row in rows]
    counts = _count_enrolled_by_section(db, campus_id=campus_id, section_ids=section_ids)

    return [
        serialize_section(
            section,
            course,
            semester,
            instructor,
            enrolled_count=counts.get(section.id, 0),
        )
        for section, course, semester, instructor in rows
    ]


def create_section(
    db: Session,
    *,
    campus_id: UUID,
    body: CreateSectionRequest,
) -> dict[str, Any]:
    semester = db.scalar(
        select(Semester).where(
            Semester.id == body.semester_id,
            Semester.campus_id == campus_id,
        )
    )
    if semester is None:
        raise AcademicError("semester_not_found", "Semester not found in this campus.", 404)

    course = db.scalar(
        select(Course).where(
            Course.id == body.course_id,
            Course.campus_id == campus_id,
        )
    )
    if course is None:
        raise AcademicError("course_not_found", "Course not found in this campus.", 404)

    instructor = _resolve_active_instructor(
        db,
        campus_id=campus_id,
        instructor_id=body.instructor_id,
    )

    duplicate = db.scalar(
        select(Section.id).where(
            Section.semester_id == semester.id,
            Section.course_id == course.id,
            Section.section_code == body.section_code,
        )
    )
    if duplicate is not None:
        raise AcademicError(
            "section_code_exists",
            f"Section '{body.section_code}' already exists for this course and semester.",
            409,
        )

    section = Section(
        campus_id=campus_id,
        semester_id=semester.id,
        course_id=course.id,
        instructor_id=instructor.id if instructor is not None else None,
        section_code=body.section_code,
        shift=body.shift,
        days_of_week=body.days_of_week,
        start_time=body.start_time,
        end_time=body.end_time,
        room=body.room,
        max_capacity=body.max_capacity,
        grade_status="DRAFT",
    )
    db.add(section)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AcademicError(
            "section_code_exists",
            f"Section '{body.section_code}' already exists for this course and semester.",
            409,
        ) from exc

    return serialize_section(section, course, semester, instructor, enrolled_count=0)


def update_section(
    db: Session,
    *,
    campus_id: UUID,
    section_id: UUID,
    body: UpdateSectionRequest,
) -> dict[str, Any]:
    row = db.execute(
        select(Section, Course, Semester, User)
        .join(Course, Course.id == Section.course_id)
        .join(Semester, Semester.id == Section.semester_id)
        .outerjoin(User, User.id == Section.instructor_id)
        .where(
            Section.id == section_id,
            Section.campus_id == campus_id,
        )
    ).first()
    if row is None:
        raise AcademicError("section_not_found", "Section not found.", 404)

    section, course, semester, instructor = row

    if body.semester_id is not None and body.semester_id != section.semester_id:
        new_semester = db.scalar(
            select(Semester).where(
                Semester.id == body.semester_id,
                Semester.campus_id == campus_id,
            )
        )
        if new_semester is None:
            raise AcademicError("semester_not_found", "Semester not found in this campus.", 404)
        semester = new_semester

    if body.course_id is not None and body.course_id != section.course_id:
        new_course = db.scalar(
            select(Course).where(
                Course.id == body.course_id,
                Course.campus_id == campus_id,
            )
        )
        if new_course is None:
            raise AcademicError("course_not_found", "Course not found in this campus.", 404)
        course = new_course

    if "instructor_id" in body.model_fields_set:
        instructor = _resolve_active_instructor(
            db,
            campus_id=campus_id,
            instructor_id=body.instructor_id,
        )
        section.instructor_id = instructor.id if instructor is not None else None

    new_start_time = body.start_time if body.start_time is not None else section.start_time
    new_end_time = body.end_time if body.end_time is not None else section.end_time
    if new_end_time <= new_start_time:
        raise AcademicError(
            "invalid_time_range",
            "end_time must be strictly after start_time.",
            422,
        )

    new_code = body.section_code if body.section_code is not None else section.section_code
    if (semester.id, course.id, new_code) != (
        section.semester_id,
        section.course_id,
        section.section_code,
    ):
        duplicate = db.scalar(
            select(Section.id).where(
                Section.semester_id == semester.id,
                Section.course_id == course.id,
                Section.section_code == new_code,
                Section.id != section.id,
            )
        )
        if duplicate is not None:
            raise AcademicError(
                "section_code_exists",
                f"Section '{new_code}' already exists for this course and semester.",
                409,
            )

    section.semester_id = semester.id
    section.course_id = course.id
    section.section_code = new_code
    section.start_time = new_start_time
    section.end_time = new_end_time

    if body.shift is not None:
        section.shift = body.shift
    if body.days_of_week is not None:
        section.days_of_week = body.days_of_week
    if "room" in body.model_fields_set:
        section.room = body.room
    if body.max_capacity is not None:
        section.max_capacity = body.max_capacity

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AcademicError(
            "section_code_exists",
            f"Section '{new_code}' already exists for this course and semester.",
            409,
        ) from exc

    counts = _count_enrolled_by_section(db, campus_id=campus_id, section_ids=[section.id])
    return serialize_section(
        section,
        course,
        semester,
        instructor,
        enrolled_count=counts.get(section.id, 0),
    )
