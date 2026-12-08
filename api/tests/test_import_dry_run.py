"""Integration tests for M4-T3 CSV Dry-Run Validation Engine (Students, Courses, Enrollments)."""

from __future__ import annotations

import uuid

from flask import Flask
import pytest
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.campus import Campus
from app.models.csv_import import CsvImportJob
from app.models.user import User
from app.services.csv_utils import (
    COURSES_COLUMNS,
    ENROLLMENTS_COLUMNS,
    STUDENTS_COLUMNS,
    UTF8_BOM,
    encode_utf8_bom_csv,
)


def _load_campus_and_admin(session: Session) -> tuple[Campus, User]:
    campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
    admin = session.scalar(select(User).where(User.email == "admin@sbu.edu.kh"))
    assert campus is not None and admin is not None
    return campus, admin


def test_dry_run_students_valid_khmer_bom_and_mixed_errors(app: Flask) -> None:
    from app.services.import_service import CsvImportError, run_dry_run

    engine = get_db_engine(app)
    created_job_ids: list[uuid.UUID] = []

    try:
        rows = [
            # Row 2: Valid MONK_NOVICE student (Khmer + pagoda)
            [
                "SBU-DR-0001", "ភិក្ខុ វុទ្ធី សុខ", "Bhikkhu Vuthy Sok", "MALE",
                "2003-05-10", "012-111-222", "MONK_NOVICE", "ព្រះភិក្ខុ", "Bhikkhu",
                "វត្តឧណ្ណាលោម", "Wat Ounalom", "Phnom Penh", "", "", "", "",
                "PALI", "BACHELOR", "21", "MORNING", "IN_PROGRESS", "ACTIVE", "2026-10-01",
            ],
            # Row 3: Valid LAY student
            [
                "SBU-DR-0002", "គឹម សុខា", "Kim Sokha", "FEMALE",
                "2005-01-20", "015-333-444", "LAY", "", "", "", "", "",
                "ភ្នំពេញ", "Phnom Penh", "Kim Dara", "012-999-000",
                "IT", "BACHELOR", "21", "AFTERNOON", "", "", "",
            ],
            # Row 4: Unknown major_code + invalid shift EVENING
            [
                "SBU-DR-0003", "លី ដារ៉ា", "Ly Dara", "MALE",
                "", "", "LAY", "", "", "", "", "", "", "", "", "",
                "UNKNOWN_MAJ", "BACHELOR", "21", "EVENING", "IN_PROGRESS", "ACTIVE", "",
            ],
            # Row 5: Existing DB duplicate student_code (SBU-2025-0001)
            [
                "SBU-2025-0001", "ស្ទួន មូលដ្ឋានទិន្នន័យ", "DB Duplicate", "MALE",
                "", "", "LAY", "", "", "", "", "", "", "", "", "",
                "IT", "BACHELOR", "21", "MORNING", "IN_PROGRESS", "ACTIVE", "",
            ],
            # Row 6: In-file duplicate student_code (SBU-DR-0001)
            [
                "sbu-dr-0001", "ស្ទួន ក្នុងឯកសារ", "In-File Duplicate", "MALE",
                "", "", "LAY", "", "", "", "", "", "", "", "", "",
                "IT", "BACHELOR", "21", "MORNING", "IN_PROGRESS", "ACTIVE", "",
            ],
            # Row 7: MONK_NOVICE missing monastic title & pagoda
            [
                "SBU-DR-0004", "ភិក្ខុ ខ្វះវត្ត", "Monk Missing Pagoda", "MALE",
                "", "", "MONK_NOVICE", "", "", "", "", "", "", "", "", "",
                "BPHIL", "BACHELOR", "21", "MORNING", "IN_PROGRESS", "ACTIVE", "",
            ],
        ]
        csv_bytes = encode_utf8_bom_csv(STUDENTS_COLUMNS, rows)
        assert csv_bytes.startswith(UTF8_BOM)

        with Session(engine) as session:
            campus, admin = _load_campus_and_admin(session)
            result = run_dry_run(
                session,
                campus_id=campus.id,
                actor=admin,
                import_type="STUDENTS",
                file_bytes=csv_bytes,
            )
            job_uuid = uuid.UUID(result["id"])
            created_job_ids.append(job_uuid)

            assert result["import_type"] == "STUDENTS"
            assert result["status"] == "DRY_RUN"
            assert result["total_rows"] == 6
            assert result["valid_rows"] == 2
            assert result["error_rows"] == 4

            # Verify bilingual error messages exist on every reported error
            errors = result["errors"]
            assert len(errors) >= 5
            for err in errors:
                assert err["row_number"] in (4, 5, 6, 7)
                assert err["field"]
                assert err["error_message_en"]
                assert err["error_message_kh"]

            row4_fields = {e["field"] for e in errors if e["row_number"] == 4}
            assert {"major_code", "study_shift"} <= row4_fields

            # Verify DB persistence & resolved faculty_id/major_id in staged_payload
            job = session.get(CsvImportJob, job_uuid)
            assert job is not None
            assert len(job.staged_payload) == 2
            assert job.staged_payload[0]["student_code"] == "SBU-DR-0001"
            assert job.staged_payload[0]["full_name_kh"] == "ភិក្ខុ វុទ្ធី សុខ"
            assert job.staged_payload[0]["faculty_id"]
            assert job.staged_payload[0]["major_id"]
            assert job.staged_payload[1]["foundation_year_status"] == "IN_PROGRESS"
            assert job.staged_payload[1]["enrollment_status"] == "ACTIVE"

            # Missing required headers -> CsvImportError 422
            with pytest.raises(CsvImportError) as exc_missing:
                run_dry_run(
                    session,
                    campus_id=campus.id,
                    actor=admin,
                    import_type="STUDENTS",
                    file_bytes=b"student_code,full_name_kh\nS1,Name\n",
                )
            assert exc_missing.value.status_code == 422
            assert exc_missing.value.code == "missing_columns"
    finally:
        if created_job_ids:
            with Session(engine) as session:
                session.execute(
                    delete(CsvImportJob).where(CsvImportJob.id.in_(created_job_ids))
                )
                session.commit()


def test_dry_run_courses_and_enrollments_validation(app: Flask) -> None:
    from app.services.import_service import run_dry_run

    engine = get_db_engine(app)
    created_job_ids: list[uuid.UUID] = []

    try:
        # 1. COURSES dry-run
        course_rows = [
            # Row 2: Valid 1.5-credit course
            ["PALI-DR1", "PALI", "បាលី អនុវត្ត ១", "Applied Pali 1", "1.5", "true"],
            # Row 3: DB duplicate PALI-101
            ["PALI-101", "PALI", "ស្ទួន", "Duplicate DB", "3.0", "true"],
            # Row 4: In-file duplicate PALI-DR1
            ["pali-dr1", "PALI", "ស្ទួនឯកសារ", "Duplicate File", "3.0", "true"],
            # Row 5: Invalid credits (12.5) + unknown major_code
            ["BAD-CR1", "NOPE", "កំហុសក្រេឌីត", "Bad Credits", "12.5", "true"],
            # Row 6: Too many decimals (1.25)
            ["BAD-CR2", "IT", "កំហុសខ្ទង់", "Too Many Decimals", "1.25", "true"],
        ]
        course_csv = encode_utf8_bom_csv(COURSES_COLUMNS, course_rows)

        # 2. ENROLLMENTS dry-run
        # Note: seeded DB has:
        # - 2025-2026 term 1 (CLOSED): PHIL-101 SEC-01
        # - 2025-2026 term 2 (ACTIVE): IT-101 SEC-01 (SBU-2025-0001 is already enrolled; SBU-2025-0002 check)
        # Wait: let's check both students against T2-IT-101 SEC-01 and T1-PHIL-101 SEC-01!
        enrollment_rows = [
            # Row 2: Valid enrollment if not already enrolled, or let's pick a clean combination
            # Actually let's use SBU-2025-0002 into 2025-2026 term 2 PHIL-101 SEC-01 (check seed)
            ["SBU-2025-0002", "2025-2026", "2", "PHIL-101", "SEC-01"],
            # Row 3: In-file duplicate of row 2
            ["SBU-2025-0002", "2025-2026", "2", "PHIL-101", "SEC-01"],
            # Row 4: CLOSED semester section (2025-2026 Term 1 PHIL-101 SEC-01)
            ["SBU-2025-0002", "2025-2026", "1", "PHIL-101", "SEC-01"],
            # Row 5: Unknown student_code
            ["SBU-UNKNOWN-99", "2025-2026", "2", "PHIL-101", "SEC-01"],
            # Row 6: DB duplicate (SBU-2025-0001 already enrolled in 2025-2026 Term 2 IT-101 SEC-01)
            ["SBU-2025-0001", "2025-2026", "2", "IT-101", "SEC-01"],
        ]
        enr_csv = encode_utf8_bom_csv(ENROLLMENTS_COLUMNS, enrollment_rows)

        with Session(engine) as session:
            campus, admin = _load_campus_and_admin(session)

            c_res = run_dry_run(
                session,
                campus_id=campus.id,
                actor=admin,
                import_type="COURSES",
                file_bytes=course_csv,
            )
            created_job_ids.append(uuid.UUID(c_res["id"]))
            assert c_res["total_rows"] == 5
            assert c_res["valid_rows"] == 1
            assert c_res["error_rows"] == 4
            c_job = session.get(CsvImportJob, uuid.UUID(c_res["id"]))
            assert c_job is not None
            assert c_job.staged_payload[0]["course_code"] == "PALI-DR1"
            assert c_job.staged_payload[0]["credits"] == "1.5"

            e_res = run_dry_run(
                session,
                campus_id=campus.id,
                actor=admin,
                import_type="ENROLLMENTS",
                file_bytes=enr_csv,
            )
            created_job_ids.append(uuid.UUID(e_res["id"]))
            assert e_res["total_rows"] == 5
            assert e_res["valid_rows"] == 1
            assert e_res["error_rows"] == 4

            e_err_by_row = {err["row_number"]: err for err in e_res["errors"]}
            assert set(e_err_by_row.keys()) == {3, 4, 5, 6}
            assert "CLOSED" in e_err_by_row[4]["error_message_en"]
    finally:
        if created_job_ids:
            with Session(engine) as session:
                session.execute(
                    delete(CsvImportJob).where(CsvImportJob.id.in_(created_job_ids))
                )
                session.commit()
