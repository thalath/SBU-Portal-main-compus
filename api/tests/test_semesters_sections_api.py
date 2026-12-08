"""Integration tests for M3-T3 Semesters & Mon-Sat Sections CRUD API with schedule guards."""

from __future__ import annotations

import uuid

from flask import Flask
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.academic import Course, Section, Semester
from app.models.campus import Campus
from app.models.user import User
from app.security.tokens import hash_password
from app.seed import DEFAULT_SEED_PASSWORD


def _login_client(app: Flask, email: str, password: str = DEFAULT_SEED_PASSWORD):
    client = app.test_client()
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, f"Login failed for {email}: {resp.get_data(as_text=True)}"
    return client, resp.get_json()["user"]


def test_semesters_and_sections_rbac_matrix(app: Flask) -> None:
    dummy_id = str(uuid.uuid4())

    anon = app.test_client()
    for path in ("/api/v1/semesters", "/api/v1/sections"):
        assert anon.get(path).status_code == 401
        assert anon.post(path, json={}).status_code == 401
        assert anon.patch(f"{path}/{dummy_id}", json={}).status_code == 401

    for email in ("instructor@sbu.edu.kh", "student@sbu.edu.kh"):
        role_client, _ = _login_client(app, email)
        try:
            for path in ("/api/v1/semesters", "/api/v1/sections"):
                get_resp = role_client.get(path)
                assert get_resp.status_code == 200
                body = get_resp.get_json()
                assert "items" in body and "total" in body
                assert body["total"] >= 1

                assert role_client.post(path, json={}).status_code == 403
                assert role_client.patch(f"{path}/{dummy_id}", json={}).status_code == 403
        finally:
            role_client.post("/api/v1/auth/logout")


def test_semesters_crud_validation_and_uniqueness(app: Flask) -> None:
    admin_client, _ = _login_client(app, "admin@sbu.edu.kh")
    engine = get_db_engine(app)
    created_semester_ids: list[uuid.UUID] = []

    try:
        # Create valid UPCOMING semester
        create_resp = admin_client.post(
            "/api/v1/semesters",
            json={
                "academic_year": "2027-2028",
                "term_number": 1,
                "start_date": "2027-10-01",
                "end_date": "2028-02-15",
                "grade_submission_deadline": "2028-02-22T17:00:00+07:00",
                "status": "UPCOMING",
            },
        )
        assert create_resp.status_code == 201, create_resp.get_data(as_text=True)
        sem = create_resp.get_json()["semester"]
        created_semester_ids.append(uuid.UUID(sem["id"]))

        assert sem["academic_year"] == "2027-2028"
        assert sem["term_number"] == 1
        assert sem["start_date"] == "2027-10-01"
        assert sem["end_date"] == "2028-02-15"
        assert sem["status"] == "UPCOMING"

        # Duplicate (campus_id, academic_year, term_number) -> 409
        dup_resp = admin_client.post(
            "/api/v1/semesters",
            json={
                "academic_year": "2027-2028",
                "term_number": 1,
                "start_date": "2027-10-01",
                "end_date": "2028-02-15",
                "grade_submission_deadline": "2028-02-22T10:00:00Z",
            },
        )
        assert dup_resp.status_code == 409

        # Validation failures -> 422
        invalid_payloads = [
            # term_number not in (1, 2)
            {
                "academic_year": "2027-2028",
                "term_number": 3,
                "start_date": "2027-10-01",
                "end_date": "2028-02-15",
                "grade_submission_deadline": "2028-02-22T10:00:00Z",
            },
            # end_date < start_date
            {
                "academic_year": "2027-2028",
                "term_number": 2,
                "start_date": "2028-05-01",
                "end_date": "2028-04-01",
                "grade_submission_deadline": "2028-05-10T10:00:00Z",
            },
            # invalid status
            {
                "academic_year": "2027-2028",
                "term_number": 2,
                "start_date": "2028-03-01",
                "end_date": "2028-07-01",
                "grade_submission_deadline": "2028-07-10T10:00:00Z",
                "status": "ARCHIVED",
            },
            # naive grade_submission_deadline (missing timezone)
            {
                "academic_year": "2027-2028",
                "term_number": 2,
                "start_date": "2028-03-01",
                "end_date": "2028-07-01",
                "grade_submission_deadline": "2028-07-10T10:00:00",
            },
            # non-consecutive academic_year
            {
                "academic_year": "2027-2029",
                "term_number": 2,
                "start_date": "2028-03-01",
                "end_date": "2028-07-01",
                "grade_submission_deadline": "2028-07-10T10:00:00Z",
            },
        ]
        for payload in invalid_payloads:
            resp = admin_client.post("/api/v1/semesters", json=payload)
            assert resp.status_code == 422, f"Expected 422 for payload={payload!r}"

        # Partial PATCH violating end_date >= start_date -> 422
        assert (
            admin_client.patch(
                f"/api/v1/semesters/{sem['id']}",
                json={"end_date": "2027-09-01"},
            ).status_code
            == 422
        )

        # Valid PATCH updating status and end_date
        patch_resp = admin_client.patch(
            f"/api/v1/semesters/{sem['id']}",
            json={
                "end_date": "2028-02-20",
                "status": "ACTIVE",
            },
        )
        assert patch_resp.status_code == 200
        patched = patch_resp.get_json()["semester"]
        assert patched["end_date"] == "2028-02-20"
        assert patched["status"] == "ACTIVE"

        # Filter by status and academic_year
        filtered = admin_client.get("/api/v1/semesters?academic_year=2027-2028&status=ACTIVE")
        assert filtered.status_code == 200
        assert [item["id"] for item in filtered.get_json()["items"]] == [sem["id"]]

        # Invalid status filter -> 422
        assert admin_client.get("/api/v1/semesters?status=INVALID").status_code == 422
    finally:
        admin_client.post("/api/v1/auth/logout")
        if created_semester_ids:
            with Session(engine) as session:
                session.execute(delete(Semester).where(Semester.id.in_(created_semester_ids)))
                session.commit()


def test_sections_crud_sbu_schedule_guards_instructor_and_filters(app: Flask) -> None:
    admin_client, _ = _login_client(app, "admin@sbu.edu.kh")
    engine = get_db_engine(app)
    created_section_ids: list[uuid.UUID] = []
    inactive_instructor_id: uuid.UUID | None = None

    try:
        with Session(engine) as session:
            pp_campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            assert pp_campus is not None
            active_sem = session.scalar(
                select(Semester).where(
                    Semester.campus_id == pp_campus.id,
                    Semester.academic_year == "2025-2026",
                    Semester.term_number == 2,
                )
            )
            pali_course = session.scalar(
                select(Course).where(
                    Course.campus_id == pp_campus.id,
                    Course.course_code == "PALI-101",
                )
            )
            instructor = session.scalar(select(User).where(User.email == "instructor@sbu.edu.kh"))
            student_user = session.scalar(select(User).where(User.email == "student@sbu.edu.kh"))
            assert (
                active_sem is not None
                and pali_course is not None
                and instructor is not None
                and student_user is not None
            )
            sem_id = str(active_sem.id)
            course_id = str(pali_course.id)
            instructor_id = str(instructor.id)
            student_user_id = str(student_user.id)

            inactive_inst = User(
                campus_id=pp_campus.id,
                email=f"inactive-inst-{uuid.uuid4().hex[:6]}@sbu.edu.kh",
                password_hash=hash_password("TempPass2026!"),
                role="INSTRUCTOR",
                full_name_kh="សាស្ត្រាចារ្យ ផ្អាក",
                full_name_en="Inactive Instructor",
                preferred_locale="km",
                is_active=False,
                must_change_password=False,
            )
            session.add(inactive_inst)
            session.commit()
            inactive_instructor_id = inactive_inst.id

        base_payload = {
            "semester_id": sem_id,
            "course_id": course_id,
            "instructor_id": instructor_id,
            "section_code": "sec-99",
            "shift": "MORNING",
            "days_of_week": ["FRI", "MON", "WED"],
            "start_time": "07:30",
            "end_time": "09:00",
            "room": "A-204",
            "max_capacity": 40,
        }

        # 1. Sunday rejection -> 422
        for bad_days in (["SUN"], ["MON", "SUN"], [], ["MON", "MON"], ["INVALID"]):
            resp = admin_client.post(
                "/api/v1/sections",
                json={**base_payload, "days_of_week": bad_days},
            )
            assert resp.status_code == 422, f"Expected 422 for days_of_week={bad_days!r}"

        # 2. Invalid shift rejection (only MORNING or AFTERNOON allowed) -> 422
        for bad_shift in ("EVENING", "NIGHT", "WEEKEND", ""):
            resp = admin_client.post(
                "/api/v1/sections",
                json={**base_payload, "shift": bad_shift},
            )
            assert resp.status_code == 422, f"Expected 422 for shift={bad_shift!r}"

        # 3. Time range validation (end_time must be strictly > start_time) -> 422
        for start_t, end_t in (("09:00", "09:00"), ("10:30", "09:00")):
            resp = admin_client.post(
                "/api/v1/sections",
                json={**base_payload, "start_time": start_t, "end_time": end_t},
            )
            assert resp.status_code == 422, f"Expected 422 for {start_t}..{end_t}"

        # 4. Capacity validation (max_capacity > 0) -> 422
        for bad_cap in (0, -5, True):
            resp = admin_client.post(
                "/api/v1/sections",
                json={**base_payload, "max_capacity": bad_cap},
            )
            assert resp.status_code == 422, f"Expected 422 for max_capacity={bad_cap!r}"

        # 5. Instructor guard: STUDENT role or inactive INSTRUCTOR rejected -> 422
        for bad_inst in (student_user_id, str(inactive_instructor_id), str(uuid.uuid4())):
            resp = admin_client.post(
                "/api/v1/sections",
                json={**base_payload, "instructor_id": bad_inst},
            )
            assert resp.status_code == 422, f"Expected 422 for instructor_id={bad_inst!r}"

        # 6. Create valid Morning Mon-Wed-Fri section -> 201
        create_resp = admin_client.post("/api/v1/sections", json=base_payload)
        assert create_resp.status_code == 201, create_resp.get_data(as_text=True)
        section = create_resp.get_json()["section"]
        created_section_ids.append(uuid.UUID(section["id"]))

        assert section["section_code"] == "SEC-99"
        assert section["shift"] == "MORNING"
        assert section["days_of_week"] == ["MON", "WED", "FRI"]
        assert section["start_time"] == "07:30"
        assert section["end_time"] == "09:00"
        assert section["room"] == "A-204"
        assert section["max_capacity"] == 40
        assert section["grade_status"] == "DRAFT"
        assert section["enrolled_count"] == 0
        assert section["instructor"]["id"] == instructor_id
        assert section["course"]["course_code"] == "PALI-101"

        # 7. Duplicate (semester_id, course_id, section_code) -> 409
        dup_resp = admin_client.post("/api/v1/sections", json=base_payload)
        assert dup_resp.status_code == 409

        # 8. Filter sections by semester_id, course_id, instructor_id, shift, grade_status
        filter_resp = admin_client.get(
            f"/api/v1/sections?semester_id={sem_id}&course_id={course_id}"
            f"&instructor_id={instructor_id}&shift=MORNING&grade_status=DRAFT"
        )
        assert filter_resp.status_code == 200
        assert [item["id"] for item in filter_resp.get_json()["items"]] == [section["id"]]

        # Invalid filter values -> 422
        assert admin_client.get("/api/v1/sections?shift=EVENING").status_code == 422
        assert admin_client.get("/api/v1/sections?grade_status=BOGUS").status_code == 422
        assert admin_client.get("/api/v1/sections?semester_id=bad").status_code == 422

        # 9. PATCH guards: partial time violation, Sunday day, tampering with grade_status -> 422
        assert (
            admin_client.patch(
                f"/api/v1/sections/{section['id']}",
                json={"start_time": "10:00"},
            ).status_code
            == 422
        )
        assert (
            admin_client.patch(
                f"/api/v1/sections/{section['id']}",
                json={"days_of_week": ["SAT", "SUN"]},
            ).status_code
            == 422
        )
        assert (
            admin_client.patch(
                f"/api/v1/sections/{section['id']}",
                json={"grade_status": "PUBLISHED_LOCKED"},
            ).status_code
            == 422
        )

        # 10. Valid PATCH switching to AFTERNOON Tue-Thu-Sat and unassigning instructor & room
        patch_resp = admin_client.patch(
            f"/api/v1/sections/{section['id']}",
            json={
                "shift": "AFTERNOON",
                "days_of_week": ["sat", "tue", "thu"],
                "start_time": "13:30",
                "end_time": "15:00",
                "instructor_id": None,
                "room": None,
                "max_capacity": 45,
            },
        )
        assert patch_resp.status_code == 200, patch_resp.get_data(as_text=True)
        patched = patch_resp.get_json()["section"]
        assert patched["shift"] == "AFTERNOON"
        assert patched["days_of_week"] == ["TUE", "THU", "SAT"]
        assert patched["start_time"] == "13:30"
        assert patched["end_time"] == "15:00"
        assert patched["instructor"] is None
        assert patched["room"] is None
        assert patched["max_capacity"] == 45
    finally:
        admin_client.post("/api/v1/auth/logout")
        with Session(engine) as session:
            if created_section_ids:
                session.execute(delete(Section).where(Section.id.in_(created_section_ids)))
            if inactive_instructor_id is not None:
                session.execute(delete(User).where(User.id == inactive_instructor_id))
            session.commit()
