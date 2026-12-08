"""Unit and PostgreSQL tests for grading schemas and the grading workflow state machine."""

from __future__ import annotations

from datetime import datetime, time, timedelta, timezone
from decimal import Decimal
import uuid

import pytest
from flask import Flask
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.academic import Course, Section, Semester
from app.models.audit_log import AuditLog
from app.models.grading import Enrollment, Grade
from app.models.student import Student
from app.models.user import User
from app.schemas.grading import BulkDraftGradesRequest, GradeOverrideRequest
from app.services.grading_service import (
    GradingError,
    override_locked_grade,
    publish_and_lock_section_grades,
    return_section_grades,
    save_draft_grades,
    submit_section_grades,
)


def test_grading_schemas_validate_grades_duplicates_and_override_reason() -> None:
    eid = uuid.uuid4()

    # Invalid letter grade rejected
    with pytest.raises(ValidationError):
        BulkDraftGradesRequest.model_validate(
            {"grades": [{"enrollment_id": str(eid), "letter_grade": "E"}]}
        )

    # Duplicate enrollment_id rejected
    with pytest.raises(ValidationError):
        BulkDraftGradesRequest.model_validate(
            {
                "grades": [
                    {"enrollment_id": str(eid), "letter_grade": "A"},
                    {"enrollment_id": str(eid), "letter_grade": "B"},
                ]
            }
        )

    # Short / whitespace override reason rejected
    with pytest.raises(ValidationError):
        GradeOverrideRequest.model_validate({"letter_grade": "A", "reason": "   ok  "})

    valid = GradeOverrideRequest.model_validate(
        {"letter_grade": "A-", "reason": "  Resolved incomplete exam  "}
    )
    assert valid.letter_grade == "A-"
    assert valid.reason == "Resolved incomplete exam"


def test_grading_state_machine_guards_and_full_lifecycle(app: Flask) -> None:
    engine = get_db_engine(app)
    temp_section_id: uuid.UUID | None = None
    temp_enrollment_ids: list[uuid.UUID] = []

    with Session(engine) as session:
        admin = session.scalar(select(User).where(User.email == "admin@sbu.edu.kh"))
        instructor = session.scalar(select(User).where(User.email == "instructor@sbu.edu.kh"))
        semester = session.scalar(select(Semester).where(Semester.term_number == 2))
        course = session.scalar(select(Course).where(Course.course_code == "KHL-101"))
        monk = session.scalar(select(Student).where(Student.student_code == "SBU-2025-0001"))
        lay = session.scalar(select(Student).where(Student.student_code == "SBU-2025-0002"))
        assert all(x is not None for x in (admin, instructor, semester, course, monk, lay))

        sec = Section(
            campus_id=admin.campus_id,
            semester_id=semester.id,
            course_id=course.id,
            instructor_id=instructor.id,
            section_code=f"SVC-{uuid.uuid4().hex[:6]}",
            shift="AFTERNOON",
            days_of_week=["MON", "WED"],
            start_time=time(13, 30),
            end_time=time(15, 0),
            room="TEST-1",
            max_capacity=20,
            grade_status="DRAFT",
        )
        session.add(sec)
        session.flush()
        temp_section_id = sec.id

        enr1 = Enrollment(
            campus_id=admin.campus_id,
            section_id=sec.id,
            student_id=monk.id,
            status="ENROLLED",
            created_by=admin.id,
        )
        enr2 = Enrollment(
            campus_id=admin.campus_id,
            section_id=sec.id,
            student_id=lay.id,
            status="ENROLLED",
            created_by=admin.id,
        )
        session.add_all([enr1, enr2])
        session.commit()
        temp_enrollment_ids = [enr1.id, enr2.id]
        deadline = semester.grade_submission_deadline
        campus_id = admin.campus_id

    try:
        with Session(engine) as session:
            admin = session.scalar(select(User).where(User.email == "admin@sbu.edu.kh"))
            instructor = session.scalar(select(User).where(User.email == "instructor@sbu.edu.kh"))
            assert admin is not None and instructor is not None

            # 1. Cannot bypass DRAFT -> PUBLISHED_LOCKED
            with pytest.raises(GradingError) as exc_info:
                publish_and_lock_section_grades(
                    session,
                    campus_id=campus_id,
                    section_id=temp_section_id,
                    actor=admin,
                )
            assert exc_info.value.status_code == 409

            # 2. Instructor cannot save draft after deadline
            with pytest.raises(GradingError) as exc_deadline:
                save_draft_grades(
                    session,
                    campus_id=campus_id,
                    section_id=temp_section_id,
                    actor=instructor,
                    entries=[(temp_enrollment_ids[0], "A")],
                    now=deadline + timedelta(minutes=5),
                )
            assert exc_deadline.value.status_code == 409
            assert exc_deadline.value.code == "deadline_passed"

            # 3. Partial draft save works, but submit fails with incomplete_grades (400)
            save_draft_grades(
                session,
                campus_id=campus_id,
                section_id=temp_section_id,
                actor=instructor,
                entries=[(temp_enrollment_ids[0], "B")],
            )
            session.commit()

            with pytest.raises(GradingError) as exc_incomplete:
                submit_section_grades(
                    session,
                    campus_id=campus_id,
                    section_id=temp_section_id,
                    actor=instructor,
                )
            assert exc_incomplete.value.status_code == 400
            assert exc_incomplete.value.code == "incomplete_grades"

            # 4. Complete draft grades and submit (DRAFT -> SUBMITTED)
            save_draft_grades(
                session,
                campus_id=campus_id,
                section_id=temp_section_id,
                actor=instructor,
                entries=[(temp_enrollment_ids[1], "I")],
            )
            submit_section_grades(
                session,
                campus_id=campus_id,
                section_id=temp_section_id,
                actor=instructor,
            )
            session.commit()

            # Instructor can no longer edit once SUBMITTED
            with pytest.raises(GradingError) as exc_locked:
                save_draft_grades(
                    session,
                    campus_id=campus_id,
                    section_id=temp_section_id,
                    actor=instructor,
                    entries=[(temp_enrollment_ids[0], "A")],
                )
            assert exc_locked.value.status_code == 409

            # Grades remain unpublished while SUBMITTED
            g1 = session.scalar(select(Grade).where(Grade.enrollment_id == temp_enrollment_ids[0]))
            g2 = session.scalar(select(Grade).where(Grade.enrollment_id == temp_enrollment_ids[1]))
            assert g1 is not None and g1.is_published is False
            assert g2 is not None and g2.grade_points is None and g2.is_published is False

            # 5. Admin returns SUBMITTED -> DRAFT, instructor revises and re-submits
            return_section_grades(
                session,
                campus_id=campus_id,
                section_id=temp_section_id,
                actor=admin,
                comment="Please double-check lab score",
            )
            save_draft_grades(
                session,
                campus_id=campus_id,
                section_id=temp_section_id,
                actor=instructor,
                entries=[(temp_enrollment_ids[0], "B+")],
            )
            submit_section_grades(
                session,
                campus_id=campus_id,
                section_id=temp_section_id,
                actor=instructor,
            )
            session.commit()

            # 6. Admin publishes & locks (SUBMITTED -> PUBLISHED_LOCKED)
            publish_and_lock_section_grades(
                session,
                campus_id=campus_id,
                section_id=temp_section_id,
                actor=admin,
            )
            session.commit()

            g2_locked = session.scalar(
                select(Grade).where(Grade.enrollment_id == temp_enrollment_ids[1])
            )
            assert g2_locked is not None
            assert g2_locked.is_published is True
            assert g2_locked.locked_at is not None

            # 7. Admin overrides locked I -> A- with mandatory reason
            updated = override_locked_grade(
                session,
                campus_id=campus_id,
                grade_id=g2_locked.id,
                actor=admin,
                new_letter_grade="A-",
                reason="Student completed makeup final examination",
            )
            session.commit()

            assert updated.letter_grade == "A-"
            assert updated.grade_points == Decimal("3.7")

            # Verify audit_logs captured all workflow events
            actions = session.scalars(
                select(AuditLog.action).where(
                    AuditLog.entity_id.in_([temp_section_id, g2_locked.id])
                )
            ).all()
            assert {
                "GRADE_SUBMITTED",
                "GRADE_RETURNED",
                "GRADE_LOCKED",
                "GRADE_OVERRIDDEN",
            } <= set(actions)

            override_log = session.scalar(
                select(AuditLog)
                .where(
                    AuditLog.entity_id == g2_locked.id,
                    AuditLog.action == "GRADE_OVERRIDDEN",
                )
                .order_by(AuditLog.created_at.desc())
            )
            assert override_log is not None
            assert override_log.before_data == {"letter_grade": "I", "grade_points": None}
            assert override_log.after_data == {"letter_grade": "A-", "grade_points": "3.7"}
            assert override_log.reason == "Student completed makeup final examination"
    finally:
        with Session(engine) as session:
            for eid in temp_enrollment_ids:
                g = session.scalar(select(Grade).where(Grade.enrollment_id == eid))
                if g is not None:
                    session.delete(g)
                e = session.get(Enrollment, eid)
                if e is not None:
                    session.delete(e)
            if temp_section_id is not None:
                s = session.get(Section, temp_section_id)
                if s is not None:
                    session.delete(s)
            session.commit()
