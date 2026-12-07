"""Integration test for GET /api/v1/health against PostgreSQL 18."""

from __future__ import annotations

from flask.testing import FlaskClient


def test_health_returns_ok_and_phnom_penh_campus(client: FlaskClient) -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.is_json

    raw_body = response.get_data(as_text=True)
    assert "PP-MAIN" in raw_body
    assert "ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ" in raw_body

    assert response.get_json() == {
        "status": "ok",
        "db": "ok",
        "campus": {
            "code": "PP-MAIN",
            "name_kh": "ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ",
            "name_en": "Preah Sīhanouk Rāja Buddhist University — Phnom Penh Main Campus",
        },
    }
