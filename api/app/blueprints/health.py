"""Health check and OpenAPI specification endpoints."""

from __future__ import annotations

from pathlib import Path

from flask import Blueprint, Response, jsonify
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app import get_db_session
from app.models.campus import Campus

health_bp = Blueprint("health", __name__, url_prefix="/api/v1")

DEFAULT_CAMPUS_CODE = "PP-MAIN"
OPENAPI_SPEC_PATH = Path(__file__).resolve().parents[2] / "openapi.yaml"


@health_bp.get("/health")
def get_health() -> tuple[Response, int]:
    """Verify PostgreSQL 18 connectivity and return seeded Phnom Penh campus info."""
    try:
        session = get_db_session()
        campus = session.scalar(
            select(Campus).where(
                Campus.code == DEFAULT_CAMPUS_CODE,
                Campus.is_active.is_(True),
            )
        )
    except SQLAlchemyError:
        return (
            jsonify(
                {
                    "status": "degraded",
                    "db": "error",
                    "campus": None,
                }
            ),
            503,
        )

    if campus is None:
        return (
            jsonify(
                {
                    "status": "degraded",
                    "db": "ok",
                    "campus": None,
                }
            ),
            503,
        )

    return (
        jsonify(
            {
                "status": "ok",
                "db": "ok",
                "campus": {
                    "code": campus.code,
                    "name_kh": campus.name_kh,
                    "name_en": campus.name_en,
                },
            }
        ),
        200,
    )


@health_bp.get("/openapi.yaml")
def get_openapi_yaml() -> Response:
    """Serve the manual OpenAPI 3.1 specification."""
    spec_text = OPENAPI_SPEC_PATH.read_text(encoding="utf-8")
    return Response(spec_text, status=200, mimetype="application/yaml; charset=utf-8")
