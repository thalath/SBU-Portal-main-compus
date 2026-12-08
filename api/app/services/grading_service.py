"""Grading state machine (DRAFT -> SUBMITTED -> PUBLISHED_LOCKED) & audited overrides."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.academic import Course, Section, Semester
from app.models.grading import Enrollment, Grade
from app.models.student import Student
from app.models.user import User
from app.services import audit_service
from app.services.gpa_service import ONE_DECIMAL, format_decimal, grade_points_for_letter

ACTIVE_ROSTER_STATUSES = ("ENROLLED", "WITHDRAWN", "COMPLETED")


class GradingError(Exception):
    """Domain error carrying an HTTP status code and machine-readable code."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def _load_section_bundle(
    session: Session,
    *,
    campus_id: UUID,
    section_id: UUID,
) -> tuple[Section, Course, Semester, User | None]:
    row = session.execute(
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
        raise GradingError("section_not_found", "Section not found.", 404)
    return row[0], row[1], row[2], row[3]


def _assert_can_access_section(section: Section, actor: User) -> None:
    if actor.role == "ADMIN":
        return
    if actor.role == "INSTRUCTOR" and section.instructor_id == actor.id:
        return
    raise GradingError("forbidden", "You are not assigned to this section.", 403)


def _assert_admin(actor: User) -> None:
    if actor.role != "ADMIN":
        raise GradingError("forbidden", "Admin permissions required.", 403)


def _serialize_section_summary(
    section: Section,
    course: Course,
    semester: Semester,
    instructor: User | None,
    *,
    enrolled_count: int,
    graded_count: int,
) -> dict[str, Any]:
    return {
        "id": str(section.id),
        "section_code": section.section_code,
        "shift": section.shift,
        "days_of_week": list(section.days_of_week),
        "start_time": section.start_time.strftime("%H:%M"),
        "end_time": section.end_time.strftime("%H:%M"),
        "room": section.room,
        "max_capacity": section.max_capacity,
        "grade_status": section.grade_status,
        "enrolled_count": enrolled_count,
        "graded_count": graded_count,
        "course": {
            "id": str(course.id),
            "course_code": course.course_code,
            "title_kh": course.title_kh,
            "title_en": course.title_en,
            "credits": format_decimal(Decimal(course.credits), ONE_DECIMAL),
        },
        "semester": {
            "id": str(semester.id),
            "academic_year": semester.academic_year,
            "term_number": semester.term_number,
            "status": semester.status,
            "grade_submission_deadline": semester.grade_submission_deadline.isoformat(),
        },
        "instructor": (
            {
                "id": str(instructor.id),
                "full_name_kh": instructor.full_name_kh,
                "full_name_en": instructor.full_name_en,
                "email": instructor.email,
            }
            if instructor is not None
            else None
        ),
    }


def list_sections_for_actor(
    session: Session,
    *,
    campus_id: UUID,
    actor: User,
    grade_status: str | None = None,
    semester_id: UUID | None = None,
) -> list[dict[str, Any]]:
    """List campus-scoped sections visible to an INSTRUCTOR (assigned) or ADMIN (all)."""
    stmt = (
        select(Section, Course, Semester, User)
        .join(Course, Course.id == Section.course_id)
        .join(Semester, Semester.id == Section.semester_id)
        .outerjoin(User, User.id == Section.instructor_id)
        .where(Section.campus_id == campus_id)
    )

    if actor.role == "INSTRUCTOR":
        stmt = stmt.where(Section.instructor_id == actor.id)
    elif actor.role != "ADMIN":
        raise GradingError("forbidden", "Insufficient permissions.", 403)

    if grade_status in {"DRAFT", "SUBMITTED", "PUBLISHED_LOCKED"}:
        stmt = stmt.where(Section.grade_status == grade_status)
    if semester_id is not None:
        stmt = stmt.where(Section.semester_id == semester_id)

    rows = session.execute(
        stmt.order_by(
            Semester.start_date.desc(),
            Semester.term_number.desc(),
            Course.course_code.asc(),
            Section.section_code.asc(),
        )
    ).all()

    section_ids = [row[0].id for row in rows]
    if not section_ids:
        return []

    enrolled_counts = dict(
        session.execute(
            select(Enrollment.section_id, func.count(Enrollment.id))
            .where(
                Enrollment.campus_id == campus_id,
                Enrollment.section_id.in_(section_ids),
                Enrollment.status.in_(ACTIVE_ROSTER_STATUSES),
            )
            .group_by(Enrollment.section_id)
        ).all()
    )

    graded_counts = dict(
        session.execute(
            select(Enrollment.section_id, func.count(Grade.id))
            .join(Grade, Grade.enrollment_id == Enrollment.id)
            .where(
                Enrollment.campus_id == campus_id,
                Enrollment.section_id.in_(section_ids),
                Enrollment.status.in_(ACTIVE_ROSTER_STATUSES),
            )
            .group_by(Enrollment.section_id)
        ).all()
    )

    return [
        _serialize_section_summary(
            sec,
            crs,
            sem,
            inst,
            enrolled_count=int(enrolled_counts.get(sec.id, 0)),
            graded_count=int(graded_counts.get(sec.id, 0)),
        )
        for sec, crs, sem, inst in rows
    ]


def get_section_grade_sheet(
    session: Session,
    *,
    campus_id: UUID,
    section_id: UUID,
    actor: User,
) -> dict[str, Any]:
    """Return section metadata and roster grade entries for ADMIN or assigned INSTRUCTOR."""
    section, course, semester, instructor = _load_section_bundle(
        session,
        campus_id=campus_id,
        section_id=section_id,
    )
    _assert_can_access_section(section, actor)

    roster_rows = session.execute(
        select(Enrollment, Student, Grade)
        .join(Student, Student.id == Enrollment.student_id)
        .outerjoin(Grade, Grade.enrollment_id == Enrollment.id)
        .where(
            Enrollment.campus_id == campus_id,
            Enrollment.section_id == section.id,
            Enrollment.status.in_(ACTIVE_ROSTER_STATUSES),
        )
        .order_by(Student.student_code.asc())
    ).all()

    items: list[dict[str, Any]] = []
    graded_count = 0
    for enrollment, student, grade in roster_rows:
        if grade is not None:
            graded_count += 1
        items.append(
            {
                "enrollment_id": str(enrollment.id),
                "enrollment_status": enrollment.status,
                "student": {
                    "id": str(student.id),
                    "student_code": student.student_code,
                    "full_name_kh": student.full_name_kh,
                    "full_name_en": student.full_name_en,
                    "student_type": student.student_type,
                },
                "grade": (
                    {
                        "id": str(grade.id),
                        "letter_grade": grade.letter_grade,
                        "grade_points": (
                            format_decimal(Decimal(grade.grade_points), ONE_DECIMAL)
                            if grade.grade_points is not None
                            else None
                        ),
                        "is_published": grade.is_published,
                        "submitted_at": (
                            grade.submitted_at.isoformat() if grade.submitted_at else None
                        ),
                        "locked_at": grade.locked_at.isoformat() if grade.locked_at else None,
                        "updated_at": grade.updated_at.isoformat(),
                    }
                    if grade is not None
                    else None
                ),
            }
        )

    return {
        "section": _serialize_section_summary(
            section,
            course,
            semester,
            instructor,
            enrolled_count=len(items),
            graded_count=graded_count,
        ),
        "items": items,
    }


def save_draft_grades(
    session: Session,
    *,
    campus_id: UUID,
    section_id: UUID,
    actor: User,
    entries: Sequence[tuple[UUID, str]],
    now: datetime | None = None,
) -> dict[str, Any]:
    """Bulk save draft grades while respecting role ownership, status, and deadline rules."""
    ts = now or datetime.now(timezone.utc)
    section, _course, semester, _instructor = _load_section_bundle(
        session,
        campus_id=campus_id,
        section_id=section_id,
    )
    _assert_can_access_section(section, actor)

    if section.grade_status == "PUBLISHED_LOCKED":
        raise GradingError(
            "grades_locked",
            "Section grades are published and locked; use admin override instead.",
            409,
        )

    if actor.role == "INSTRUCTOR":
        if section.grade_status != "DRAFT":
            raise GradingError(
                "grades_submitted",
                "Grades have already been submitted and are read-only for instructors.",
                409,
            )
        if ts > semester.grade_submission_deadline:
            raise GradingError(
                "deadline_passed",
                "The grade submission deadline for this semester has passed.",
                409,
            )

    target_eids = [eid for eid, _letter in entries]
    enrollments = session.scalars(
        select(Enrollment).where(
            Enrollment.campus_id == campus_id,
            Enrollment.section_id == section.id,
            Enrollment.id.in_(target_eids),
            Enrollment.status.in_(ACTIVE_ROSTER_STATUSES),
        )
    ).all()
    enrollment_map = {e.id: e for e in enrollments}
    if len(enrollment_map) != len(target_eids):
        raise GradingError(
            "invalid_enrollment",
            "One or more enrollments do not belong to this section.",
            400,
        )

    existing_grades = {
        g.enrollment_id: g
        for g in session.scalars(
            select(Grade).where(Grade.enrollment_id.in_(target_eids))
        ).all()
    }

    changes: list[dict[str, Any]] = []
    for enrollment_id, letter_grade in entries:
        points = grade_points_for_letter(letter_grade)
        grade = existing_grades.get(enrollment_id)
        if grade is None:
            grade = Grade(
                campus_id=campus_id,
                enrollment_id=enrollment_id,
                letter_grade=letter_grade,
                grade_points=points,
                is_published=False,
                updated_by=actor.id,
                updated_at=ts,
            )
            session.add(grade)
        else:
            grade.letter_grade = letter_grade
            grade.grade_points = points
            grade.is_published = False
            grade.updated_by = actor.id
            grade.updated_at = ts
        changes.append(
            {
                "enrollment_id": str(enrollment_id),
                "letter_grade": letter_grade,
            }
        )

    session.flush()
    audit_service.record(
        session,
        campus_id=campus_id,
        actor_user_id=actor.id,
        actor_role=actor.role,
        action="GRADE_DRAFT_SAVED",
        entity_type="section",
        entity_id=section.id,
        after_data={"grades_saved": changes},
    )
    return get_section_grade_sheet(
        session,
        campus_id=campus_id,
        section_id=section.id,
        actor=actor,
    )


def submit_section_grades(
    session: Session,
    *,
    campus_id: UUID,
    section_id: UUID,
    actor: User,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Transition DRAFT -> SUBMITTED once all ENROLLED students have a grade."""
    ts = now or datetime.now(timezone.utc)
    section, _course, semester, _instructor = _load_section_bundle(
        session,
        campus_id=campus_id,
        section_id=section_id,
    )
    _assert_can_access_section(section, actor)

    if section.grade_status != "DRAFT":
        raise GradingError(
            "invalid_state_transition",
            f"Cannot submit grades when section status is {section.grade_status}.",
            409,
        )

    if actor.role == "INSTRUCTOR" and ts > semester.grade_submission_deadline:
        raise GradingError(
            "deadline_passed",
            "The grade submission deadline for this semester has passed.",
            409,
        )

    enrolled_rows = session.execute(
        select(Enrollment, Student, Grade)
        .join(Student, Student.id == Enrollment.student_id)
        .outerjoin(Grade, Grade.enrollment_id == Enrollment.id)
        .where(
            Enrollment.campus_id == campus_id,
            Enrollment.section_id == section.id,
            Enrollment.status == "ENROLLED",
        )
    ).all()

    if not enrolled_rows:
        raise GradingError(
            "empty_roster",
            "Cannot submit grades for a section with no enrolled students.",
            400,
        )

    missing_codes = [
        student.student_code
        for _enrollment, student, grade in enrolled_rows
        if grade is None
    ]
    if missing_codes:
        raise GradingError(
            "incomplete_grades",
            f"Missing grades for enrolled student(s): {', '.join(sorted(missing_codes))}.",
            400,
        )

    before_status = section.grade_status
    section.grade_status = "SUBMITTED"
    for _enrollment, _student, grade in enrolled_rows:
        assert grade is not None
        grade.submitted_at = ts
        grade.is_published = False
        grade.updated_by = actor.id
        grade.updated_at = ts

    session.flush()
    audit_service.record(
        session,
        campus_id=campus_id,
        actor_user_id=actor.id,
        actor_role=actor.role,
        action="GRADE_SUBMITTED",
        entity_type="section",
        entity_id=section.id,
        before_data={"grade_status": before_status},
        after_data={"grade_status": "SUBMITTED", "graded_count": len(enrolled_rows)},
    )
    return get_section_grade_sheet(
        session,
        campus_id=campus_id,
        section_id=section.id,
        actor=actor,
    )


def return_section_grades(
    session: Session,
    *,
    campus_id: UUID,
    section_id: UUID,
    actor: User,
    comment: str | None = None,
) -> dict[str, Any]:
    """ADMIN transitions SUBMITTED -> DRAFT so the instructor can revise."""
    _assert_admin(actor)
    section, _course, _semester, _instructor = _load_section_bundle(
        session,
        campus_id=campus_id,
        section_id=section_id,
    )

    if section.grade_status != "SUBMITTED":
        raise GradingError(
            "invalid_state_transition",
            f"Only SUBMITTED sections can be returned (current: {section.grade_status}).",
            409,
        )

    section.grade_status = "DRAFT"
    session.flush()
    audit_service.record(
        session,
        campus_id=campus_id,
        actor_user_id=actor.id,
        actor_role=actor.role,
        action="GRADE_RETURNED",
        entity_type="section",
        entity_id=section.id,
        before_data={"grade_status": "SUBMITTED"},
        after_data={"grade_status": "DRAFT"},
        reason=comment,
    )
    return get_section_grade_sheet(
        session,
        campus_id=campus_id,
        section_id=section.id,
        actor=actor,
    )


def publish_and_lock_section_grades(
    session: Session,
    *,
    campus_id: UUID,
    section_id: UUID,
    actor: User,
    now: datetime | None = None,
) -> dict[str, Any]:
    """ADMIN transitions SUBMITTED -> PUBLISHED_LOCKED, publishing grades to students."""
    _assert_admin(actor)
    ts = now or datetime.now(timezone.utc)
    section, _course, _semester, _instructor = _load_section_bundle(
        session,
        campus_id=campus_id,
        section_id=section_id,
    )

    if section.grade_status != "SUBMITTED":
        raise GradingError(
            "invalid_state_transition",
            f"Only SUBMITTED sections can be published and locked (current: {section.grade_status}).",
            409,
        )

    roster_rows = session.execute(
        select(Enrollment, Student, Grade)
        .join(Student, Student.id == Enrollment.student_id)
        .outerjoin(Grade, Grade.enrollment_id == Enrollment.id)
        .where(
            Enrollment.campus_id == campus_id,
            Enrollment.section_id == section.id,
            Enrollment.status.in_(ACTIVE_ROSTER_STATUSES),
        )
    ).all()

    missing_codes = [
        student.student_code
        for enrollment, student, grade in roster_rows
        if enrollment.status == "ENROLLED" and grade is None
    ]
    if missing_codes:
        raise GradingError(
            "incomplete_grades",
            f"Missing grades for enrolled student(s): {', '.join(sorted(missing_codes))}.",
            400,
        )

    section.grade_status = "PUBLISHED_LOCKED"
    published_count = 0
    for enrollment, _student, grade in roster_rows:
        if grade is None:
            continue
        grade.is_published = True
        grade.locked_at = ts
        if grade.submitted_at is None:
            grade.submitted_at = ts
        grade.updated_by = actor.id
        grade.updated_at = ts
        if enrollment.status == "ENROLLED":
            enrollment.status = "WITHDRAWN" if grade.letter_grade == "W" else "COMPLETED"
        published_count += 1

    session.flush()
    audit_service.record(
        session,
        campus_id=campus_id,
        actor_user_id=actor.id,
        actor_role=actor.role,
        action="GRADE_LOCKED",
        entity_type="section",
        entity_id=section.id,
        before_data={"grade_status": "SUBMITTED"},
        after_data={"grade_status": "PUBLISHED_LOCKED", "published_count": published_count},
    )
    return get_section_grade_sheet(
        session,
        campus_id=campus_id,
        section_id=section.id,
        actor=actor,
    )


def override_locked_grade(
    session: Session,
    *,
    campus_id: UUID,
    grade_id: UUID,
    actor: User,
    new_letter_grade: str,
    reason: str,
    now: datetime | None = None,
) -> Grade:
    """ADMIN-only audited override of a published/locked grade with mandatory reason."""
    _assert_admin(actor)
    cleaned_reason = reason.strip()
    if len(cleaned_reason) < 5:
        raise GradingError(
            "reason_required",
            "Override reason must be at least 5 characters.",
            422,
        )

    ts = now or datetime.now(timezone.utc)
    row = session.execute(
        select(Grade, Enrollment, Section)
        .join(Enrollment, Enrollment.id == Grade.enrollment_id)
        .join(Section, Section.id == Enrollment.section_id)
        .where(
            Grade.id == grade_id,
            Grade.campus_id == campus_id,
            Section.campus_id == campus_id,
        )
    ).first()
    if row is None:
        raise GradingError("grade_not_found", "Grade not found.", 404)

    grade, enrollment, section = row[0], row[1], row[2]
    if section.grade_status != "PUBLISHED_LOCKED" or not grade.is_published:
        raise GradingError(
            "grade_not_locked",
            "Only published and locked grades can be overridden.",
            409,
        )

    before_data = {
        "letter_grade": grade.letter_grade,
        "grade_points": (
            format_decimal(Decimal(grade.grade_points), ONE_DECIMAL)
            if grade.grade_points is not None
            else None
        ),
    }
    new_points = grade_points_for_letter(new_letter_grade)
    grade.letter_grade = new_letter_grade
    grade.grade_points = new_points
    grade.updated_by = actor.id
    grade.updated_at = ts
    enrollment.status = "WITHDRAWN" if new_letter_grade == "W" else "COMPLETED"

    after_data = {
        "letter_grade": grade.letter_grade,
        "grade_points": (
            format_decimal(Decimal(new_points), ONE_DECIMAL)
            if new_points is not None
            else None
        ),
    }

    session.flush()
    audit_service.record(
        session,
        campus_id=campus_id,
        actor_user_id=actor.id,
        actor_role=actor.role,
        action="GRADE_OVERRIDDEN",
        entity_type="grade",
        entity_id=grade.id,
        before_data=before_data,
        after_data=after_data,
        reason=cleaned_reason,
    )
    return grade
