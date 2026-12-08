"""Integration tests for append-only audit_logs immutability and RBAC decorators."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from flask import Flask, jsonify
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.audit_log import AuditLog
from app.models.campus import Campus
from app.models.user import User, UserSession
from app.security.rbac import (
    get_current_campus_id,
    get_current_user,
    require_auth,
    require_role,
)
from app.security.tokens import (
    ACCESS_COOKIE_NAME,
    create_access_token,
    generate_refresh_token,
    hash_refresh_token,
)
from app.services import audit_service


def test_audit_service_records_and_trigger_blocks_update_and_delete(app: Flask) -> None:
    engine = get_db_engine(app)

    with Session(engine) as session:
        campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
        admin = session.scalar(select(User).where(User.email == "admin@sbu.edu.kh"))
        assert campus is not None
        assert admin is not None

        entry = audit_service.record(
            session,
            campus_id=campus.id,
            actor_user_id=admin.id,
            actor_role=admin.role,
            action="TEST_AUDIT_IMMUTABILITY",
            entity_type="user",
            entity_id=admin.id,
            before_data={"is_active": True},
            after_data={"is_active": True},
            reason="Verifying append-only trigger",
            ip_address="127.0.0.1",
        )
        session.commit()
        entry_id = entry.id

    with Session(engine) as session:
        stored = session.get(AuditLog, entry_id)
        assert stored is not None
        assert stored.action == "TEST_AUDIT_IMMUTABILITY"
        assert stored.before_data == {"is_active": True}
        assert stored.after_data == {"is_active": True}
        assert stored.created_at is not None

        with pytest.raises(DBAPIError, match="audit_logs is append-only: UPDATE is forbidden"):
            session.execute(
                text("UPDATE audit_logs SET reason = 'tampered' WHERE id = :id"),
                {"id": entry_id},
            )
        session.rollback()

        with pytest.raises(DBAPIError, match="audit_logs is append-only: DELETE is forbidden"):
            session.execute(
                text("DELETE FROM audit_logs WHERE id = :id"),
                {"id": entry_id},
            )
        session.rollback()


def test_rbac_decorators_enforce_auth_roles_and_revocation(app: Flask) -> None:
    @app.get("/api/v1/_test/me")
    @require_auth
    def test_me():
        return jsonify(
            {
                "email": get_current_user().email,
                "campus_id": str(get_current_campus_id()),
            }
        )

    @app.get("/api/v1/_test/admin-only")
    @require_role("ADMIN")
    def test_admin_only():
        return jsonify({"ok": True})

    client = app.test_client()
    engine = get_db_engine(app)

    # 1. Unauthenticated requests return 401
    assert client.get("/api/v1/_test/me").status_code == 401
    assert client.get("/api/v1/_test/admin-only").status_code == 401

    with Session(engine) as session:
        admin = session.scalar(select(User).where(User.email == "admin@sbu.edu.kh"))
        student = session.scalar(select(User).where(User.email == "student@sbu.edu.kh"))
        assert admin is not None and student is not None

        admin_session = UserSession(
            user_id=admin.id,
            refresh_token_hash=hash_refresh_token(generate_refresh_token()),
            expires_at=datetime.now(timezone.utc) + timedelta(days=7),
        )
        student_session = UserSession(
            user_id=student.id,
            refresh_token_hash=hash_refresh_token(generate_refresh_token()),
            expires_at=datetime.now(timezone.utc) + timedelta(days=7),
        )
        session.add_all([admin_session, student_session])
        session.commit()

        admin_id, admin_campus_id, admin_sid = admin.id, admin.campus_id, admin_session.id
        student_id, student_campus_id, student_sid = (
            student.id,
            student.campus_id,
            student_session.id,
        )

    secret = app.config["JWT_SECRET_KEY"]
    admin_token = create_access_token(
        user_id=admin_id,
        role="ADMIN",
        campus_id=admin_campus_id,
        session_id=admin_sid,
        secret_key=secret,
    )
    student_token = create_access_token(
        user_id=student_id,
        role="STUDENT",
        campus_id=student_campus_id,
        session_id=student_sid,
        secret_key=secret,
    )

    try:
        # 2. Valid ADMIN session accesses both endpoints and binds campus_id
        client.set_cookie(ACCESS_COOKIE_NAME, admin_token)
        me_resp = client.get("/api/v1/_test/me")
        assert me_resp.status_code == 200
        assert me_resp.get_json() == {
            "email": "admin@sbu.edu.kh",
            "campus_id": str(admin_campus_id),
        }
        assert client.get("/api/v1/_test/admin-only").status_code == 200

        # 3. Valid STUDENT session accesses @require_auth, gets 403 on ADMIN route
        client.set_cookie(ACCESS_COOKIE_NAME, student_token)
        assert client.get("/api/v1/_test/me").status_code == 200
        assert client.get("/api/v1/_test/admin-only").status_code == 403

        # 4. Revoking session immediately causes 401
        with Session(engine) as session:
            sess_row = session.get(UserSession, student_sid)
            assert sess_row is not None
            sess_row.revoked_at = datetime.now(timezone.utc)
            session.commit()

        assert client.get("/api/v1/_test/me").status_code == 401

        # 5. Deactivating user immediately causes 401 even for an unrevoked session
        client.set_cookie(ACCESS_COOKIE_NAME, admin_token)
        with Session(engine) as session:
            admin_row = session.get(User, admin_id)
            assert admin_row is not None
            admin_row.is_active = False
            session.commit()

        assert client.get("/api/v1/_test/me").status_code == 401
    finally:
        with Session(engine) as session:
            admin_row = session.get(User, admin_id)
            if admin_row is not None:
                admin_row.is_active = True
            for sid in (admin_sid, student_sid):
                row = session.get(UserSession, sid)
                if row is not None:
                    session.delete(row)
            session.commit()
