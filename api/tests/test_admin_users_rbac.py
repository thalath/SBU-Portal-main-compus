"""Integration tests for ADMIN-only /api/v1/admin/users RBAC matrix and instant session revocation."""

from __future__ import annotations

import uuid

from flask import Flask
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.audit_log import AuditLog
from app.models.user import User
from app.seed import DEFAULT_SEED_PASSWORD


def _login_client(app: Flask, email: str, password: str = DEFAULT_SEED_PASSWORD):
    client = app.test_client()
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, f"Login failed for {email}: {resp.get_data(as_text=True)}"
    return client, resp.get_json()["user"]


def test_admin_users_rbac_matrix(app: Flask) -> None:
    dummy_id = str(uuid.uuid4())
    create_payload = {
        "email": "rbac-test@sbu.edu.kh",
        "role": "INSTRUCTOR",
        "full_name_kh": "សាស្ត្រាចារ្យ សាកល្បង",
        "full_name_en": "Test Instructor",
        "temporary_password": "TempPassword2026!",
    }

    # 1. Unauthenticated -> 401 on all endpoints
    anon = app.test_client()
    assert anon.get("/api/v1/admin/users").status_code == 401
    assert anon.post("/api/v1/admin/users", json=create_payload).status_code == 401
    assert (
        anon.patch(f"/api/v1/admin/users/{dummy_id}", json={"is_active": False}).status_code == 401
    )

    # 2. INSTRUCTOR & STUDENT -> 403 on all admin user endpoints
    for email in ("instructor@sbu.edu.kh", "student@sbu.edu.kh"):
        role_client, _ = _login_client(app, email)
        try:
            assert role_client.get("/api/v1/admin/users").status_code == 403
            assert role_client.post("/api/v1/admin/users", json=create_payload).status_code == 403
            assert (
                role_client.patch(
                    f"/api/v1/admin/users/{dummy_id}",
                    json={"is_active": False},
                ).status_code
                == 403
            )
        finally:
            role_client.post("/api/v1/auth/logout")

    # 3. ADMIN -> 200 listing seeded PP-MAIN accounts
    admin_client, _ = _login_client(app, "admin@sbu.edu.kh")
    try:
        list_resp = admin_client.get("/api/v1/admin/users")
        assert list_resp.status_code == 200
        body = list_resp.get_json()
        emails = {u["email"] for u in body["items"]}
        assert {"admin@sbu.edu.kh", "instructor@sbu.edu.kh", "student@sbu.edu.kh"} <= emails
        assert body["total"] == len(body["items"])
    finally:
        admin_client.post("/api/v1/auth/logout")


def test_admin_create_and_deactivate_user_revokes_sessions_and_audits(app: Flask) -> None:
    admin_client, admin_user = _login_client(app, "admin@sbu.edu.kh")
    unique_email = f"temp.instructor.{uuid.uuid4().hex[:8]}@sbu.edu.kh"
    temp_password = "TempInstructor2026!"
    created_user_id: uuid.UUID | None = None

    try:
        # Admin cannot deactivate themselves
        self_deactivate = admin_client.patch(
            f"/api/v1/admin/users/{admin_user['id']}",
            json={"is_active": False},
        )
        assert self_deactivate.status_code == 400

        # Admin creates a new INSTRUCTOR account
        create_resp = admin_client.post(
            "/api/v1/admin/users",
            json={
                "email": unique_email,
                "role": "INSTRUCTOR",
                "full_name_kh": "សាស្ត្រាចារ្យ វិបុល ដារ៉ា",
                "full_name_en": "Prof. Vibol Dara",
                "temporary_password": temp_password,
            },
        )
        assert create_resp.status_code == 201
        created = create_resp.get_json()["user"]
        created_user_id = uuid.UUID(created["id"])
        assert created["email"] == unique_email
        assert created["role"] == "INSTRUCTOR"
        assert created["is_active"] is True
        assert created["must_change_password"] is True
        assert "password_hash" not in created

        # Duplicate email -> 409
        dup_resp = admin_client.post(
            "/api/v1/admin/users",
            json={
                "email": unique_email,
                "role": "INSTRUCTOR",
                "full_name_kh": "សាស្ត្រាចារ្យ វិបុល ដារ៉ា",
                "full_name_en": "Prof. Vibol Dara",
                "temporary_password": temp_password,
            },
        )
        assert dup_resp.status_code == 409

        # New instructor signs in from a separate client session
        instructor_client, _ = _login_client(app, unique_email, temp_password)
        assert instructor_client.get("/api/v1/auth/me").status_code == 200

        # Admin deactivates the instructor
        deactivate_resp = admin_client.patch(
            f"/api/v1/admin/users/{created_user_id}",
            json={"is_active": False},
        )
        assert deactivate_resp.status_code == 200
        assert deactivate_resp.get_json()["user"]["is_active"] is False

        # Existing instructor access cookie and refresh cookie immediately fail with 401
        assert instructor_client.get("/api/v1/auth/me").status_code == 401
        assert instructor_client.post("/api/v1/auth/refresh").status_code == 401

        # Re-login while inactive also fails with 401
        relogin = app.test_client().post(
            "/api/v1/auth/login",
            json={"email": unique_email, "password": temp_password},
        )
        assert relogin.status_code == 401

        # Verify immutable audit_logs recorded USER_CREATED and USER_DEACTIVATED
        engine = get_db_engine(app)
        with Session(engine) as session:
            logs = session.scalars(
                select(AuditLog)
                .where(AuditLog.entity_id == created_user_id)
                .order_by(AuditLog.created_at.asc())
            ).all()
            actions = [log.action for log in logs]
            assert "USER_CREATED" in actions
            assert "USER_DEACTIVATED" in actions

            deact_log = next(log for log in logs if log.action == "USER_DEACTIVATED")
            assert deact_log.before_data is not None and deact_log.before_data["is_active"] is True
            assert deact_log.after_data is not None and deact_log.after_data["is_active"] is False
    finally:
        admin_client.post("/api/v1/auth/logout")
        if created_user_id is not None:
            engine = get_db_engine(app)
            with Session(engine) as session:
                row = session.get(User, created_user_id)
                if row is not None:
                    session.delete(row)
                    session.commit()
