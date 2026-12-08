"""Integration tests for M3-T2 Academic Catalog CRUD API (Faculties, Majors, Courses)."""

from __future__ import annotations

import uuid

from flask import Flask
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.academic import Course, Faculty, Major
from app.models.campus import Campus
from app.seed import DEFAULT_SEED_PASSWORD


def _login_client(app: Flask, email: str, password: str = DEFAULT_SEED_PASSWORD):
    client = app.test_client()
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, f"Login failed for {email}: {resp.get_data(as_text=True)}"
    return client, resp.get_json()["user"]


def test_academic_catalog_rbac_matrix(app: Flask) -> None:
    dummy_id = str(uuid.uuid4())

    # 1. Unauthenticated -> 401 on all read and write endpoints
    anon = app.test_client()
    for path in ("/api/v1/faculties", "/api/v1/majors", "/api/v1/courses"):
        assert anon.get(path).status_code == 401
        assert anon.post(path, json={}).status_code == 401
        assert anon.patch(f"{path}/{dummy_id}", json={}).status_code == 401

    # 2. INSTRUCTOR & STUDENT -> 200 on GET catalog reads, 403 on POST/PATCH writes
    for email in ("instructor@sbu.edu.kh", "student@sbu.edu.kh"):
        role_client, _ = _login_client(app, email)
        try:
            for path in ("/api/v1/faculties", "/api/v1/majors", "/api/v1/courses"):
                get_resp = role_client.get(path)
                assert get_resp.status_code == 200
                data = get_resp.get_json()
                assert "items" in data and "total" in data
                assert data["total"] >= 1

                assert role_client.post(path, json={}).status_code == 403
                assert role_client.patch(f"{path}/{dummy_id}", json={}).status_code == 403
        finally:
            role_client.post("/api/v1/auth/logout")


def test_faculties_crud_normalization_conflicts_and_filters(app: Flask) -> None:
    admin_client, _ = _login_client(app, "admin@sbu.edu.kh")
    created_faculty_ids: list[uuid.UUID] = []

    try:
        # Seeded 4 Phnom Penh faculties are visible
        list_resp = admin_client.get("/api/v1/faculties")
        assert list_resp.status_code == 200
        list_body = list_resp.get_json()
        seeded_codes = {item["code"] for item in list_body["items"]}
        assert {"FPR", "FKL", "FEIT", "FPSFL"}.issubset(seeded_codes)

        # Create faculty with lowercase/padded code & Khmer Unicode name
        create_resp = admin_client.post(
            "/api/v1/faculties",
            json={
                "code": "  fbs-test ",
                "name_kh": "  មហាវិទ្យាល័យ ពុទ្ធសាសនាសិក្សា សាកល្បង  ",
                "name_en": "  Faculty of Buddhist Studies Test  ",
            },
        )
        assert create_resp.status_code == 201, create_resp.get_data(as_text=True)
        faculty = create_resp.get_json()["faculty"]
        created_faculty_ids.append(uuid.UUID(faculty["id"]))

        assert faculty["code"] == "FBS-TEST"
        assert faculty["name_kh"] == "មហាវិទ្យាល័យ ពុទ្ធសាសនាសិក្សា សាកល្បង"
        assert faculty["name_en"] == "Faculty of Buddhist Studies Test"
        assert faculty["is_active"] is True

        # Duplicate code (even in lowercase) -> 409
        dup_resp = admin_client.post(
            "/api/v1/faculties",
            json={
                "code": "fbs-test",
                "name_kh": "មហាវិទ្យាល័យ ស្ទួន",
                "name_en": "Duplicate Faculty",
            },
        )
        assert dup_resp.status_code == 409

        # Blank name -> 422
        blank_resp = admin_client.post(
            "/api/v1/faculties",
            json={
                "code": "FBS-BLANK",
                "name_kh": "   ",
                "name_en": "Blank Khmer Name",
            },
        )
        assert blank_resp.status_code == 422

        # Patch faculty name & deactivate
        patch_resp = admin_client.patch(
            f"/api/v1/faculties/{faculty['id']}",
            json={
                "name_en": "Faculty of Buddhist Studies Updated",
                "is_active": False,
            },
        )
        assert patch_resp.status_code == 200
        updated = patch_resp.get_json()["faculty"]
        assert updated["name_en"] == "Faculty of Buddhist Studies Updated"
        assert updated["is_active"] is False

        # Empty patch -> 422
        assert admin_client.patch(f"/api/v1/faculties/{faculty['id']}", json={}).status_code == 422

        # Patch duplicate code against seeded FPR -> 409
        assert (
            admin_client.patch(
                f"/api/v1/faculties/{faculty['id']}",
                json={"code": "fpr"},
            ).status_code
            == 409
        )

        # Filter by is_active=false and q (Khmer substring)
        inactive_resp = admin_client.get("/api/v1/faculties?is_active=false&q=ពុទ្ធសាសនាសិក្សា")
        assert inactive_resp.status_code == 200
        inactive_items = inactive_resp.get_json()["items"]
        assert [item["code"] for item in inactive_items] == ["FBS-TEST"]

        # Unknown / invalid UUID -> 404
        assert admin_client.patch("/api/v1/faculties/not-a-uuid", json={"is_active": True}).status_code == 404
        assert (
            admin_client.patch(
                f"/api/v1/faculties/{uuid.uuid4()}",
                json={"is_active": True},
            ).status_code
            == 404
        )
    finally:
        admin_client.post("/api/v1/auth/logout")
        if created_faculty_ids:
            with Session(get_db_engine(app)) as session:
                session.execute(delete(Faculty).where(Faculty.id.in_(created_faculty_ids)))
                session.commit()


def test_majors_crud_faculty_campus_scoping_and_filters(app: Flask) -> None:
    admin_client, _ = _login_client(app, "admin@sbu.edu.kh")
    engine = get_db_engine(app)
    created_major_ids: list[uuid.UUID] = []
    other_campus_id: uuid.UUID | None = None
    other_faculty_id: uuid.UUID | None = None

    try:
        with Session(engine) as session:
            pp_campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            assert pp_campus is not None
            fpr = session.scalar(
                select(Faculty).where(Faculty.campus_id == pp_campus.id, Faculty.code == "FPR")
            )
            fkl = session.scalar(
                select(Faculty).where(Faculty.campus_id == pp_campus.id, Faculty.code == "FKL")
            )
            assert fpr is not None and fkl is not None
            fpr_id, fkl_id = str(fpr.id), str(fkl.id)

            # Create a second campus + faculty to verify campus_id isolation
            other_campus = Campus(
                code=f"BTB-{uuid.uuid4().hex[:6].upper()}",
                name_kh="សាខាបាត់ដំបង",
                name_en="Battambang Branch",
            )
            session.add(other_campus)
            session.flush()
            other_faculty = Faculty(
                campus_id=other_campus.id,
                code="OTHF",
                name_kh="មហាវិទ្យាល័យ ផ្សេង",
                name_en="Other Campus Faculty",
            )
            session.add(other_faculty)
            session.commit()
            other_campus_id = other_campus.id
            other_faculty_id = other_faculty.id

        # Create major referencing another campus's faculty -> 404 (not in caller's campus)
        cross_campus_resp = admin_client.post(
            "/api/v1/majors",
            json={
                "faculty_id": str(other_faculty_id),
                "code": "CROSS-M1",
                "name_kh": "ជំនាញឆ្លងសាខា",
                "name_en": "Cross Campus Major",
            },
        )
        assert cross_campus_resp.status_code == 404

        # Create major under FPR
        create_resp = admin_client.post(
            "/api/v1/majors",
            json={
                "faculty_id": fpr_id,
                "code": "  soc-test ",
                "name_kh": "សង្គមវិទ្យា សាកល្បង",
                "name_en": "Sociology Test",
            },
        )
        assert create_resp.status_code == 201, create_resp.get_data(as_text=True)
        major = create_resp.get_json()["major"]
        created_major_ids.append(uuid.UUID(major["id"]))

        assert major["code"] == "SOC-TEST"
        assert major["faculty_id"] == fpr_id
        assert major["faculty_code"] == "FPR"

        # Duplicate major code -> 409
        dup_resp = admin_client.post(
            "/api/v1/majors",
            json={
                "faculty_id": fpr_id,
                "code": "SOC-TEST",
                "name_kh": "ជំនាញស្ទួន",
                "name_en": "Duplicate Major",
            },
        )
        assert dup_resp.status_code == 409

        # Filter majors by faculty_id
        filter_resp = admin_client.get(f"/api/v1/majors?faculty_id={fpr_id}")
        assert filter_resp.status_code == 200
        codes = {item["code"] for item in filter_resp.get_json()["items"]}
        assert "SOC-TEST" in codes
        assert "BPHIL" in codes
        assert "IT" not in codes

        # Invalid faculty_id query param -> 422
        assert admin_client.get("/api/v1/majors?faculty_id=not-a-uuid").status_code == 422

        # Patch major to move to FKL and update Khmer name
        patch_resp = admin_client.patch(
            f"/api/v1/majors/{major['id']}",
            json={
                "faculty_id": fkl_id,
                "name_kh": "អក្សរសាស្ត្រ និងសង្គមវិទ្យា",
                "is_active": False,
            },
        )
        assert patch_resp.status_code == 200
        patched = patch_resp.get_json()["major"]
        assert patched["faculty_id"] == fkl_id
        assert patched["faculty_code"] == "FKL"
        assert patched["name_kh"] == "អក្សរសាស្ត្រ និងសង្គមវិទ្យា"
        assert patched["is_active"] is False

        # Patch major with another campus's faculty -> 404
        assert (
            admin_client.patch(
                f"/api/v1/majors/{major['id']}",
                json={"faculty_id": str(other_faculty_id)},
            ).status_code
            == 404
        )
    finally:
        admin_client.post("/api/v1/auth/logout")
        with Session(engine) as session:
            if created_major_ids:
                session.execute(delete(Major).where(Major.id.in_(created_major_ids)))
            if other_faculty_id is not None:
                session.execute(delete(Faculty).where(Faculty.id == other_faculty_id))
            if other_campus_id is not None:
                session.execute(delete(Campus).where(Campus.id == other_campus_id))
            session.commit()


def test_courses_crud_decimal_credits_khmer_search_and_filters(app: Flask) -> None:
    admin_client, _ = _login_client(app, "admin@sbu.edu.kh")
    engine = get_db_engine(app)
    created_course_ids: list[uuid.UUID] = []

    try:
        with Session(engine) as session:
            pp_campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            assert pp_campus is not None
            pali_major = session.scalar(
                select(Major).where(Major.campus_id == pp_campus.id, Major.code == "PALI")
            )
            it_major = session.scalar(
                select(Major).where(Major.campus_id == pp_campus.id, Major.code == "IT")
            )
            assert pali_major is not None and it_major is not None
            pali_major_id = str(pali_major.id)
            pali_faculty_id = str(pali_major.faculty_id)
            it_major_id = str(it_major.id)

        # Credit bounds validation -> 422 for <= 0, > 12.0, >1 decimal place, boolean, non-numeric
        for bad_credits in ("0", "0.0", "-1.5", "12.1", "15", "1.25", True, "abc"):
            bad_resp = admin_client.post(
                "/api/v1/courses",
                json={
                    "major_id": pali_major_id,
                    "course_code": "PALI-BAD",
                    "title_kh": "បាលី សាកល្បង",
                    "title_en": "Invalid Credits Course",
                    "credits": bad_credits,
                },
            )
            assert bad_resp.status_code == 422, f"Expected 422 for credits={bad_credits!r}"

        # Create course with exact Decimal credits ("1.5") and Khmer Unicode title
        create_resp = admin_client.post(
            "/api/v1/courses",
            json={
                "major_id": pali_major_id,
                "course_code": "  pali-205 ",
                "title_kh": "វេយ្យាករណ៍បាលីកម្រិតខ្ពស់",
                "title_en": "Advanced Pali Grammar",
                "credits": "1.5",
            },
        )
        assert create_resp.status_code == 201, create_resp.get_data(as_text=True)
        course = create_resp.get_json()["course"]
        created_course_ids.append(uuid.UUID(course["id"]))

        assert course["course_code"] == "PALI-205"
        assert course["title_kh"] == "វេយ្យាករណ៍បាលីកម្រិតខ្ពស់"
        assert course["title_en"] == "Advanced Pali Grammar"
        assert course["credits"] == "1.5"
        assert course["major_id"] == pali_major_id
        assert course["faculty_id"] == pali_faculty_id
        assert course["is_active"] is True

        # Duplicate course_code -> 409
        dup_resp = admin_client.post(
            "/api/v1/courses",
            json={
                "major_id": it_major_id,
                "course_code": "pali-205",
                "title_kh": "មុខវិជ្ជាស្ទួន",
                "title_en": "Duplicate Course",
                "credits": "3.0",
            },
        )
        assert dup_resp.status_code == 409

        # Filter by faculty_id, major_id, q (Khmer substring), and is_active
        by_faculty = admin_client.get(f"/api/v1/courses?faculty_id={pali_faculty_id}")
        assert by_faculty.status_code == 200
        assert "PALI-205" in {item["course_code"] for item in by_faculty.get_json()["items"]}
        assert "IT-101" not in {item["course_code"] for item in by_faculty.get_json()["items"]}

        by_khmer_q = admin_client.get(
            f"/api/v1/courses?major_id={pali_major_id}&q=វេយ្យាករណ៍&is_active=true"
        )
        assert by_khmer_q.status_code == 200
        assert [item["course_code"] for item in by_khmer_q.get_json()["items"]] == [
            "PALI-101",
            "PALI-205",
        ]

        by_khmer_specific = admin_client.get(
            f"/api/v1/courses?major_id={pali_major_id}&q=កម្រិតខ្ពស់&is_active=true"
        )
        assert by_khmer_specific.status_code == 200
        assert [item["course_code"] for item in by_khmer_specific.get_json()["items"]] == [
            "PALI-205"
        ]

        # Patch course credits to boundary 12.0 and deactivate
        patch_resp = admin_client.patch(
            f"/api/v1/courses/{course['id']}",
            json={
                "credits": "12",
                "title_en": "Advanced Pali Grammar & Syntax",
                "is_active": False,
            },
        )
        assert patch_resp.status_code == 200
        patched = patch_resp.get_json()["course"]
        assert patched["credits"] == "12.0"
        assert patched["title_en"] == "Advanced Pali Grammar & Syntax"
        assert patched["is_active"] is False

        # Filter is_active=false finds deactivated course
        inactive_resp = admin_client.get("/api/v1/courses?q=PALI-205&is_active=false")
        assert inactive_resp.status_code == 200
        assert [item["course_code"] for item in inactive_resp.get_json()["items"]] == ["PALI-205"]

        # Invalid major_id / faculty_id query param -> 422
        assert admin_client.get("/api/v1/courses?major_id=bad").status_code == 422
        assert admin_client.get("/api/v1/courses?faculty_id=bad").status_code == 422
    finally:
        admin_client.post("/api/v1/auth/logout")
        if created_course_ids:
            with Session(engine) as session:
                session.execute(delete(Course).where(Course.id.in_(created_course_ids)))
                session.commit()
