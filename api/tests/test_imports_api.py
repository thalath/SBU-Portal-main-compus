"""Integration tests for M4-T5 CSV Import HTTP API endpoints (/api/v1/imports/*)."""

from __future__ import annotations

import io
import uuid

from flask import Flask
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.audit_log import AuditLog
from app.models.csv_import import CsvImportJob
from app.models.student import Student
from app.seed import DEFAULT_SEED_PASSWORD
from app.services.csv_utils import STUDENTS_COLUMNS, UTF8_BOM, encode_utf8_bom_csv


def _login_client(app: Flask, email: str, password: str = DEFAULT_SEED_PASSWORD):
    client = app.test_client()
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, f"Login failed for {email}: {resp.get_data(as_text=True)}"
    return client, resp.get_json()["user"]


def test_imports_api_rbac_matrix(app: Flask) -> None:
    dummy_id = str(uuid.uuid4())

    # 1. Unauthenticated -> 401 across all endpoints
    anon = app.test_client()
    assert anon.get("/api/v1/imports/templates/students").status_code == 401
    assert anon.post("/api/v1/imports/students/dry-run").status_code == 401
    assert anon.get("/api/v1/imports/jobs").status_code == 401
    assert anon.get(f"/api/v1/imports/{dummy_id}").status_code == 401
    assert anon.get(f"/api/v1/imports/{dummy_id}/errors.csv").status_code == 401
    assert (
        anon.post(f"/api/v1/imports/{dummy_id}/commit", json={"mode": "VALID_ONLY"}).status_code
        == 401
    )

    # 2. INSTRUCTOR & STUDENT -> 403 across all endpoints
    for email in ("instructor@sbu.edu.kh", "student@sbu.edu.kh"):
        role_client, _ = _login_client(app, email)
        try:
            assert role_client.get("/api/v1/imports/templates/students").status_code == 403
            assert role_client.post("/api/v1/imports/students/dry-run").status_code == 403
            assert role_client.get("/api/v1/imports/jobs").status_code == 403
            assert role_client.get(f"/api/v1/imports/{dummy_id}").status_code == 403
            assert role_client.get(f"/api/v1/imports/{dummy_id}/errors.csv").status_code == 403
            assert (
                role_client.post(
                    f"/api/v1/imports/{dummy_id}/commit",
                    json={"mode": "VALID_ONLY"},
                ).status_code
                == 403
            )
        finally:
            role_client.post("/api/v1/auth/logout")


def test_imports_api_templates_dry_run_errors_csv_commit_and_audit(app: Flask) -> None:
    admin_client, admin_user = _login_client(app, "admin@sbu.edu.kh")
    engine = get_db_engine(app)
    suffix = uuid.uuid4().hex[:5].upper()
    code_monk = f"SBU-API-{suffix}-1"
    code_lay = f"SBU-API-{suffix}-2"
    created_job_ids: list[uuid.UUID] = []

    try:
        # 1. Templates return UTF-8 BOM CSV attachment
        for import_type in ("students", "courses", "enrollments"):
            tpl_resp = admin_client.get(f"/api/v1/imports/templates/{import_type}")
            assert tpl_resp.status_code == 200
            assert "text/csv" in tpl_resp.content_type
            assert f"sbu-{import_type}-template.csv" in tpl_resp.headers["Content-Disposition"]
            assert tpl_resp.data.startswith(UTF8_BOM)

        assert admin_client.get("/api/v1/imports/templates/unknown").status_code == 404

        # 2. Missing file upload -> 422
        assert admin_client.post("/api/v1/imports/students/dry-run").status_code == 422

        # 3. Multipart upload with Excel UTF-8 BOM Khmer rows + formula-injection invalid row
        csv_rows = [
            [
                code_monk, f"ភិក្ខុ រស្មី {suffix}", f"Bhikkhu Rasmey {suffix}", "MALE",
                "2003-02-11", "012-300-400", "MONK_NOVICE", "ព្រះភិក្ខុ", "Bhikkhu",
                "វត្តលង្កា", "Wat Langka", "Phnom Penh", "", "", "", "",
                "PALI", "BACHELOR", "21", "MORNING", "IN_PROGRESS", "ACTIVE", "2026-10-01",
            ],
            [
                code_lay, f"សុខ ចរិយា {suffix}", f"Sok Chariya {suffix}", "FEMALE",
                "2005-09-09", "015-300-400", "LAY", "", "", "", "", "",
                "រាជធានីភ្នំពេញ", "Phnom Penh", "Sok Dara", "012-888-777",
                "IT", "BACHELOR", "21", "AFTERNOON", "IN_PROGRESS", "ACTIVE", "2026-10-01",
            ],
            # Row 4: Unknown major_code starting with formula prefix
            [
                f"SBU-API-{suffix}-3", "កំហុស ១", "Error One", "MALE",
                "", "", "LAY", "", "", "", "", "", "", "", "", "",
                "=HYPERLINK", "BACHELOR", "21", "MORNING", "IN_PROGRESS", "ACTIVE", "",
            ],
            # Row 5: Invalid shift EVENING
            [
                f"SBU-API-{suffix}-4", "កំហុស ២", "Error Two", "FEMALE",
                "", "", "LAY", "", "", "", "", "", "", "", "", "",
                "IT", "BACHELOR", "21", "EVENING", "IN_PROGRESS", "ACTIVE", "",
            ],
        ]
        csv_bytes = encode_utf8_bom_csv(STUDENTS_COLUMNS, csv_rows)

        dry_resp = admin_client.post(
            "/api/v1/imports/students/dry-run",
            data={"file": (io.BytesIO(csv_bytes), "students-khmer.csv")},
            content_type="multipart/form-data",
        )
        assert dry_resp.status_code == 201, dry_resp.get_data(as_text=True)
        job = dry_resp.get_json()["job"]
        job_uuid = uuid.UUID(job["id"])
        created_job_ids.append(job_uuid)

        assert job["import_type"] == "STUDENTS"
        assert job["status"] == "DRY_RUN"
        assert job["total_rows"] == 4
        assert job["valid_rows"] == 2
        assert job["error_rows"] == 2
        assert len(job["errors"]) == 2

        # 4. List jobs & get single job detail
        list_resp = admin_client.get("/api/v1/imports/jobs")
        assert list_resp.status_code == 200
        assert any(item["id"] == job["id"] for item in list_resp.get_json()["items"])

        detail_resp = admin_client.get(f"/api/v1/imports/{job['id']}")
        assert detail_resp.status_code == 200
        assert detail_resp.get_json()["job"]["id"] == job["id"]
        assert admin_client.get("/api/v1/imports/not-a-uuid").status_code == 404

        # 5. Download errors.csv -> UTF-8 BOM + bilingual errors
        err_resp = admin_client.get(f"/api/v1/imports/{job['id']}/errors.csv")
        assert err_resp.status_code == 200
        assert "text/csv" in err_resp.content_type
        assert err_resp.data.startswith(UTF8_BOM)
        err_csv_text = err_resp.data.decode("utf-8-sig")
        assert "row_number,field,error_message_en,error_message_kh" in err_csv_text
        assert "study_shift" in err_csv_text
        assert "major_code" in err_csv_text

        # 6. Commit ALL_OR_NOTHING -> 409; invalid mode -> 422
        assert (
            admin_client.post(
                f"/api/v1/imports/{job['id']}/commit",
                json={"mode": "ALL_OR_NOTHING"},
            ).status_code
            == 409
        )
        assert (
            admin_client.post(
                f"/api/v1/imports/{job['id']}/commit",
                json={"mode": "INVALID"},
            ).status_code
            == 422
        )

        # 7. Commit VALID_ONLY -> 200, students searchable in Khmer, audit log written
        commit_resp = admin_client.post(
            f"/api/v1/imports/{job['id']}/commit",
            json={"mode": "VALID_ONLY"},
        )
        assert commit_resp.status_code == 200, commit_resp.get_data(as_text=True)
        commit_body = commit_resp.get_json()
        assert commit_body["inserted_count"] == 2
        assert commit_body["skipped_error_rows"] == 2
        assert commit_body["job"]["status"] == "COMMITTED"

        # Immediately searchable via /api/v1/students Khmer substring search
        search_resp = admin_client.get(f"/api/v1/students?q=រស្មី+{suffix}")
        assert search_resp.status_code == 200
        assert [s["student_code"] for s in search_resp.get_json()["items"]] == [code_monk]

        # Repeat commit -> 409
        assert (
            admin_client.post(
                f"/api/v1/imports/{job['id']}/commit",
                json={"mode": "VALID_ONLY"},
            ).status_code
            == 409
        )

        # Verify immutable audit log entry
        with Session(engine) as session:
            logs = session.scalars(
                select(AuditLog).where(
                    AuditLog.entity_type == "csv_import_job",
                    AuditLog.entity_id == job_uuid,
                )
            ).all()
        assert len(logs) == 1
        assert logs[0].action == "CSV_IMPORT_COMMITTED"
        assert str(logs[0].actor_user_id) == admin_user["id"]
    finally:
        admin_client.post("/api/v1/auth/logout")
        with Session(engine) as session:
            session.execute(
                delete(Student).where(Student.student_code.in_([code_monk, code_lay]))
            )
            if created_job_ids:
                session.execute(
                    delete(CsvImportJob).where(CsvImportJob.id.in_(created_job_ids))
                )
            session.commit()
