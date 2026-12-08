"""Integration tests for /api/v1/auth/* endpoints against PostgreSQL 18."""

from __future__ import annotations

from flask import Flask
from flask.testing import FlaskClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.audit_log import AuditLog
from app.models.user import User, UserSession
from app.seed import DEFAULT_SEED_PASSWORD
from app.security.tokens import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    REFRESH_COOKIE_PATH,
    hash_password,
)


def _extract_cookie_value(headers: list[str], name: str) -> str:
    prefix = f"{name}="
    for header in headers:
        if header.startswith(prefix):
            return header[len(prefix) :].split(";", 1)[0]
    raise AssertionError(f"Cookie {name!r} not found in Set-Cookie headers: {headers}")


def test_login_me_and_cookie_flags(client: FlaskClient) -> None:
    # Unauthenticated /me returns 401
    assert client.get("/api/v1/auth/me").status_code == 401

    # Invalid payload returns 422
    bad_payload = client.post("/api/v1/auth/login", json={"email": "not-an-email", "password": ""})
    assert bad_payload.status_code == 422

    # Wrong password returns 401
    wrong = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@sbu.edu.kh", "password": "wrong-password"},
    )
    assert wrong.status_code == 401

    # Valid login sets HttpOnly SameSite=Lax cookies and returns sanitized user payload
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "ADMIN@sbu.edu.kh", "password": DEFAULT_SEED_PASSWORD},
    )
    assert login_resp.status_code == 200
    body = login_resp.get_json()
    assert body["user"]["email"] == "admin@sbu.edu.kh"
    assert body["user"]["role"] == "ADMIN"
    assert "password_hash" not in body["user"]

    set_cookies = login_resp.headers.getlist("Set-Cookie")
    access_hdr = next(c for c in set_cookies if c.startswith(f"{ACCESS_COOKIE_NAME}="))
    refresh_hdr = next(c for c in set_cookies if c.startswith(f"{REFRESH_COOKIE_NAME}="))
    assert "HttpOnly" in access_hdr and "SameSite=Lax" in access_hdr
    assert (
        "HttpOnly" in refresh_hdr
        and "SameSite=Lax" in refresh_hdr
        and f"Path={REFRESH_COOKIE_PATH}" in refresh_hdr
    )

    me_resp = client.get("/api/v1/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.get_json()["user"]["email"] == "admin@sbu.edu.kh"

    # Cleanup session via logout
    assert client.post("/api/v1/auth/logout").status_code == 200


def test_refresh_rotates_token_and_blocks_replay(client: FlaskClient) -> None:
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "instructor@sbu.edu.kh", "password": DEFAULT_SEED_PASSWORD},
    )
    assert login_resp.status_code == 200
    old_refresh = _extract_cookie_value(
        login_resp.headers.getlist("Set-Cookie"),
        REFRESH_COOKIE_NAME,
    )

    refresh_resp = client.post("/api/v1/auth/refresh")
    assert refresh_resp.status_code == 200
    assert refresh_resp.get_json()["user"]["email"] == "instructor@sbu.edu.kh"
    new_refresh = _extract_cookie_value(
        refresh_resp.headers.getlist("Set-Cookie"),
        REFRESH_COOKIE_NAME,
    )
    assert new_refresh != old_refresh

    # New session works on /me
    assert client.get("/api/v1/auth/me").status_code == 200

    # Replaying old refresh token fails with 401
    client.set_cookie(REFRESH_COOKIE_NAME, old_refresh, path=REFRESH_COOKIE_PATH)
    replay_resp = client.post("/api/v1/auth/refresh")
    assert replay_resp.status_code == 401


def test_logout_revokes_session_immediately(app: Flask, client: FlaskClient) -> None:
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "student@sbu.edu.kh", "password": DEFAULT_SEED_PASSWORD},
    )
    assert login_resp.status_code == 200
    old_access = _extract_cookie_value(
        login_resp.headers.getlist("Set-Cookie"),
        ACCESS_COOKIE_NAME,
    )

    logout_resp = client.post("/api/v1/auth/logout")
    assert logout_resp.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401

    # Even if an attacker replays the captured pre-logout access cookie, DB revocation blocks it
    client.set_cookie(ACCESS_COOKIE_NAME, old_access)
    assert client.get("/api/v1/auth/me").status_code == 401

    engine = get_db_engine(app)
    with Session(engine) as session:
        user = session.scalar(select(User).where(User.email == "student@sbu.edu.kh"))
        assert user is not None
        revoked_count = len(
            session.scalars(
                select(UserSession).where(
                    UserSession.user_id == user.id,
                    UserSession.revoked_at.is_not(None),
                )
            ).all()
        )
        assert revoked_count >= 1


def test_change_password_and_locale_preferences(app: Flask, client: FlaskClient) -> None:
    engine = get_db_engine(app)
    new_password = "NewSbuPassword2026!"

    # Mark student as must_change_password=True before login
    with Session(engine) as session:
        student = session.scalar(select(User).where(User.email == "student@sbu.edu.kh"))
        assert student is not None
        student_id = student.id
        student.must_change_password = True
        session.commit()

    try:
        login_resp = client.post(
            "/api/v1/auth/login",
            json={"email": "student@sbu.edu.kh", "password": DEFAULT_SEED_PASSWORD},
        )
        assert login_resp.status_code == 200
        assert login_resp.get_json()["user"]["must_change_password"] is True

        # Wrong current password -> 400
        bad_curr = client.post(
            "/api/v1/auth/change-password",
            json={"current_password": "wrong-password", "new_password": new_password},
        )
        assert bad_curr.status_code == 400

        # Valid password change clears must_change_password and writes audit entry
        ok_change = client.post(
            "/api/v1/auth/change-password",
            json={
                "current_password": DEFAULT_SEED_PASSWORD,
                "new_password": new_password,
            },
        )
        assert ok_change.status_code == 200
        assert ok_change.get_json()["user"]["must_change_password"] is False

        with Session(engine) as session:
            audit = session.scalar(
                select(AuditLog)
                .where(
                    AuditLog.entity_id == student_id,
                    AuditLog.action == "PASSWORD_CHANGED",
                )
                .order_by(AuditLog.created_at.desc())
            )
            assert audit is not None

        # Update preferred_locale to "en" and reject invalid locale
        bad_locale = client.patch(
            "/api/v1/auth/me/preferences",
            json={"preferred_locale": "fr"},
        )
        assert bad_locale.status_code == 422

        ok_locale = client.patch(
            "/api/v1/auth/me/preferences",
            json={"preferred_locale": "en"},
        )
        assert ok_locale.status_code == 200
        assert ok_locale.get_json()["user"]["preferred_locale"] == "en"

        # Verify persisted across /me and login with new password
        assert client.get("/api/v1/auth/me").get_json()["user"]["preferred_locale"] == "en"
        assert client.post("/api/v1/auth/logout").status_code == 200

        relogin = client.post(
            "/api/v1/auth/login",
            json={"email": "student@sbu.edu.kh", "password": new_password},
        )
        assert relogin.status_code == 200
        assert relogin.get_json()["user"]["preferred_locale"] == "en"
        assert client.post("/api/v1/auth/logout").status_code == 200
    finally:
        with Session(engine) as session:
            student = session.get(User, student_id)
            if student is not None:
                student.password_hash = hash_password(DEFAULT_SEED_PASSWORD)
                student.must_change_password = False
                student.preferred_locale = "km"
                session.commit()
