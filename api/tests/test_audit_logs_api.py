"""Integration, filtering, pagination, and RBAC tests for GET /api/v1/audit-logs."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import uuid

from flask import Flask
from flask.testing import FlaskClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.grading import Enrollment, Grade
from app.models.student import Student
from app.models.user import User
from app.seed import DEFAULT_SEED_PASSWORD
from app.services import audit_service


def _login(client: FlaskClient, email: str) -> None:
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": DEFAULT_SEED_PASSWORD},
    )
    assert res.status_code == 200, res.get_json()


def test_audit_logs_rbac_and_read_only(app: Flask) -> None:
    unauth = app.test_client()
    assert unauth.get("/api/v1/audit-logs").status_code == 401

    for email in ("instructor@sbu.edu.kh", "student@sbu.edu.kh"):
        c = app.test_client()
        _login(c, email)
        assert c.get("/api/v1/audit-logs").status_code == 403

    admin = app.test_client()
    _login(admin, "admin@sbu.edu.kh")
    res = admin.get("/api/v1/audit-logs")
    assert res.status_code == 200
    body = res.get_json()
    assert isinstance(body["items"], list)
    assert isinstance(body["total"], int)
    assert body["page"] == 1
    assert body["page_size"] == 25
    assert isinstance(body["total_pages"], int)

    # Strictly read-only endpoint: no mutation routes exist
    assert admin.post("/api/v1/audit-logs", json={}).status_code == 405
    assert admin.put("/api/v1/audit-logs", json={}).status_code == 405
    assert admin.patch("/api/v1/audit-logs", json={}).status_code == 405
    assert admin.delete("/api/v1/audit-logs").status_code == 405


def test_audit_logs_query_validation(app: Flask) -> None:
    admin = app.test_client()
    _login(admin, "admin@sbu.edu.kh")

    invalid_queries = [
        "/api/v1/audit-logs?page=0",
        "/api/v1/audit-logs?page=abc",
        "/api/v1/audit-logs?page_size=0",
        "/api/v1/audit-logs?page_size=101",
        "/api/v1/audit-logs?actor_user_id=not-a-uuid",
        "/api/v1/audit-logs?student_id=not-a-uuid",
        "/api/v1/audit-logs?from=2026-99-99",
        "/api/v1/audit-logs?to=not-a-date",
        "/api/v1/audit-logs?from=2026-05-10&to=2026-05-01",
    ]
    for url in invalid_queries:
        res = admin.get(url)
        assert res.status_code == 422, f"Expected 422 for {url}, got {res.status_code}"


def test_audit_logs_filters_and_payload(app: Flask) -> None:
    admin = app.test_client()
    _login(admin, "admin@sbu.edu.kh")

    marker = f"m5t5-{uuid.uuid4().hex[:8]}"
    khmer_reason = f"កែតម្រូវពិន្ទុដោយគណៈកម្មការ {marker}"
    grade_entity_id = uuid.uuid4()
    import_entity_id = uuid.uuid4()

    with Session(get_db_engine(app)) as db:
        admin_user = db.scalar(select(User).where(User.email == "admin@sbu.edu.kh"))
        instructor_user = db.scalar(select(User).where(User.email == "instructor@sbu.edu.kh"))
        assert admin_user is not None and instructor_user is not None

        audit_service.record(
            db,
            campus_id=admin_user.campus_id,
            actor_user_id=admin_user.id,
            actor_role=admin_user.role,
            action="GRADE_OVERRIDDEN",
            entity_type="grade",
            entity_id=grade_entity_id,
            before_data={"letter_grade": "C", "grade_points": "2.0"},
            after_data={"letter_grade": "B+", "grade_points": "3.3"},
            reason=khmer_reason,
            ip_address="203.189.130.10",
        )
        audit_service.record(
            db,
            campus_id=admin_user.campus_id,
            actor_user_id=admin_user.id,
            actor_role=admin_user.role,
            action="CSV_IMPORT_COMMITTED",
            entity_type="csv_import_job",
            entity_id=import_entity_id,
            before_data={"status": "DRY_RUN"},
            after_data={"inserted_count": 50, "mode": "VALID_ONLY"},
            reason=f"Bulk import commit {marker}",
            ip_address="203.189.130.11",
        )
        audit_service.record(
            db,
            campus_id=instructor_user.campus_id,
            actor_user_id=instructor_user.id,
            actor_role=instructor_user.role,
            action="GRADE_SUBMITTED",
            entity_type="section",
            entity_id=uuid.uuid4(),
            before_data={"grade_status": "DRAFT"},
            after_data={"grade_status": "SUBMITTED"},
            reason=f"Instructor submission {marker}",
            ip_address="203.189.130.12",
        )
        db.commit()
        admin_id = str(admin_user.id)
        instructor_id = str(instructor_user.id)

    # Filter by action=GRADE_OVERRIDDEN
    res_override = admin.get(f"/api/v1/audit-logs?action=GRADE_OVERRIDDEN&q={marker}")
    assert res_override.status_code == 200
    data_override = res_override.get_json()
    assert data_override["total"] == 1
    item = data_override["items"][0]
    assert item["action"] == "GRADE_OVERRIDDEN"
    assert item["entity_type"] == "grade"
    assert item["entity_id"] == str(grade_entity_id)
    assert item["before_data"] == {"letter_grade": "C", "grade_points": "2.0"}
    assert item["after_data"] == {"letter_grade": "B+", "grade_points": "3.3"}
    assert item["reason"] == khmer_reason
    assert item["ip_address"] == "203.189.130.10"
    assert item["actor"] is not None
    assert item["actor"]["email"] == "admin@sbu.edu.kh"
    assert item["actor"]["role"] == "ADMIN"
    assert item["actor"]["full_name_kh"]
    assert item["actor"]["full_name_en"]
    assert item["created_at"]

    # Filter by entity_type (case-insensitive)
    res_entity = admin.get(f"/api/v1/audit-logs?entity_type=CSV_IMPORT_JOB&q={marker}")
    assert res_entity.status_code == 200
    data_entity = res_entity.get_json()
    assert data_entity["total"] == 1
    assert data_entity["items"][0]["action"] == "CSV_IMPORT_COMMITTED"
    assert data_entity["items"][0]["entity_id"] == str(import_entity_id)

    # Filter by actor_user_id
    res_actor = admin.get(f"/api/v1/audit-logs?actor_user_id={instructor_id}&q={marker}")
    assert res_actor.status_code == 200
    data_actor = res_actor.get_json()
    assert data_actor["total"] == 1
    assert data_actor["items"][0]["actor"]["email"] == "instructor@sbu.edu.kh"

    res_admin_actor = admin.get(f"/api/v1/audit-logs?actor_user_id={admin_id}&q={marker}")
    assert res_admin_actor.status_code == 200
    assert res_admin_actor.get_json()["total"] == 2

    # Khmer search via q
    res_khmer = admin.get(f"/api/v1/audit-logs?q=កែតម្រូវពិន្ទុដោយគណៈកម្មការ%20{marker}")
    assert res_khmer.status_code == 200
    assert res_khmer.get_json()["total"] == 1

    # Date range filter (ISO date & ISO timestamp)
    now_utc = datetime.now(timezone.utc)
    today_str = now_utc.date().isoformat()
    res_today = admin.get(f"/api/v1/audit-logs?from={today_str}&to={today_str}&q={marker}")
    assert res_today.status_code == 200
    assert res_today.get_json()["total"] == 3

    from_ts = (now_utc - timedelta(minutes=5)).isoformat().replace("+00:00", "Z")
    to_ts = (now_utc + timedelta(minutes=5)).isoformat().replace("+00:00", "Z")
    res_ts = admin.get(f"/api/v1/audit-logs?from={from_ts}&to={to_ts}&q={marker}")
    assert res_ts.status_code == 200
    assert res_ts.get_json()["total"] == 3

    # Past date window returns 0
    res_past = admin.get(f"/api/v1/audit-logs?from=2020-01-01&to=2020-01-02&q={marker}")
    assert res_past.status_code == 200
    assert res_past.get_json()["total"] == 0


def test_audit_logs_student_id_filter(app: Flask) -> None:
    admin = app.test_client()
    _login(admin, "admin@sbu.edu.kh")

    marker = f"m5t5-stu-{uuid.uuid4().hex[:8]}"
    with Session(get_db_engine(app)) as db:
        admin_user = db.scalar(select(User).where(User.email == "admin@sbu.edu.kh"))
        student_user = db.scalar(select(User).where(User.email == "student@sbu.edu.kh"))
        assert admin_user is not None and student_user is not None

        student = db.scalar(select(Student).where(Student.user_id == student_user.id))
        assert student is not None

        enrollment = db.scalar(
            select(Enrollment).where(Enrollment.student_id == student.id).limit(1)
        )
        assert enrollment is not None

        grade = db.scalar(
            select(Grade)
            .join(Enrollment, Enrollment.id == Grade.enrollment_id)
            .where(Enrollment.student_id == student.id)
            .limit(1)
        )
        assert grade is not None

        audit_service.record(
            db,
            campus_id=admin_user.campus_id,
            actor_user_id=admin_user.id,
            actor_role=admin_user.role,
            action="STUDENT_UPDATED",
            entity_type="student",
            entity_id=student.id,
            reason=f"Student profile update {marker}",
        )
        audit_service.record(
            db,
            campus_id=admin_user.campus_id,
            actor_user_id=admin_user.id,
            actor_role=admin_user.role,
            action="ENROLLMENT_UPDATED",
            entity_type="enrollment",
            entity_id=enrollment.id,
            reason=f"Enrollment update {marker}",
        )
        audit_service.record(
            db,
            campus_id=admin_user.campus_id,
            actor_user_id=admin_user.id,
            actor_role=admin_user.role,
            action="GRADE_OVERRIDDEN",
            entity_type="grade",
            entity_id=grade.id,
            reason=f"Grade override {marker}",
        )
        # Unrelated user entry with the same marker should NOT match student_id
        audit_service.record(
            db,
            campus_id=admin_user.campus_id,
            actor_user_id=admin_user.id,
            actor_role=admin_user.role,
            action="USER_UPDATED",
            entity_type="user",
            entity_id=admin_user.id,
            reason=f"Unrelated user update {marker}",
        )
        db.commit()
        student_id = str(student.id)

    res = admin.get(f"/api/v1/audit-logs?student_id={student_id}&q={marker}")
    assert res.status_code == 200
    body = res.get_json()
    assert body["total"] == 3
    entity_types = {item["entity_type"] for item in body["items"]}
    assert entity_types == {"student", "enrollment", "grade"}


def test_audit_logs_pagination(app: Flask) -> None:
    admin = app.test_client()
    _login(admin, "admin@sbu.edu.kh")

    marker = f"m5t5-page-{uuid.uuid4().hex[:8]}"
    created_ids: list[str] = []
    with Session(get_db_engine(app)) as db:
        admin_user = db.scalar(select(User).where(User.email == "admin@sbu.edu.kh"))
        assert admin_user is not None
        for idx in range(5):
            entry = audit_service.record(
                db,
                campus_id=admin_user.campus_id,
                actor_user_id=admin_user.id,
                actor_role=admin_user.role,
                action="USER_UPDATED",
                entity_type="user",
                entity_id=admin_user.id,
                reason=f"Pagination item {idx} {marker}",
            )
            created_ids.append(str(entry.id))
        db.commit()

    p1 = admin.get(f"/api/v1/audit-logs?page=1&page_size=2&q={marker}").get_json()
    p2 = admin.get(f"/api/v1/audit-logs?page=2&page_size=2&q={marker}").get_json()
    p3 = admin.get(f"/api/v1/audit-logs?page=3&page_size=2&q={marker}").get_json()

    assert p1["total"] == 5
    assert p1["total_pages"] == 3
    assert p1["page"] == 1
    assert p1["page_size"] == 2
    assert len(p1["items"]) == 2
    assert len(p2["items"]) == 2
    assert len(p3["items"]) == 1

    returned_ids = (
        [i["id"] for i in p1["items"]]
        + [i["id"] for i in p2["items"]]
        + [i["id"] for i in p3["items"]]
    )
    assert len(set(returned_ids)) == 5
    assert set(returned_ids) == set(created_ids)
