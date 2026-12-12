"""Integration tests for M3-T4 Student Directory, Monastic/Lay Profiles & Search API."""

from __future__ import annotations

import uuid

from flask import Flask
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.academic import Faculty, Major
from app.models.audit_log import AuditLog
from app.models.campus import Campus
from app.models.student import Student, StudentIdSequence
from app.models.user import User
from app.security.tokens import hash_password
from app.seed import DEFAULT_SEED_PASSWORD


def _login_client(app: Flask, email: str, password: str = DEFAULT_SEED_PASSWORD):
    client = app.test_client()
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, f"Login failed for {email}: {resp.get_data(as_text=True)}"
    return client, resp.get_json()["user"]


def test_students_rbac_matrix_and_self_profile(app: Flask) -> None:
    dummy_id = str(uuid.uuid4())

    # 1. Unauthenticated -> 401 on all student endpoints
    anon = app.test_client()
    assert anon.get("/api/v1/students").status_code == 401
    assert anon.post("/api/v1/students", json={}).status_code == 401
    assert anon.get(f"/api/v1/students/{dummy_id}").status_code == 401
    assert anon.patch(f"/api/v1/students/{dummy_id}", json={}).status_code == 401
    assert anon.get("/api/v1/student/me/profile").status_code == 401

    # 2. INSTRUCTOR -> 403 on all admin student routes and /student/me/profile
    inst_client, _ = _login_client(app, "instructor@sbu.edu.kh")
    try:
        assert inst_client.get("/api/v1/students").status_code == 403
        assert inst_client.post("/api/v1/students", json={}).status_code == 403
        assert inst_client.get(f"/api/v1/students/{dummy_id}").status_code == 403
        assert inst_client.patch(f"/api/v1/students/{dummy_id}", json={}).status_code == 403
        assert inst_client.get("/api/v1/student/me/profile").status_code == 403
    finally:
        inst_client.post("/api/v1/auth/logout")

    # 3. ADMIN -> 403 on /student/me/profile (strictly STUDENT self-route)
    admin_client, _ = _login_client(app, "admin@sbu.edu.kh")
    try:
        assert admin_client.get("/api/v1/student/me/profile").status_code == 403
    finally:
        admin_client.post("/api/v1/auth/logout")

    # 4. STUDENT -> 403 on admin /students*, 200 on /student/me/profile returning strictly own record
    student_client, _ = _login_client(app, "student@sbu.edu.kh")
    try:
        assert student_client.get("/api/v1/students").status_code == 403
        assert student_client.post("/api/v1/students", json={}).status_code == 403
        assert student_client.get(f"/api/v1/students/{dummy_id}").status_code == 403
        assert student_client.patch(f"/api/v1/students/{dummy_id}", json={}).status_code == 403

        me_resp = student_client.get("/api/v1/student/me/profile")
        assert me_resp.status_code == 200, me_resp.get_data(as_text=True)
        student = me_resp.get_json()["student"]
        assert student["student_code"] == "SBU-2025-0001"
        assert student["student_type"] == "MONK_NOVICE"
        assert student["monastic_title_kh"] == "ព្រះភិក្ខុ"
        assert student["pagoda_name_kh"] == "វត្តឧណ្ណាលោម"
        assert student["faculty"]["code"] == "FPR"
        assert student["major"]["code"] == "BPHIL"
    finally:
        student_client.post("/api/v1/auth/logout")


def test_students_monk_and_lay_crud_validation_and_audit_logs(app: Flask) -> None:
    admin_client, admin_user = _login_client(app, "admin@sbu.edu.kh")
    engine = get_db_engine(app)
    created_student_ids: list[uuid.UUID] = []
    created_user_ids: list[uuid.UUID] = []

    try:
        with Session(engine) as session:
            pp_campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            assert pp_campus is not None
            fpsfl = session.scalar(
                select(Faculty).where(Faculty.campus_id == pp_campus.id, Faculty.code == "FPSFL")
            )
            feit = session.scalar(
                select(Faculty).where(Faculty.campus_id == pp_campus.id, Faculty.code == "FEIT")
            )
            pali_major = session.scalar(
                select(Major).where(Major.campus_id == pp_campus.id, Major.code == "PALI")
            )
            it_major = session.scalar(
                select(Major).where(Major.campus_id == pp_campus.id, Major.code == "IT")
            )
            seeded_student_user = session.scalar(
                select(User).where(User.email == "student@sbu.edu.kh")
            )
            instructor_user = session.scalar(
                select(User).where(User.email == "instructor@sbu.edu.kh")
            )
            assert (
                fpsfl is not None
                and feit is not None
                and pali_major is not None
                and it_major is not None
                and seeded_student_user is not None
                and instructor_user is not None
            )

            # Extra unlinked STUDENT user for testing valid user_id linking
            extra_student_user = User(
                campus_id=pp_campus.id,
                email=f"monk-test-{uuid.uuid4().hex[:6]}@sbu.edu.kh",
                password_hash=hash_password("TempPass2026!"),
                role="STUDENT",
                full_name_kh="សាមណេរ ពន្លឺ",
                full_name_en="Samanera Ponleu",
                preferred_locale="km",
                is_active=True,
                must_change_password=False,
            )
            session.add(extra_student_user)
            session.commit()
            created_user_ids.append(extra_student_user.id)

            fpsfl_id, feit_id = str(fpsfl.id), str(feit.id)
            pali_major_id, it_major_id = str(pali_major.id), str(it_major.id)
            extra_user_id = str(extra_student_user.id)
            already_linked_user_id = str(seeded_student_user.id)
            instructor_user_id = str(instructor_user.id)

        monk_code = f"SBU-2026-M{uuid.uuid4().hex[:4].upper()}"
        lay_code = f"SBU-2026-L{uuid.uuid4().hex[:4].upper()}"

        monk_payload = {
            "student_code": monk_code.lower(),
            "user_id": extra_user_id,
            "full_name_kh": "សាមណេរ ពន្លឺ ធម្ម",
            "full_name_en": "Samanera Ponleu Thamma",
            "gender": "MALE",
            "date_of_birth": "2005-05-12",
            "phone": "012-888-111",
            "student_type": "MONK_NOVICE",
            "monastic_title_kh": "សាមណេរ",
            "monastic_title_en": "Samanera",
            "pagoda_name_kh": "វត្តលង្កា",
            "pagoda_name_en": "Wat Langka",
            "pagoda_province": "Phnom Penh",
            "faculty_id": fpsfl_id,
            "major_id": pali_major_id,
            "degree_level": "BACHELOR",
            "generation": 21,
            "study_shift": "MORNING",
            "foundation_year_status": "IN_PROGRESS",
            "enrollment_status": "ACTIVE",
            "admission_date": "2026-10-01",
        }

        # 1. Validation guards:
        # 1a. MONK_NOVICE missing monastic title or pagoda -> 422
        missing_pagoda = {**monk_payload, "pagoda_name_kh": None, "pagoda_name_en": None}
        assert admin_client.post("/api/v1/students", json=missing_pagoda).status_code == 422
        missing_title = {**monk_payload, "monastic_title_kh": None, "monastic_title_en": None}
        assert admin_client.post("/api/v1/students", json=missing_title).status_code == 422

        # 1b. Faculty -> Major mismatch (FPSFL + IT major) -> 422
        mismatch_payload = {**monk_payload, "major_id": it_major_id}
        assert admin_client.post("/api/v1/students", json=mismatch_payload).status_code == 422

        # 1c. Invalid study_shift -> 422
        assert (
            admin_client.post(
                "/api/v1/students",
                json={**monk_payload, "study_shift": "EVENING"},
            ).status_code
            == 422
        )

        # 1d. Linking an INSTRUCTOR user -> 422; linking an already-linked STUDENT user -> 409
        assert (
            admin_client.post(
                "/api/v1/students",
                json={**monk_payload, "user_id": instructor_user_id},
            ).status_code
            == 422
        )
        assert (
            admin_client.post(
                "/api/v1/students",
                json={**monk_payload, "user_id": already_linked_user_id},
            ).status_code
            == 409
        )

        # 2. Create MONK_NOVICE student -> 201
        create_monk = admin_client.post("/api/v1/students", json=monk_payload)
        assert create_monk.status_code == 201, create_monk.get_data(as_text=True)
        monk = create_monk.get_json()["student"]
        monk_uuid = uuid.UUID(monk["id"])
        created_student_ids.append(monk_uuid)

        assert monk["student_code"] == monk_code
        assert monk["student_type"] == "MONK_NOVICE"
        assert monk["monastic_title_kh"] == "សាមណេរ"
        assert monk["pagoda_name_kh"] == "វត្តលង្កា"
        assert monk["faculty"]["code"] == "FPSFL"
        assert monk["major"]["code"] == "PALI"
        assert monk["user"]["id"] == extra_user_id

        # Duplicate student_code -> 409
        dup_code = admin_client.post(
            "/api/v1/students",
            json={**monk_payload, "user_id": None},
        )
        assert dup_code.status_code == 409

        # 3. Create LAY student -> 201
        lay_payload = {
            "student_code": lay_code,
            "full_name_kh": "ចាន់ សុភា",
            "full_name_en": "Chan Sophea",
            "gender": "FEMALE",
            "student_type": "LAY",
            "address_kh": "សង្កាត់ទឹកល្អក់ ខណ្ឌទួលគោក ភ្នំពេញ",
            "address_en": "Sangkat Tuek Laak, Khan Tuol Kouk, Phnom Penh",
            "emergency_contact_name": "Chan Dara",
            "emergency_contact_phone": "015-222-333",
            "faculty_id": feit_id,
            "major_id": it_major_id,
            "degree_level": "MASTER",
            "generation": 21,
            "study_shift": "AFTERNOON",
            "foundation_year_status": "EXEMPT",
            "enrollment_status": "ACTIVE",
        }
        create_lay = admin_client.post("/api/v1/students", json=lay_payload)
        assert create_lay.status_code == 201, create_lay.get_data(as_text=True)
        lay = create_lay.get_json()["student"]
        created_student_ids.append(uuid.UUID(lay["id"]))
        assert lay["student_type"] == "LAY"
        assert lay["address_kh"] == "សង្កាត់ទឹកល្អក់ ខណ្ឌទួលគោក ភ្នំពេញ"
        assert lay["user"] is None

        # 4. GET /api/v1/students/{id}
        detail_resp = admin_client.get(f"/api/v1/students/{monk['id']}")
        assert detail_resp.status_code == 200
        assert detail_resp.get_json()["student"]["student_code"] == monk_code
        assert admin_client.get("/api/v1/students/not-a-uuid").status_code == 404

        # 5. PATCH /api/v1/students/{id} -> updates profile, unlinks user_id, writes audit diff
        patch_resp = admin_client.patch(
            f"/api/v1/students/{monk['id']}",
            json={
                "monastic_title_kh": "ព្រះភិក្ខុ",
                "monastic_title_en": "Bhikkhu",
                "foundation_year_status": "COMPLETED",
                "enrollment_status": "ON_LEAVE",
                "user_id": None,
            },
        )
        assert patch_resp.status_code == 200, patch_resp.get_data(as_text=True)
        patched = patch_resp.get_json()["student"]
        assert patched["monastic_title_kh"] == "ព្រះភិក្ខុ"
        assert patched["foundation_year_status"] == "COMPLETED"
        assert patched["enrollment_status"] == "ON_LEAVE"
        assert patched["user"] is None

        # 6. Verify STUDENT_CREATED and STUDENT_UPDATED audit_logs entries
        with Session(engine) as session:
            logs = session.scalars(
                select(AuditLog)
                .where(
                    AuditLog.entity_type == "student",
                    AuditLog.entity_id == monk_uuid,
                )
                .order_by(AuditLog.created_at.asc())
            ).all()

        assert [log.action for log in logs] == ["STUDENT_CREATED", "STUDENT_UPDATED"]
        created_log, updated_log = logs
        assert str(created_log.actor_user_id) == admin_user["id"]
        assert created_log.before_data is None
        assert created_log.after_data["student_code"] == monk_code
        assert updated_log.before_data["foundation_year_status"] == "IN_PROGRESS"
        assert updated_log.after_data["foundation_year_status"] == "COMPLETED"
        assert updated_log.before_data["enrollment_status"] == "ACTIVE"
        assert updated_log.after_data["enrollment_status"] == "ON_LEAVE"
    finally:
        admin_client.post("/api/v1/auth/logout")
        with Session(engine) as session:
            if created_student_ids:
                session.execute(delete(Student).where(Student.id.in_(created_student_ids)))
            if created_user_ids:
                session.execute(delete(User).where(User.id.in_(created_user_ids)))
            session.commit()


def test_students_directory_search_8_facets_and_pagination(app: Flask) -> None:
    admin_client, _ = _login_client(app, "admin@sbu.edu.kh")
    engine = get_db_engine(app)
    created_student_ids: list[uuid.UUID] = []

    try:
        with Session(engine) as session:
            pp_campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            assert pp_campus is not None
            fpr = session.scalar(
                select(Faculty).where(Faculty.campus_id == pp_campus.id, Faculty.code == "FPR")
            )
            bphil = session.scalar(
                select(Major).where(Major.campus_id == pp_campus.id, Major.code == "BPHIL")
            )
            assert fpr is not None and bphil is not None
            fpr_id, bphil_id = str(fpr.id), str(bphil.id)

        # Create one extra student to verify pagination across >= 3 records
        extra_code = f"SBU-2026-P{uuid.uuid4().hex[:4].upper()}"
        extra_resp = admin_client.post(
            "/api/v1/students",
            json={
                "student_code": extra_code,
                "full_name_kh": "ភិក្ខុ រតនា វិបស្សនា",
                "full_name_en": "Bhikkhu Ratana Vipassana",
                "gender": "MALE",
                "student_type": "MONK_NOVICE",
                "monastic_title_kh": "ព្រះភិក្ខុ",
                "monastic_title_en": "Bhikkhu",
                "pagoda_name_kh": "វត្តបទុមវតី",
                "pagoda_name_en": "Wat Botum",
                "pagoda_province": "Phnom Penh",
                "faculty_id": fpr_id,
                "major_id": bphil_id,
                "degree_level": "MASTER",
                "generation": 22,
                "study_shift": "MORNING",
                "foundation_year_status": "EXEMPT",
                "enrollment_status": "GRADUATED",
            },
        )
        assert extra_resp.status_code == 201
        created_student_ids.append(uuid.UUID(extra_resp.get_json()["student"]["id"]))

        # 1. Khmer substring search
        kh_resp = admin_client.get("/api/v1/students?q=វិបស្សនា")
        assert kh_resp.status_code == 200
        assert [s["student_code"] for s in kh_resp.get_json()["items"]] == [extra_code]

        # 2. English partial search
        en_resp = admin_client.get("/api/v1/students?q=vathana")
        assert en_resp.status_code == 200
        assert [s["student_code"] for s in en_resp.get_json()["items"]] == ["SBU-2025-0001"]

        # 3. All 8 facet filters combined
        facet_resp = admin_client.get(
            f"/api/v1/students?faculty_id={fpr_id}&major_id={bphil_id}"
            "&degree_level=MASTER&generation=22&student_type=MONK_NOVICE"
            "&foundation_year_status=EXEMPT&study_shift=MORNING&enrollment_status=GRADUATED"
        )
        assert facet_resp.status_code == 200
        facet_body = facet_resp.get_json()
        assert facet_body["total"] == 1
        assert [s["student_code"] for s in facet_body["items"]] == [extra_code]

        # 4. Pagination (page=1, page_size=2 vs page=2, page_size=2)
        p1 = admin_client.get("/api/v1/students?page=1&page_size=2")
        p2 = admin_client.get("/api/v1/students?page=2&page_size=2")
        assert p1.status_code == 200 and p2.status_code == 200
        p1_body, p2_body = p1.get_json(), p2.get_json()
        assert p1_body["total"] >= 3
        assert len(p1_body["items"]) == 2
        assert len(p2_body["items"]) >= 1
        assert p1_body["page"] == 1 and p1_body["page_size"] == 2
        assert p1_body["total_pages"] >= 2
        p1_ids = {item["id"] for item in p1_body["items"]}
        p2_ids = {item["id"] for item in p2_body["items"]}
        assert p1_ids.isdisjoint(p2_ids)

        # 5. Invalid pagination / facet query params -> 422
        for bad_query in (
            "page=0",
            "page=abc",
            "page_size=0",
            "page_size=101",
            "faculty_id=bad",
            "major_id=bad",
            "degree_level=DIPLOMA",
            "generation=0",
            "student_type=GUEST",
            "foundation_year_status=UNKNOWN",
            "study_shift=NIGHT",
            "enrollment_status=DROPPED",
        ):
            assert admin_client.get(f"/api/v1/students?{bad_query}").status_code == 422, bad_query
    finally:
        admin_client.post("/api/v1/auth/logout")
        if created_student_ids:
            with Session(engine) as session:
                session.execute(delete(Student).where(Student.id.in_(created_student_ids)))
                session.commit()


def test_student_code_sequence_auto_generation_by_degree_and_year(app: Flask) -> None:
    """Verify A/B/M/D + year + 0001 sequence generation, per-degree/year resets, and collision skip."""
    admin_client, _ = _login_client(app, "admin@sbu.edu.kh")
    engine = get_db_engine(app)
    created_student_ids: list[uuid.UUID] = []
    test_years = (2038, 2039)
    campus_uuid: uuid.UUID | None = None

    try:
        with Session(engine) as session:
            pp_campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            assert pp_campus is not None
            campus_uuid = pp_campus.id
            feit = session.scalar(
                select(Faculty).where(Faculty.campus_id == pp_campus.id, Faculty.code == "FEIT")
            )
            it_major = session.scalar(
                select(Major).where(Major.campus_id == pp_campus.id, Major.code == "IT")
            )
            assert feit is not None and it_major is not None
            feit_id, it_major_id = str(feit.id), str(it_major.id)

            # Ensure clean sequence slate for isolated test years
            session.execute(
                delete(StudentIdSequence).where(
                    StudentIdSequence.campus_id == pp_campus.id,
                    StudentIdSequence.registration_year.in_(test_years),
                )
            )
            session.commit()

        base_payload = {
            "full_name_kh": "ម៉ាន់ លក្ខិណា",
            "full_name_en": "Man Leakhena",
            "gender": "FEMALE",
            "student_type": "LAY",
            "faculty_id": feit_id,
            "major_id": it_major_id,
            "generation": 22,
            "study_shift": "MORNING",
            "foundation_year_status": "IN_PROGRESS",
            "enrollment_status": "ACTIVE",
        }

        # 1. BACHELOR in 2038 -> B20380001, then B20380002 (including blank student_code="")
        b1_resp = admin_client.post(
            "/api/v1/students",
            json={**base_payload, "degree_level": "BACHELOR", "admission_date": "2038-10-01"},
        )
        assert b1_resp.status_code == 201, b1_resp.get_data(as_text=True)
        b1 = b1_resp.get_json()["student"]
        created_student_ids.append(uuid.UUID(b1["id"]))
        assert b1["student_code"] == "B20380001"

        b2_resp = admin_client.post(
            "/api/v1/students",
            json={
                **base_payload,
                "student_code": "   ",
                "degree_level": "BACHELOR",
                "admission_date": "2038-11-15",
            },
        )
        assert b2_resp.status_code == 201, b2_resp.get_data(as_text=True)
        b2 = b2_resp.get_json()["student"]
        created_student_ids.append(uuid.UUID(b2["id"]))
        assert b2["student_code"] == "B20380002"

        # 2. Separate sequence per degree level in same year: ASSOCIATE -> A, MASTER -> M, PHD -> D
        for degree_level, expected_code in (
            ("ASSOCIATE", "A20380001"),
            ("MASTER", "M20380001"),
            ("PHD", "D20380001"),
        ):
            resp = admin_client.post(
                "/api/v1/students",
                json={**base_payload, "degree_level": degree_level, "admission_date": "2038-10-05"},
            )
            assert resp.status_code == 201, resp.get_data(as_text=True)
            st = resp.get_json()["student"]
            created_student_ids.append(uuid.UUID(st["id"]))
            assert st["student_code"] == expected_code

        # 3. Separate sequence per registration year: BACHELOR in 2039 resets to B20390001
        b_next_year = admin_client.post(
            "/api/v1/students",
            json={**base_payload, "degree_level": "BACHELOR", "admission_date": "2039-01-10"},
        )
        assert b_next_year.status_code == 201, b_next_year.get_data(as_text=True)
        st_2039 = b_next_year.get_json()["student"]
        created_student_ids.append(uuid.UUID(st_2039["id"]))
        assert st_2039["student_code"] == "B20390001"

        # 4. Collision fast-forward: if manual/CSV code D20380002 & D20380003 exist, next auto PHD is D20380004
        for manual_code in ("D20380002", "D20380003"):
            m_resp = admin_client.post(
                "/api/v1/students",
                json={
                    **base_payload,
                    "student_code": manual_code,
                    "degree_level": "PHD",
                    "admission_date": "2038-10-06",
                },
            )
            assert m_resp.status_code == 201, m_resp.get_data(as_text=True)
            created_student_ids.append(uuid.UUID(m_resp.get_json()["student"]["id"]))

        d_auto = admin_client.post(
            "/api/v1/students",
            json={**base_payload, "degree_level": "PHD", "admission_date": "2038-10-07"},
        )
        assert d_auto.status_code == 201, d_auto.get_data(as_text=True)
        d_student = d_auto.get_json()["student"]
        created_student_ids.append(uuid.UUID(d_student["id"]))
        assert d_student["student_code"] == "D20380004"
    finally:
        admin_client.post("/api/v1/auth/logout")
        with Session(engine) as session:
            if created_student_ids:
                session.execute(delete(Student).where(Student.id.in_(created_student_ids)))
            if campus_uuid is not None:
                session.execute(
                    delete(StudentIdSequence).where(
                        StudentIdSequence.campus_id == campus_uuid,
                        StudentIdSequence.registration_year.in_(test_years),
                    )
                )
            session.commit()
