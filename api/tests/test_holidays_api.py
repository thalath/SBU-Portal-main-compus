"""Integration and RBAC tests for /api/v1/holidays CRUD endpoints."""

from __future__ import annotations

import uuid

from flask import Flask
from flask.testing import FlaskClient
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.holiday import Holiday
from app.seed import DEFAULT_SEED_PASSWORD


def _login(client: FlaskClient, email: str) -> None:
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": DEFAULT_SEED_PASSWORD},
    )
    assert res.status_code == 200, res.get_json()


def test_holidays_rbac_matrix(app: Flask) -> None:
    unauth = app.test_client()
    assert unauth.get("/api/v1/holidays").status_code == 401
    assert (
        unauth.post(
            "/api/v1/holidays",
            json={
                "name_kh": "ថ្ងៃឈប់សម្រាក",
                "name_en": "Test Holiday",
                "start_date": "2027-05-01",
                "end_date": "2027-05-01",
                "category": "BUDDHIST",
            },
        ).status_code
        == 401
    )

    dummy_id = str(uuid.uuid4())
    for email in ("instructor@sbu.edu.kh", "student@sbu.edu.kh"):
        c = app.test_client()
        _login(c, email)

        # Authenticated non-admins can read campus holidays
        list_res = c.get("/api/v1/holidays")
        assert list_res.status_code == 200
        body = list_res.get_json()
        assert isinstance(body["items"], list)
        assert body["total"] == len(body["items"])

        # Mutations are strictly ADMIN-only
        assert (
            c.post(
                "/api/v1/holidays",
                json={
                    "name_kh": "ថ្ងៃឈប់សម្រាក",
                    "name_en": "Forbidden Holiday",
                    "start_date": "2027-05-01",
                    "end_date": "2027-05-01",
                    "category": "BUDDHIST",
                },
            ).status_code
            == 403
        )
        assert (
            c.patch(
                f"/api/v1/holidays/{dummy_id}",
                json={"name_en": "Nope"},
            ).status_code
            == 403
        )
        assert c.delete(f"/api/v1/holidays/{dummy_id}").status_code == 403


def test_holidays_admin_crud_overlap_filtering_and_validation(app: Flask) -> None:
    admin = app.test_client()
    _login(admin, "admin@sbu.edu.kh")

    created_ids: list[uuid.UUID] = []
    try:
        # Invalid date range on create -> 422
        bad_range = admin.post(
            "/api/v1/holidays",
            json={
                "name_kh": "ខុសកាលបរិច្ឆេទ",
                "name_en": "Backwards Range",
                "start_date": "2027-04-16",
                "end_date": "2027-04-14",
                "category": "NATIONAL",
            },
        )
        assert bad_range.status_code == 422

        # Invalid category on create -> 422
        bad_cat = admin.post(
            "/api/v1/holidays",
            json={
                "name_kh": "ខុសប្រភេទ",
                "name_en": "Invalid Category",
                "start_date": "2027-04-14",
                "end_date": "2027-04-14",
                "category": "LOCAL",
            },
        )
        assert bad_cat.status_code == 422

        # Create multi-day Khmer holiday
        create_res = admin.post(
            "/api/v1/holidays",
            json={
                "name_kh": "ពិធីបុណ្យចូលឆ្នាំសាកល្បង ២០២៧",
                "name_en": "Khmer New Year Test 2027",
                "start_date": "2027-04-14",
                "end_date": "2027-04-16",
                "category": "NATIONAL",
            },
        )
        assert create_res.status_code == 201, create_res.get_json()
        holiday = create_res.get_json()["holiday"]
        holiday_id = holiday["id"]
        created_ids.append(uuid.UUID(holiday_id))
        assert holiday["name_kh"] == "ពិធីបុណ្យចូលឆ្នាំសាកល្បង ២០២៧"
        assert holiday["start_date"] == "2027-04-14"
        assert holiday["end_date"] == "2027-04-16"
        assert holiday["category"] == "NATIONAL"

        # Date-range overlap queries
        hit_mid = admin.get("/api/v1/holidays?from=2027-04-15&to=2027-04-15")
        assert hit_mid.status_code == 200
        assert any(h["id"] == holiday_id for h in hit_mid.get_json()["items"])

        hit_edge = admin.get("/api/v1/holidays?from=2027-04-16&to=2027-04-20")
        assert hit_edge.status_code == 200
        assert any(h["id"] == holiday_id for h in hit_edge.get_json()["items"])

        miss_after = admin.get("/api/v1/holidays?from=2027-04-17&to=2027-04-30")
        assert miss_after.status_code == 200
        assert all(h["id"] != holiday_id for h in miss_after.get_json()["items"])

        # Category filter
        buddhist_only = admin.get(
            "/api/v1/holidays?from=2027-04-01&to=2027-04-30&category=BUDDHIST"
        )
        assert buddhist_only.status_code == 200
        assert all(h["id"] != holiday_id for h in buddhist_only.get_json()["items"])

        # Invalid query params -> 422
        assert admin.get("/api/v1/holidays?from=2027-05-10&to=2027-05-01").status_code == 422
        assert admin.get("/api/v1/holidays?from=not-a-date").status_code == 422
        assert admin.get("/api/v1/holidays?category=UNKNOWN").status_code == 422

        # Partial PATCH violating merged date range -> 422
        bad_patch = admin.patch(
            f"/api/v1/holidays/{holiday_id}",
            json={"end_date": "2027-04-13"},
        )
        assert bad_patch.status_code == 422
        assert bad_patch.get_json()["error"] == "invalid_date_range"

        # Valid PATCH
        patch_res = admin.patch(
            f"/api/v1/holidays/{holiday_id}",
            json={
                "name_en": "Khmer New Year Extended 2027",
                "end_date": "2027-04-17",
                "category": "BUDDHIST",
            },
        )
        assert patch_res.status_code == 200
        updated = patch_res.get_json()["holiday"]
        assert updated["name_en"] == "Khmer New Year Extended 2027"
        assert updated["end_date"] == "2027-04-17"
        assert updated["category"] == "BUDDHIST"

        # Delete holiday -> 200, then 404 on repeat
        del_res = admin.delete(f"/api/v1/holidays/{holiday_id}")
        assert del_res.status_code == 200
        assert del_res.get_json() == {"deleted": True, "id": holiday_id}
        created_ids.clear()

        assert admin.delete(f"/api/v1/holidays/{holiday_id}").status_code == 404
        assert admin.patch(f"/api/v1/holidays/not-a-uuid", json={"name_en": "X"}).status_code == 404
    finally:
        if created_ids:
            with Session(get_db_engine(app)) as session:
                session.execute(delete(Holiday).where(Holiday.id.in_(created_ids)))
                session.commit()
