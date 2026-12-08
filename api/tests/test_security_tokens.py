"""Unit tests for Argon2id password hashing, JWT tokens, refresh hashing, cookies, and security config."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import uuid

import pytest
from flask import Response

from app.config import Config
from app.security.tokens import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    REFRESH_COOKIE_PATH,
    InvalidTokenError,
    clear_auth_cookies,
    create_access_token,
    decode_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    set_auth_cookies,
    verify_password,
)


def test_password_hash_and_verify_round_trip() -> None:
    hashed = hash_password("Sbu-Monastic-2026!")

    assert hashed.startswith("$argon2id$")
    assert verify_password(hashed, "Sbu-Monastic-2026!") is True
    assert verify_password(hashed, "wrong-password") is False
    assert verify_password("not-a-valid-hash", "Sbu-Monastic-2026!") is False


def test_access_token_round_trip_and_expiry() -> None:
    user_id = str(uuid.uuid4())
    campus_id = str(uuid.uuid4())
    session_id = str(uuid.uuid4())
    secret = "test-jwt-secret-key-at-least-32-bytes-long"

    token = create_access_token(
        user_id=user_id,
        role="ADMIN",
        campus_id=campus_id,
        session_id=session_id,
        secret_key=secret,
        ttl_minutes=15,
    )

    payload = decode_access_token(token, secret_key=secret)
    assert payload.sub == user_id
    assert payload.role == "ADMIN"
    assert payload.campus_id == campus_id
    assert payload.sid == session_id
    assert payload.exp > payload.iat

    with pytest.raises(InvalidTokenError):
        decode_access_token(token, secret_key="wrong-secret-key-at-least-32-bytes")

    expired_token = create_access_token(
        user_id=user_id,
        role="STUDENT",
        campus_id=campus_id,
        session_id=session_id,
        secret_key=secret,
        ttl_minutes=15,
        now=datetime.now(timezone.utc) - timedelta(minutes=20),
    )
    with pytest.raises(InvalidTokenError):
        decode_access_token(expired_token, secret_key=secret)


def test_refresh_token_generation_and_sha256_hashing() -> None:
    raw_a = generate_refresh_token()
    raw_b = generate_refresh_token()

    assert len(raw_a) >= 48
    assert raw_a != raw_b

    digest_1 = hash_refresh_token(raw_a)
    digest_2 = hash_refresh_token(raw_a)
    assert digest_1 == digest_2
    assert len(digest_1) == 64
    assert all(ch in "0123456789abcdef" for ch in digest_1)


def test_auth_cookie_set_and_clear_headers() -> None:
    response = Response("ok")
    set_auth_cookies(
        response,
        access_token="access-jwt-value",
        refresh_token="refresh-opaque-value",
        access_ttl_minutes=15,
        refresh_ttl_days=7,
        secure=True,
    )

    cookies = response.headers.getlist("Set-Cookie")
    assert len(cookies) == 2

    access_header = next(c for c in cookies if c.startswith(f"{ACCESS_COOKIE_NAME}="))
    refresh_header = next(c for c in cookies if c.startswith(f"{REFRESH_COOKIE_NAME}="))

    assert "HttpOnly" in access_header
    assert "SameSite=Lax" in access_header
    assert "Secure" in access_header
    assert "Path=/" in access_header
    assert "Max-Age=900" in access_header

    assert "HttpOnly" in refresh_header
    assert "SameSite=Lax" in refresh_header
    assert "Secure" in refresh_header
    assert f"Path={REFRESH_COOKIE_PATH}" in refresh_header
    assert "Max-Age=604800" in refresh_header

    cleared = Response("bye")
    clear_auth_cookies(cleared, secure=True)
    clear_cookies = cleared.headers.getlist("Set-Cookie")
    assert any(c.startswith(f"{ACCESS_COOKIE_NAME}=;") and "Max-Age=0" in c for c in clear_cookies)
    assert any(
        c.startswith(f"{REFRESH_COOKIE_NAME}=;")
        and f"Path={REFRESH_COOKIE_PATH}" in c
        and "Max-Age=0" in c
        for c in clear_cookies
    )


def test_config_rejects_default_jwt_secret_in_production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FLASK_ENV", "production")
    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)

    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        Config.from_env()

    monkeypatch.setenv("JWT_SECRET_KEY", "prod-secret-key-with-sufficient-length-32chars")
    cfg = Config.from_env()
    assert cfg.COOKIE_SECURE is True
    assert cfg.ACCESS_TOKEN_TTL_MINUTES == 15
    assert cfg.REFRESH_TOKEN_TTL_DAYS == 7
