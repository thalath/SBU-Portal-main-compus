"""Application configuration loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass


DEFAULT_DATABASE_URL = "postgresql+psycopg://sbu:sbu_dev_password@db:5432/sbu_portal"


def normalize_database_url(url: str) -> str:
    """Ensure managed PaaS postgres:// / postgresql:// URLs use the psycopg v3 driver."""
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


@dataclass(frozen=True)
class Config:
    """Runtime settings for the SBU Academic Portal Flask API."""

    DATABASE_URL: str
    FLASK_ENV: str
    PORT: int
    SQLALCHEMY_ECHO: bool = False
    TESTING: bool = False

    @classmethod
    def from_env(cls) -> Config:
        raw_url = os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL)
        return cls(
            DATABASE_URL=normalize_database_url(raw_url),
            FLASK_ENV=os.environ.get("FLASK_ENV", "development"),
            PORT=int(os.environ.get("PORT", "5000")),
            SQLALCHEMY_ECHO=os.environ.get("SQLALCHEMY_ECHO", "false").lower() == "true",
            TESTING=os.environ.get("TESTING", "false").lower() == "true",
        )
