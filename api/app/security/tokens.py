"""Argon2id password hashing, JWT access tokens, opaque refresh tokens, and auth cookie helpers."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from uuid import UUID

import jwt
from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from flask import Response

ACCESS_COOKIE_NAME = "sbu_access"
REFRESH_COOKIE_NAME = "sbu_refresh"
REFRESH_COOKIE_PATH = "/api/v1/auth/refresh"
JWT_ALGORITHM = "HS256"

_password_hasher = PasswordHasher(type=Type.ID)


class InvalidTokenError(Exception):
    """Raised when an access token is missing required claims, invalid, or expired."""


@dataclass(frozen=True)
class AccessTokenPayload:
    """Validated claims extracted from an `sbu_access` JWT."""

    sub: str
    role: str
    campus_id: str
    sid: str
    iat: int
    exp: int


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(password_hash: str, plain_password: str) -> bool:
    """Verify a plaintext password against a stored Argon2id hash."""
    if not password_hash or not plain_password:
        return False
    try:
        return bool(_password_hasher.verify(password_hash, plain_password))
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    """Return True if a stored hash should be upgraded to current Argon2id parameters."""
    try:
        return bool(_password_hasher.check_needs_rehash(password_hash))
    except InvalidHashError:
        return True


def create_access_token(
    *,
    user_id: str | UUID,
    role: str,
    campus_id: str | UUID,
    session_id: str | UUID,
    secret_key: str,
    ttl_minutes: int = 15,
    now: datetime | None = None,
) -> str:
    """Sign a short-lived HS256 JWT containing user, role, campus, and session claims."""
    issued_at = now or datetime.now(timezone.utc)
    expires_at = issued_at + timedelta(minutes=ttl_minutes)
    claims = {
        "sub": str(user_id),
        "role": role,
        "campus_id": str(campus_id),
        "sid": str(session_id),
        "iat": int(issued_at.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    return jwt.encode(claims, secret_key, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str, *, secret_key: str) -> AccessTokenPayload:
    """Validate and decode an HS256 `sbu_access` JWT."""
    if not token:
        raise InvalidTokenError("Access token is empty.")
    try:
        raw = jwt.decode(
            token,
            secret_key,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "role", "campus_id", "sid", "iat", "exp"]},
        )
    except jwt.PyJWTError as exc:
        raise InvalidTokenError("Access token is invalid or expired.") from exc

    return AccessTokenPayload(
        sub=str(raw["sub"]),
        role=str(raw["role"]),
        campus_id=str(raw["campus_id"]),
        sid=str(raw["sid"]),
        iat=int(raw["iat"]),
        exp=int(raw["exp"]),
    )


def generate_refresh_token() -> str:
    """Generate a high-entropy URL-safe opaque refresh token."""
    return secrets.token_urlsafe(48)


def hash_refresh_token(raw_token: str) -> str:
    """Return the lowercase SHA-256 hex digest of an opaque refresh token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def set_auth_cookies(
    response: Response,
    *,
    access_token: str,
    refresh_token: str,
    access_ttl_minutes: int = 15,
    refresh_ttl_days: int = 7,
    secure: bool = False,
) -> None:
    """Attach `sbu_access` and `sbu_refresh` HttpOnly SameSite=Lax cookies."""
    response.set_cookie(
        ACCESS_COOKIE_NAME,
        access_token,
        max_age=access_ttl_minutes * 60,
        httponly=True,
        secure=secure,
        samesite="Lax",
        path="/",
    )
    response.set_cookie(
        REFRESH_COOKIE_NAME,
        refresh_token,
        max_age=refresh_ttl_days * 86400,
        httponly=True,
        secure=secure,
        samesite="Lax",
        path=REFRESH_COOKIE_PATH,
    )


def clear_auth_cookies(response: Response, *, secure: bool = False) -> None:
    """Clear both `sbu_access` and `sbu_refresh` cookies."""
    response.delete_cookie(
        ACCESS_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=secure,
        samesite="Lax",
    )
    response.delete_cookie(
        REFRESH_COOKIE_NAME,
        path=REFRESH_COOKIE_PATH,
        httponly=True,
        secure=secure,
        samesite="Lax",
    )
