"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass


DEFAULT_DATABASE_URL = "postgresql+psycopg://sbu:sbu_dev_password@db:5432/sbu_portal"
DEFAULT_DEV_JWT_SECRET = "dev-insecure-jwt-secret-change-in-production-32bytes"


def normalize_database_url(url: str) -> str:
    """Ensure managed PaaS postgres:// / postgresql:// URLs use the psycopg v3 driver."""
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def _parse_bool(value: str | None, *, default: bool) -> bool:
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Config:
    """Runtime settings for the SBU Academic Portal Flask API."""

    DATABASE_URL: str
    FLASK_ENV: str
    PORT: int
    JWT_SECRET_KEY: str
    COOKIE_SECURE: bool
    ACCESS_TOKEN_TTL_MINUTES: int = 15
    REFRESH_TOKEN_TTL_DAYS: int = 7
    LOGIN_RATE_LIMIT_ENABLED: bool = True
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS: int = 10
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = 300
    LOG_LEVEL: str = "INFO"
    SQLALCHEMY_ECHO: bool = False
    TESTING: bool = False

    @classmethod
    def from_env(cls) -> Config:
        raw_url = os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL)
        flask_env = os.environ.get("FLASK_ENV", "development").strip().lower()
        is_production = flask_env == "production"

        jwt_secret = os.environ.get("JWT_SECRET_KEY", "").strip()
        if is_production:
            if not jwt_secret or jwt_secret == DEFAULT_DEV_JWT_SECRET or len(jwt_secret) < 32:
                raise RuntimeError(
                    "JWT_SECRET_KEY must be set to a strong (>=32 char) secret in production."
                )
        elif not jwt_secret:
            jwt_secret = DEFAULT_DEV_JWT_SECRET

        cookie_secure = _parse_bool(
            os.environ.get("COOKIE_SECURE"),
            default=is_production,
        )

        return cls(
            DATABASE_URL=normalize_database_url(raw_url),
            FLASK_ENV=flask_env,
            PORT=int(os.environ.get("PORT", "5000")),
            JWT_SECRET_KEY=jwt_secret,
            COOKIE_SECURE=cookie_secure,
            ACCESS_TOKEN_TTL_MINUTES=int(os.environ.get("ACCESS_TOKEN_TTL_MINUTES", "15")),
            REFRESH_TOKEN_TTL_DAYS=int(os.environ.get("REFRESH_TOKEN_TTL_DAYS", "7")),
            LOGIN_RATE_LIMIT_ENABLED=_parse_bool(
                os.environ.get("LOGIN_RATE_LIMIT_ENABLED"),
                default=True,
            ),
            LOGIN_RATE_LIMIT_MAX_ATTEMPTS=int(
                os.environ.get("LOGIN_RATE_LIMIT_MAX_ATTEMPTS", "10")
            ),
            LOGIN_RATE_LIMIT_WINDOW_SECONDS=int(
                os.environ.get("LOGIN_RATE_LIMIT_WINDOW_SECONDS", "300")
            ),
            LOG_LEVEL=os.environ.get("LOG_LEVEL", "INFO").strip().upper() or "INFO",
            SQLALCHEMY_ECHO=_parse_bool(os.environ.get("SQLALCHEMY_ECHO"), default=False),
            TESTING=_parse_bool(os.environ.get("TESTING"), default=False),
        )
