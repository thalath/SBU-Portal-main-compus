"""Domain service for Registrar-managed Enrollments and Section Rosters."""

from __future__ import annotations

from datetime import datetime, timezone
import math
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.academic import Course, Faculty, Major, Section, Semester
from app.models.grading import Enrollment
from app.models.student import Student
from app.models.user import User
from app.schemas.enrollments import (
    CreateEnrollmentRequest,
    UpdateEnrollmentRequest,
    enrollment_audit_snapshot,
    serialize_enrollment,
    serialize_roster_entry,
    serialize_roster_section,
)
from app.services import audit_service

ACTIVE_ENROLLMENT_STATUS = "ENROLLED"
DEFAULT_ROSTER_STATUSES = ("ENROLLED", "WITHDRAWN", "COMPLETED")


class EnrollmentError(Exception):
    """Domain error carrying an HTTP status code, machine code, and optional extra fields."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = 400,
        *,
        extra: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.extra = extra or {}


def list_enrollments(
    db: Session,
    *,
    campus_id: UUID,
    page: int = 1,
    page_size: int = 25,
    section_id: UUID | None = None,
    student_id: UUID | None = None,
    semester_id: UUID | None = None,
    status: str | None = None,
) -> dict[str, Any]:
    filters: list[Any] = [
        Enrollment.campus_id == campus_id,
        Section.campus_id == campus_id,
        Student.campus_id == campus_id,
    ]
    if section_id is not None:
        filters.append(Enrollment.section_id == section_id)
    if student_id is not None:
        filters.append(Enrollment.student_id == student_id)
    if semester_id is not None:
        filters.append(Section.semester_id == semester_id)
    if status is not None:
        filters.append(Enrollment.status == status)

    total = int(
        db.scalar(
            select(func.count(Enrollment.id))
            .join(Section, Section.id == Enrollment.section_id)
            .join(Student, Student.id == Enrollment.student_id)
            .where(*filters)
        )
        or 0
    )
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    rows = db.execute(
        select(Enrollment, Student, Section, Course, Semester)
        .join(Student, Student.id == Enrollment.student_id)
        .join(Section, Section.id == Enrollment.section_id)
        .join(Course, Course.id == Section.course_id)
        .join(Semester, Semester.id == Section.semester_id)
        .where(*filters)
        .order_by(Enrollment.enrolled_at.desc(), Student.student_code.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return {
        "items": [
            serialize_enrollment(enrollment, student, section, course, semester)
            for enrollment, student, section, course, semester in rows
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


def create_enrollment(
    db: Session,
    *,
    campus_id: UUID,
    actor: User,
    body: CreateEnrollmentRequest,
) -> dict[str, Any]:
    section_row = db.execute(
        select(Section, Course, Semester)
        .join(Course, Course.id == Section.course_id)
        .join(Semester, Semester.id == Section.semester_id)
        .where(
            Section.id == body.section_id,
            Section.campus_id == campus_id,
        )
    ).first()
    if section_row is None:
        raise EnrollmentError("section_not_found", "Section not found in this campus.", 404)
    section, course, semester = section_row

    student = db.scalar(
        select(Student).where(
            Student.id == body.student_id,
            Student.campus_id == campus_id,
        )
    )
    if student is None:
        raise EnrollmentError("student_not_found", "Student not found in this campus.", 404)

    if semester.status == "CLOSED":
        raise EnrollmentError(
            "semester_closed",
            "Cannot enroll students into a section belonging to a CLOSED semester.",
            409,
        )

    existing = db.scalar(
        select(Enrollment.id).where(
            Enrollment.section_id == section.id,
            Enrollment.student_id == student.id,
        )
    )
    if existing is not None:
        raise EnrollmentError(
            "enrollment_already_exists",
            "This student already has an enrollment record in this section.",
            409,
        )

    active_count = int(
        db.scalar(
            select(func.count(Enrollment.id)).where(
                Enrollment.campus_id == campus_id,
                Enrollment.section_id == section.id,
                Enrollment.status == ACTIVE_ENROLLMENT_STATUS,
            )
        )
        or 0
    )

    capacity_warning = False
    if active_count >= section.max_capacity:
        if not body.override_capacity:
            raise EnrollmentError(
                "section_at_capacity",
                f"Section is at capacity ({active_count}/{section.max_capacity}). "
                "Pass override_capacity=true to confirm over-enrollment.",
                409,
                extra={
                    "enrolled_count": active_count,
                    "max_capacity": section.max_capacity,
                },
            )
        capacity_warning = True

    enrollment = Enrollment(
        campus_id=campus_id,
        section_id=section.id,
        student_id=student.id,
        status=ACTIVE_ENROLLMENT_STATUS,
        created_by=actor.id,
    )
    db.add(enrollment)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise EnrollmentError(
            "enrollment_already_exists",
            "This student already has an enrollment record in this section.",
            409,
        ) from exc

    after_snapshot = enrollment_audit_snapshot(enrollment)
    if capacity_warning:
        after_snapshot["override_capacity"] = True

    audit_service.record(
        db,
        campus_id=campus_id,
        actor_user_id=actor.id,
        actor_role=actor.role,
        action="ENROLLMENT_CREATED",
        entity_type="enrollment",
        entity_id=enrollment.id,
        before_data=None,
        after_data=after_snapshot,
        reason="Admin capacity override" if capacity_warning else None,
    )
    db.commit()

    return {
        "enrollment": serialize_enrollment(enrollment, student, section, course, semester),
        "capacity_warning": capacity_warning,
    }


def update_enrollment(
    db: Session,
    *,
    campus_id: UUID,
    actor: User,
    enrollment_id: UUID,
    body: UpdateEnrollmentRequest,
) -> dict[str, Any]:
    row = db.execute(
        select(Enrollment, Student, Section, Course, Semester)
        .join(Student, Student.id == Enrollment.student_id)
        .join(Section, Section.id == Enrollment.section_id)
        .join(Course, Course.id == Section.course_id)
        .join(Semester, Semester.id == Section.semester_id)
        .where(
            Enrollment.id == enrollment_id,
            Enrollment.campus_id == campus_id,
        )
    ).first()
    if row is None:
        raise EnrollmentError("enrollment_not_found", "Enrollment not found.", 404)

    enrollment, student, section, course, semester = row

    if semester.status == "CLOSED":
        raise EnrollmentError(
            "semester_closed",
            "Cannot modify enrollments in a CLOSED semester.",
            409,
        )

    before_data = enrollment_audit_snapshot(enrollment)
    now = datetime.now(timezone.utc)

    enrollment.status = body.status
    if body.status == "DROPPED":
        enrollment.dropped_at = now
    elif body.status == "ENROLLED":
        enrollment.dropped_at = None

    db.flush()

    audit_service.record(
        db,
        campus_id=campus_id,
        actor_user_id=actor.id,
        actor_role=actor.role,
        action="ENROLLMENT_UPDATED",
        entity_type="enrollment",
        entity_id=enrollment.id,
        before_data=before_data,
        after_data=enrollment_audit_snapshot(enrollment),
    )
    db.commit()

    return serialize_enrollment(enrollment, student, section, course, semester)


def get_section_roster(
    db: Session,
    *,
    campus_id: UUID,
    actor: User,
    section_id: UUID,
    include_dropped: bool = False,
) -> dict[str, Any]:
    section_row = db.execute(
        select(Section, Course, Semester, User)
        .join(Course, Course.id == Section.course_id)
        .join(Semester, Semester.id == Section.semester_id)
        .outerjoin(User, User.id == Section.instructor_id)
        .where(
            Section.id == section_id,
            Section.campus_id == campus_id,
        )
    ).first()
    if section_row is None:
        raise EnrollmentError("section_not_found", "Section not found.", 404)

    section, course, semester, instructor = section_row

    if actor.role == "INSTRUCTOR" and section.instructor_id != actor.id:
        raise EnrollmentError("forbidden", "You are not assigned to this section.", 403)
    if actor.role not in {"ADMIN", "INSTRUCTOR"}:
        raise EnrollmentError("forbidden", "Insufficient permissions.", 403)

    stmt = (
        select(Enrollment, Student, Faculty, Major)
        .join(Student, Student.id == Enrollment.student_id)
        .join(Faculty, Faculty.id == Student.faculty_id)
        .join(Major, Major.id == Student.major_id)
        .where(
            Enrollment.campus_id == campus_id,
            Enrollment.section_id == section.id,
        )
    )
    if not include_dropped:
        stmt = stmt.where(Enrollment.status.in_(DEFAULT_ROSTER_STATUSES))

    rows = db.execute(stmt.order_by(Student.student_code.asc())).all()

    enrolled_count = int(
        db.scalar(
            select(func.count(Enrollment.id)).where(
                Enrollment.campus_id == campus_id,
                Enrollment.section_id == section.id,
                Enrollment.status == ACTIVE_ENROLLMENT_STATUS,
            )
        )
        or 0
    )

    roster = [
        serialize_roster_entry(enrollment, student, faculty, major)
        for enrollment, student, faculty, major in rows
    ]
    return {
        "section": serialize_roster_section(
            section,
            course,
            semester,
            instructor,
            enrolled_count=enrolled_count,
        ),
        "roster": roster,
        "total": len(roster),
    }
