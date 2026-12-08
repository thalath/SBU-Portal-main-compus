"""HTTP integration tests for M2-T5 grading workflow, RBAC, and academic summary APIs."""

from __future__ import annotations

from datetime import time
import uuid

from flask import Flask
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.academic import Course, Section, Semester
from app.models.audit_log import AuditLog
from app.models.grading import Enrollment, Grade
from app.models.student import Student
from app.models.user import User
from app.security.tokens import hash_password
from app.seed import DEFAULT_SEED_PASSWORD


def _login_client(app: Flask, email: str, password: str = DEFAULT_SEED_PASSWORD):
    client = app.test_client()
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, f"Login failed for {email}: {resp.get_data(as_text=True)}"
    return client, resp.get_json()["user"]


def _all_course_codes(summary_payload: dict) -> set[str]:
    return {
        course["course_code"]
        for sem in summary_payload["summary"]["semesters"]
        for course in sem["courses"]
    }


def _all_enrollment_ids(summary_payload: dict) -> set[str]:
    return {
        course["enrollment_id"]
        for sem in summary_payload["summary"]["semesters"]
        for course in sem["courses"]
    }


def test_grading_api_rbac_matrix_and_cross_instructor_isolation(app: Flask) -> None:
    engine = get_db_engine(app)
    other_instructor_id: uuid.UUID | None = None
    other_email = f"other.instructor.{uuid.uuid4().hex[:8]}@sbu.edu.kh"
    other_password = "OtherInstructor2026!"

    with Session(engine) as session:
        instructor = session.scalar(select(User).where(User.email == "instructor@sbu.edu.kh"))
        monk = session.scalar(select(Student).where(Student.student_code == "SBU-2025-0001"))
        seeded_section = session.scalar(
            select(Section).where(
                Section.instructor_id == instructor.id,
                Section.grade_status == "DRAFT",
            )
        )
        assert instructor is not None and monk is not None and seeded_section is not None
        section_id = str(seeded_section.id)
        student_id = str(monk.id)
        dummy_grade_id = str(uuid.uuid4())

        other_instructor = User(
            campus_id=instructor.campus_id,
            email=other_email,
            password_hash=hash_password(other_password),
            role="INSTRUCTOR",
            full_name_kh="សាស្ត្រាចារ្យ ផ្សេង",
            full_name_en="Other Instructor",
            preferred_locale="km",
            is_active=True,
            must_change_password=False,
        )
        session.add(other_instructor)
        session.commit()
        other_instructor_id = other_instructor.id

    try:
        # 1. Unauthenticated -> 401 on all M2-T5 endpoints
        anon = app.test_client()
        assert anon.get("/api/v1/instructor/me/sections").status_code == 401
        assert anon.get("/api/v1/admin/sections").status_code == 401
        assert anon.get(f"/api/v1/sections/{section_id}/grades").status_code == 401
        assert anon.put(f"/api/v1/sections/{section_id}/grades", json={"grades": []}).status_code == 401
        assert anon.post(f"/api/v1/sections/{section_id}/grades/submit").status_code == 401
        assert anon.post(f"/api/v1/sections/{section_id}/grades/return").status_code == 401
        assert anon.post(f"/api/v1/sections/{section_id}/grades/publish-lock").status_code == 401
        assert (
            anon.post(
                f"/api/v1/grades/{dummy_grade_id}/override",
                json={"letter_grade": "A", "reason": "Valid reason here"},
            ).status_code
            == 401
        )
        assert anon.get("/api/v1/student/me/grades").status_code == 401
        assert anon.get(f"/api/v1/students/{student_id}/academic-summary").status_code == 401

        # 2. STUDENT -> allowed only on /student/me/grades, 403 elsewhere
        student_client, _ = _login_client(app, "student@sbu.edu.kh")
        try:
            assert student_client.get("/api/v1/student/me/grades").status_code == 200
            assert student_client.get("/api/v1/instructor/me/sections").status_code == 403
            assert student_client.get("/api/v1/admin/sections").status_code == 403
            assert student_client.get(f"/api/v1/sections/{section_id}/grades").status_code == 403
            assert (
                student_client.put(
                    f"/api/v1/sections/{section_id}/grades",
                    json={"grades": [{"enrollment_id": str(uuid.uuid4()), "letter_grade": "A"}]},
                ).status_code
                == 403
            )
            assert student_client.post(f"/api/v1/sections/{section_id}/grades/submit").status_code == 403
            assert student_client.post(f"/api/v1/sections/{section_id}/grades/return").status_code == 403
            assert (
                student_client.post(f"/api/v1/sections/{section_id}/grades/publish-lock").status_code
                == 403
            )
            assert (
                student_client.post(
                    f"/api/v1/grades/{dummy_grade_id}/override",
                    json={"letter_grade": "A", "reason": "Unauthorized override"},
                ).status_code
                == 403
            )
            assert (
                student_client.get(f"/api/v1/students/{student_id}/academic-summary").status_code
                == 403
            )
        finally:
            student_client.post("/api/v1/auth/logout")

        # 3. Cross-instructor (unassigned) -> 403 on another instructor's section & admin endpoints
        other_client, _ = _login_client(app, other_email, other_password)
        try:
            my_sections = other_client.get("/api/v1/instructor/me/sections")
            assert my_sections.status_code == 200
            assert my_sections.get_json()["items"] == []
            assert my_sections.get_json()["total"] == 0

            assert other_client.get(f"/api/v1/sections/{section_id}/grades").status_code == 403
            assert (
                other_client.put(
                    f"/api/v1/sections/{section_id}/grades",
                    json={"grades": [{"enrollment_id": str(uuid.uuid4()), "letter_grade": "A"}]},
                ).status_code
                == 403
            )
            assert other_client.post(f"/api/v1/sections/{section_id}/grades/submit").status_code == 403
            assert other_client.post(f"/api/v1/sections/{section_id}/grades/return").status_code == 403
            assert (
                other_client.post(f"/api/v1/sections/{section_id}/grades/publish-lock").status_code
                == 403
            )
            assert other_client.get("/api/v1/admin/sections").status_code == 403
            assert other_client.get("/api/v1/student/me/grades").status_code == 403
            assert (
                other_client.get(f"/api/v1/students/{student_id}/academic-summary").status_code
                == 403
            )
        finally:
            other_client.post("/api/v1/auth/logout")
    finally:
        if other_instructor_id is not None:
            with Session(engine) as session:
                row = session.get(User, other_instructor_id)
                if row is not None:
                    session.delete(row)
                    session.commit()


def test_full_http_grading_workflow_visibility_and_audited_override(app: Flask) -> None:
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
            section_code=f"API-{uuid.uuid4().hex[:6]}",
            shift="MORNING",
            days_of_week=["MON", "WED", "FRI"],
            start_time=time(8, 0),
            end_time=time(9, 30),
            room="API-101",
            max_capacity=25,
            grade_status="DRAFT",
        )
        session.add(sec)
        session.flush()
        temp_section_id = sec.id

        enr_monk = Enrollment(
            campus_id=admin.campus_id,
            section_id=sec.id,
            student_id=monk.id,
            status="ENROLLED",
            created_by=admin.id,
        )
        enr_lay = Enrollment(
            campus_id=admin.campus_id,
            section_id=sec.id,
            student_id=lay.id,
            status="ENROLLED",
            created_by=admin.id,
        )
        session.add_all([enr_monk, enr_lay])
        session.commit()

        temp_enrollment_ids = [enr_monk.id, enr_lay.id]
        monk_id = str(monk.id)
        semester_id = str(semester.id)
        monk_eid = str(enr_monk.id)
        lay_eid = str(enr_lay.id)
        section_id = str(sec.id)

    admin_client, _ = _login_client(app, "admin@sbu.edu.kh")
    instructor_client, _ = _login_client(app, "instructor@sbu.edu.kh")
    student_client, _ = _login_client(app, "student@sbu.edu.kh")

    try:
        # 1. Instructor sees temp section in /instructor/me/sections
        inst_secs = instructor_client.get("/api/v1/instructor/me/sections")
        assert inst_secs.status_code == 200
        inst_ids = {s["id"] for s in inst_secs.get_json()["items"]}
        assert section_id in inst_ids

        # Admin filter by grade_status=DRAFT & semester_id includes temp section
        admin_drafts = admin_client.get(
            f"/api/v1/admin/sections?grade_status=DRAFT&semester_id={semester_id}"
        )
        assert admin_drafts.status_code == 200
        assert section_id in {s["id"] for s in admin_drafts.get_json()["items"]}

        # Invalid semester_id query param returns 422
        assert admin_client.get("/api/v1/admin/sections?semester_id=not-a-uuid").status_code == 422

        # Baseline student summary must NOT contain the unpublished temp enrollment
        baseline_student_resp = student_client.get("/api/v1/student/me/grades")
        assert baseline_student_resp.status_code == 200
        baseline_student_data = baseline_student_resp.get_json()
        assert baseline_student_data["student"]["student_code"] == "SBU-2025-0001"
        assert baseline_student_data["student"]["student_type"] == "MONK_NOVICE"
        assert baseline_student_data["student"]["monastic_title_kh"] == "ព្រះភិក្ខុ"
        assert monk_eid not in _all_enrollment_ids(baseline_student_data)
        baseline_gpa = baseline_student_data["summary"]["cumulative_gpa"]

        # Admin cannot bypass DRAFT -> PUBLISHED_LOCKED (409)
        bypass_resp = admin_client.post(f"/api/v1/sections/{section_id}/grades/publish-lock")
        assert bypass_resp.status_code == 409

        # 2. Instructor fetches grade sheet and saves partial draft
        sheet_resp = instructor_client.get(f"/api/v1/sections/{section_id}/grades")
        assert sheet_resp.status_code == 200
        assert len(sheet_resp.get_json()["items"]) == 2

        put_partial = instructor_client.put(
            f"/api/v1/sections/{section_id}/grades",
            json={"grades": [{"enrollment_id": monk_eid, "letter_grade": "B"}]},
        )
        assert put_partial.status_code == 200
        assert put_partial.get_json()["section"]["graded_count"] == 1

        # Incomplete submission rejected (400)
        incomplete_submit = instructor_client.post(f"/api/v1/sections/{section_id}/grades/submit")
        assert incomplete_submit.status_code == 400
        assert incomplete_submit.get_json()["error"] == "incomplete_grades"

        # Student still CANNOT see DRAFT grade
        still_hidden_draft = student_client.get("/api/v1/student/me/grades").get_json()
        assert monk_eid not in _all_enrollment_ids(still_hidden_draft)

        # 3. Instructor completes draft grades and submits (DRAFT -> SUBMITTED)
        put_rest = instructor_client.put(
            f"/api/v1/sections/{section_id}/grades",
            json={"grades": [{"enrollment_id": lay_eid, "letter_grade": "W"}]},
        )
        assert put_rest.status_code == 200

        submit_resp = instructor_client.post(f"/api/v1/sections/{section_id}/grades/submit")
        assert submit_resp.status_code == 200
        assert submit_resp.get_json()["section"]["grade_status"] == "SUBMITTED"

        # Instructor cannot edit once SUBMITTED (409)
        edit_after_submit = instructor_client.put(
            f"/api/v1/sections/{section_id}/grades",
            json={"grades": [{"enrollment_id": monk_eid, "letter_grade": "A"}]},
        )
        assert edit_after_submit.status_code == 409

        # Student STILL cannot see SUBMITTED (unpublished) grade!
        still_hidden_submitted = student_client.get("/api/v1/student/me/grades").get_json()
        assert monk_eid not in _all_enrollment_ids(still_hidden_submitted)
        assert still_hidden_submitted["summary"]["cumulative_gpa"] == baseline_gpa

        # 4. Admin returns SUBMITTED -> DRAFT with comment
        return_resp = admin_client.post(
            f"/api/v1/sections/{section_id}/grades/return",
            json={"comment": "Please verify midterm weight before final lock"},
        )
        assert return_resp.status_code == 200
        assert return_resp.get_json()["section"]["grade_status"] == "DRAFT"

        # Instructor revises monk grade B -> B+ and re-submits
        revise_resp = instructor_client.put(
            f"/api/v1/sections/{section_id}/grades",
            json={"grades": [{"enrollment_id": monk_eid, "letter_grade": "B+"}]},
        )
        assert revise_resp.status_code == 200

        resubmit_resp = instructor_client.post(f"/api/v1/sections/{section_id}/grades/submit")
        assert resubmit_resp.status_code == 200
        assert resubmit_resp.get_json()["section"]["grade_status"] == "SUBMITTED"

        # 5. Admin publishes & locks (SUBMITTED -> PUBLISHED_LOCKED)
        lock_resp = admin_client.post(f"/api/v1/sections/{section_id}/grades/publish-lock")
        assert lock_resp.status_code == 200
        lock_payload = lock_resp.get_json()
        assert lock_payload["section"]["grade_status"] == "PUBLISHED_LOCKED"

        monk_grade_item = next(
            item for item in lock_payload["items"] if item["enrollment_id"] == monk_eid
        )
        assert monk_grade_item["grade"]["is_published"] is True
        assert monk_grade_item["grade"]["letter_grade"] == "B+"
        monk_grade_id = monk_grade_item["grade"]["id"]

        # Student NOW sees published grade and Admin /students/{id}/academic-summary matches
        published_student_resp = student_client.get("/api/v1/student/me/grades")
        assert published_student_resp.status_code == 200
        published_student = published_student_resp.get_json()
        assert monk_eid in _all_enrollment_ids(published_student)
        assert "KHL-101" in _all_course_codes(published_student)

        admin_summary_resp = admin_client.get(f"/api/v1/students/{monk_id}/academic-summary")
        assert admin_summary_resp.status_code == 200
        admin_summary = admin_summary_resp.get_json()
        assert admin_summary["summary"] == published_student["summary"]
        assert admin_summary["student"]["student_code"] == "SBU-2025-0001"
        gpa_after_lock = published_student["summary"]["cumulative_gpa"]

        # 6. Post-lock override validation: missing / short reason -> 422
        missing_reason = admin_client.post(
            f"/api/v1/grades/{monk_grade_id}/override",
            json={"letter_grade": "A", "reason": "   "},
        )
        assert missing_reason.status_code == 422

        short_reason = admin_client.post(
            f"/api/v1/grades/{monk_grade_id}/override",
            json={"letter_grade": "A", "reason": "fix"},
        )
        assert short_reason.status_code == 422

        # Valid post-lock override B+ -> A with mandatory reason -> 200
        override_resp = admin_client.post(
            f"/api/v1/grades/{monk_grade_id}/override",
            json={
                "letter_grade": "A",
                "reason": "Re-graded final essay approved by academic dean",
            },
        )
        assert override_resp.status_code == 200
        override_body = override_resp.get_json()
        assert override_body["grade"]["id"] == monk_grade_id
        assert override_body["grade"]["letter_grade"] == "A"
        assert override_body["grade"]["grade_points"] == "4.0"
        assert override_body["grade"]["is_published"] is True

        # Student summary reflects updated grade and higher GPA immediately
        post_override_student = student_client.get("/api/v1/student/me/grades").get_json()
        assert post_override_student["summary"]["cumulative_gpa"] != gpa_after_lock
        khl_entry = next(
            c
            for sem in post_override_student["summary"]["semesters"]
            for c in sem["courses"]
            if c["enrollment_id"] == monk_eid
        )
        assert khl_entry["letter_grade"] == "A"
        assert khl_entry["grade_points"] == "4.0"

        # 7. Verify immutable audit_logs recorded full lifecycle + override before/after diff
        with Session(engine) as session:
            section_actions = session.scalars(
                select(AuditLog.action).where(AuditLog.entity_id == temp_section_id)
            ).all()
            assert {
                "GRADE_DRAFT_SAVED",
                "GRADE_SUBMITTED",
                "GRADE_RETURNED",
                "GRADE_LOCKED",
            } <= set(section_actions)

            override_log = session.scalar(
                select(AuditLog)
                .where(
                    AuditLog.entity_id == uuid.UUID(monk_grade_id),
                    AuditLog.action == "GRADE_OVERRIDDEN",
                )
                .order_by(AuditLog.created_at.desc())
            )
            assert override_log is not None
            assert override_log.before_data == {"letter_grade": "B+", "grade_points": "3.3"}
            assert override_log.after_data == {"letter_grade": "A", "grade_points": "4.0"}
            assert override_log.reason == "Re-graded final essay approved by academic dean"
    finally:
        admin_client.post("/api/v1/auth/logout")
        instructor_client.post("/api/v1/auth/logout")
        student_client.post("/api/v1/auth/logout")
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
