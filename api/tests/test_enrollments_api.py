"""Integration tests for M3-T5 Registrar Enrollments & Section Roster API."""

from __future__ import annotations

from datetime import time
import uuid

from flask import Flask
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.academic import Course, Section, Semester
from app.models.audit_log import AuditLog
from app.models.campus import Campus
from app.models.grading import Enrollment
from app.models.student import Student
from app.models.user import User
from app.security.tokens import hash_password
from app.seed import DEFAULT_SEED_PASSWORD


def _login_client(app: Flask, email: str, password: str = DEFAULT_SEED_PASSWORD):
    client = app.test_client()
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, f"Login failed for {email}: {resp.get_data(as_text=True)}"
    return client, resp.get_json()["user"]


def test_enrollments_and_roster_rbac_matrix(app: Flask) -> None:
    engine = get_db_engine(app)
    dummy_id = str(uuid.uuid4())
    other_inst_id: uuid.UUID | None = None
    other_inst_email = f"other-inst-{uuid.uuid4().hex[:6]}@sbu.edu.kh"

    try:
        with Session(engine) as session:
            pp_campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            instructor = session.scalar(select(User).where(User.email == "instructor@sbu.edu.kh"))
            assert pp_campus is not None and instructor is not None

            assigned_section = session.scalar(
                select(Section).where(
                    Section.campus_id == pp_campus.id,
                    Section.instructor_id == instructor.id,
                )
            )
            assert assigned_section is not None
            assigned_section_id = str(assigned_section.id)

            other_inst = User(
                campus_id=pp_campus.id,
                email=other_inst_email,
                password_hash=hash_password("OtherInstPass2026!"),
                role="INSTRUCTOR",
                full_name_kh="សាស្ត្រាចារ្យ ផ្សេង",
                full_name_en="Other Instructor",
                preferred_locale="km",
                is_active=True,
                must_change_password=False,
            )
            session.add(other_inst)
            session.commit()
            other_inst_id = other_inst.id

        # 1. Unauthenticated -> 401
        anon = app.test_client()
        assert anon.get("/api/v1/enrollments").status_code == 401
        assert anon.post("/api/v1/enrollments", json={}).status_code == 401
        assert anon.patch(f"/api/v1/enrollments/{dummy_id}", json={}).status_code == 401
        assert anon.get(f"/api/v1/sections/{assigned_section_id}/roster").status_code == 401

        # 2. STUDENT -> 403 on all enrollment and roster endpoints
        student_client, _ = _login_client(app, "student@sbu.edu.kh")
        try:
            assert student_client.get("/api/v1/enrollments").status_code == 403
            assert student_client.post("/api/v1/enrollments", json={}).status_code == 403
            assert student_client.patch(f"/api/v1/enrollments/{dummy_id}", json={}).status_code == 403
            assert (
                student_client.get(f"/api/v1/sections/{assigned_section_id}/roster").status_code
                == 403
            )
        finally:
            student_client.post("/api/v1/auth/logout")

        # 3. Assigned INSTRUCTOR -> 403 on /enrollments*, 200 on assigned section roster
        inst_client, _ = _login_client(app, "instructor@sbu.edu.kh")
        try:
            assert inst_client.get("/api/v1/enrollments").status_code == 403
            assert inst_client.post("/api/v1/enrollments", json={}).status_code == 403
            assert inst_client.patch(f"/api/v1/enrollments/{dummy_id}", json={}).status_code == 403

            roster_resp = inst_client.get(f"/api/v1/sections/{assigned_section_id}/roster")
            assert roster_resp.status_code == 200, roster_resp.get_data(as_text=True)
            roster_data = roster_resp.get_json()
            assert roster_data["section"]["id"] == assigned_section_id
            assert isinstance(roster_data["roster"], list)
        finally:
            inst_client.post("/api/v1/auth/logout")

        # 4. Cross-instructor -> 403 on another instructor's section roster
        other_inst_client, _ = _login_client(app, other_inst_email, "OtherInstPass2026!")
        try:
            assert (
                other_inst_client.get(f"/api/v1/sections/{assigned_section_id}/roster").status_code
                == 403
            )
        finally:
            other_inst_client.post("/api/v1/auth/logout")
    finally:
        if other_inst_id is not None:
            with Session(engine) as session:
                session.execute(delete(User).where(User.id == other_inst_id))
                session.commit()


def test_enrollments_guards_capacity_override_drop_withdraw_roster_and_audit(app: Flask) -> None:
    admin_client, admin_user = _login_client(app, "admin@sbu.edu.kh")
    engine = get_db_engine(app)
    created_enrollment_ids: list[uuid.UUID] = []
    created_section_ids: list[uuid.UUID] = []

    try:
        with Session(engine) as session:
            pp_campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            closed_sem = session.scalar(
                select(Semester).where(
                    Semester.campus_id == pp_campus.id,
                    Semester.status == "CLOSED",
                )
            )
            active_sem = session.scalar(
                select(Semester).where(
                    Semester.campus_id == pp_campus.id,
                    Semester.status == "ACTIVE",
                )
            )
            course = session.scalar(
                select(Course).where(
                    Course.campus_id == pp_campus.id,
                    Course.course_code == "KHL-101",
                )
            )
            instructor = session.scalar(select(User).where(User.email == "instructor@sbu.edu.kh"))
            monk = session.scalar(
                select(Student).where(
                    Student.campus_id == pp_campus.id,
                    Student.student_code == "SBU-2025-0001",
                )
            )
            lay = session.scalar(
                select(Student).where(
                    Student.campus_id == pp_campus.id,
                    Student.student_code == "SBU-2025-0002",
                )
            )
            assert (
                pp_campus is not None
                and closed_sem is not None
                and active_sem is not None
                and course is not None
                and instructor is not None
                and monk is not None
                and lay is not None
            )

            # Create a closed-semester section and a tiny max_capacity=1 active section
            closed_section = Section(
                campus_id=pp_campus.id,
                semester_id=closed_sem.id,
                course_id=course.id,
                instructor_id=instructor.id,
                section_code=f"CL-{uuid.uuid4().hex[:4].upper()}",
                shift="MORNING",
                days_of_week=["MON", "WED"],
                start_time=time(7, 30),
                end_time=time(9, 0),
                room="C-101",
                max_capacity=20,
                grade_status="DRAFT",
            )
            small_section = Section(
                campus_id=pp_campus.id,
                semester_id=active_sem.id,
                course_id=course.id,
                instructor_id=instructor.id,
                section_code=f"SM-{uuid.uuid4().hex[:4].upper()}",
                shift="AFTERNOON",
                days_of_week=["TUE", "THU"],
                start_time=time(13, 30),
                end_time=time(15, 0),
                room="B-102",
                max_capacity=1,
                grade_status="DRAFT",
            )
            session.add_all([closed_section, small_section])
            session.commit()
            created_section_ids.extend([closed_section.id, small_section.id])

            closed_sec_id = str(closed_section.id)
            small_sec_id = str(small_section.id)
            active_sem_id = str(active_sem.id)
            monk_id = str(monk.id)
            lay_id = str(lay.id)

        # 1. Closed semester guard -> 409
        closed_resp = admin_client.post(
            "/api/v1/enrollments",
            json={"section_id": closed_sec_id, "student_id": monk_id},
        )
        assert closed_resp.status_code == 409
        assert closed_resp.get_json()["error"] == "semester_closed"

        # 2. First enrollment into max_capacity=1 section succeeds with capacity_warning=False
        enr1_resp = admin_client.post(
            "/api/v1/enrollments",
            json={"section_id": small_sec_id, "student_id": monk_id},
        )
        assert enr1_resp.status_code == 201, enr1_resp.get_data(as_text=True)
        enr1_body = enr1_resp.get_json()
        assert enr1_body["capacity_warning"] is False
        enr1 = enr1_body["enrollment"]
        enr1_uuid = uuid.UUID(enr1["id"])
        created_enrollment_ids.append(enr1_uuid)
        assert enr1["status"] == "ENROLLED"
        assert enr1["dropped_at"] is None
        assert enr1["student"]["student_code"] == "SBU-2025-0001"

        # 3. Duplicate (section_id, student_id) -> 409
        dup_resp = admin_client.post(
            "/api/v1/enrollments",
            json={"section_id": small_sec_id, "student_id": monk_id},
        )
        assert dup_resp.status_code == 409
        assert dup_resp.get_json()["error"] == "enrollment_already_exists"

        # 4. Capacity guard: second student without override_capacity -> 409 section_at_capacity
        at_cap_resp = admin_client.post(
            "/api/v1/enrollments",
            json={"section_id": small_sec_id, "student_id": lay_id},
        )
        assert at_cap_resp.status_code == 409
        at_cap_body = at_cap_resp.get_json()
        assert at_cap_body["error"] == "section_at_capacity"

        # 5. Capacity override: override_capacity=True -> 201 with capacity_warning=True
        over_resp = admin_client.post(
            "/api/v1/enrollments",
            json={
                "section_id": small_sec_id,
                "student_id": lay_id,
                "override_capacity": True,
            },
        )
        assert over_resp.status_code == 201, over_resp.get_data(as_text=True)
        over_body = over_resp.get_json()
        assert over_body["capacity_warning"] is True
        enr2 = over_body["enrollment"]
        created_enrollment_ids.append(uuid.UUID(enr2["id"]))

        # 6. List enrollments with filters & pagination
        list_resp = admin_client.get(
            f"/api/v1/enrollments?section_id={small_sec_id}&semester_id={active_sem_id}&status=ENROLLED"
        )
        assert list_resp.status_code == 200
        list_body = list_resp.get_json()
        assert list_body["total"] == 2
        assert list_body["page"] == 1

        by_student = admin_client.get(f"/api/v1/enrollments?student_id={monk_id}&section_id={small_sec_id}")
        assert by_student.status_code == 200
        assert [item["id"] for item in by_student.get_json()["items"]] == [enr1["id"]]

        # Invalid query params -> 422
        assert admin_client.get("/api/v1/enrollments?status=BOGUS").status_code == 422
        assert admin_client.get("/api/v1/enrollments?section_id=bad").status_code == 422

        # 7. Section roster includes MONK_NOVICE monastic title & pagoda for assigned instructor
        inst_client, _ = _login_client(app, "instructor@sbu.edu.kh")
        try:
            roster_resp = inst_client.get(f"/api/v1/sections/{small_sec_id}/roster")
            assert roster_resp.status_code == 200
            roster_body = roster_resp.get_json()
            assert roster_body["total"] == 2
            assert roster_body["section"]["enrolled_count"] == 2
            by_code = {entry["student"]["student_code"]: entry for entry in roster_body["roster"]}
            assert by_code["SBU-2025-0001"]["student"]["student_type"] == "MONK_NOVICE"
            assert by_code["SBU-2025-0001"]["student"]["monastic_title_kh"] == "ព្រះភិក្ខុ"
            assert by_code["SBU-2025-0001"]["student"]["pagoda_name_kh"] == "វត្តឧណ្ណាលោម"
        finally:
            inst_client.post("/api/v1/auth/logout")

        # 8. PATCH enrollment: ENROLLED -> DROPPED sets dropped_at; roster hides DROPPED by default
        drop_resp = admin_client.patch(
            f"/api/v1/enrollments/{enr1['id']}",
            json={"status": "DROPPED"},
        )
        assert drop_resp.status_code == 200, drop_resp.get_data(as_text=True)
        dropped = drop_resp.get_json()["enrollment"]
        assert dropped["status"] == "DROPPED"
        assert dropped["dropped_at"] is not None

        roster_after_drop = admin_client.get(f"/api/v1/sections/{small_sec_id}/roster")
        assert roster_after_drop.status_code == 200
        assert [e["student"]["student_code"] for e in roster_after_drop.get_json()["roster"]] == [
            "SBU-2025-0002"
        ]
        roster_with_dropped = admin_client.get(
            f"/api/v1/sections/{small_sec_id}/roster?include_dropped=true"
        )
        assert roster_with_dropped.status_code == 200
        assert roster_with_dropped.get_json()["total"] == 2

        # 9. PATCH enrollment: DROPPED -> ENROLLED clears dropped_at, then -> WITHDRAWN
        reenroll_resp = admin_client.patch(
            f"/api/v1/enrollments/{enr1['id']}",
            json={"status": "ENROLLED"},
        )
        assert reenroll_resp.status_code == 200
        assert reenroll_resp.get_json()["enrollment"]["dropped_at"] is None

        withdraw_resp = admin_client.patch(
            f"/api/v1/enrollments/{enr1['id']}",
            json={"status": "WITHDRAWN"},
        )
        assert withdraw_resp.status_code == 200
        assert withdraw_resp.get_json()["enrollment"]["status"] == "WITHDRAWN"

        # 10. Verify ENROLLMENT_CREATED and ENROLLMENT_UPDATED entries in audit_logs
        with Session(engine) as session:
            logs = session.scalars(
                select(AuditLog)
                .where(
                    AuditLog.entity_type == "enrollment",
                    AuditLog.entity_id == enr1_uuid,
                )
                .order_by(AuditLog.created_at.asc())
            ).all()

        assert [log.action for log in logs] == [
            "ENROLLMENT_CREATED",
            "ENROLLMENT_UPDATED",
            "ENROLLMENT_UPDATED",
            "ENROLLMENT_UPDATED",
        ]
        assert str(logs[0].actor_user_id) == admin_user["id"]
        assert logs[0].before_data is None
        assert logs[0].after_data["status"] == "ENROLLED"
        assert logs[1].before_data["status"] == "ENROLLED"
        assert logs[1].after_data["status"] == "DROPPED"
        assert logs[1].after_data["dropped_at"] is not None
        assert logs[3].before_data["status"] == "ENROLLED"
        assert logs[3].after_data["status"] == "WITHDRAWN"
    finally:
        admin_client.post("/api/v1/auth/logout")
        with Session(engine) as session:
            if created_enrollment_ids:
                session.execute(
                    delete(Enrollment).where(Enrollment.id.in_(created_enrollment_ids))
                )
            if created_section_ids:
                session.execute(delete(Section).where(Section.id.in_(created_section_ids)))
            session.commit()
