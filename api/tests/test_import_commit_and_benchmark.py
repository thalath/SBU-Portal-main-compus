"""Integration & 5,000-row performance benchmark tests for M4-T4 CSV bulk commit."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import time
import uuid

from flask import Flask
import pytest
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.academic import Course
from app.models.audit_log import AuditLog
from app.models.campus import Campus
from app.models.csv_import import CsvImportJob
from app.models.grading import Enrollment
from app.models.student import Student
from app.models.user import User
from app.services.csv_utils import (
    COURSES_COLUMNS,
    ENROLLMENTS_COLUMNS,
    STUDENTS_COLUMNS,
    UTF8_BOM,
    encode_utf8_bom_csv,
)
from app.services.import_service import CsvImportError, run_dry_run


def _load_campus_and_admin(session: Session) -> tuple[Campus, User]:
    campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
    admin = session.scalar(select(User).where(User.email == "admin@sbu.edu.kh"))
    assert campus is not None and admin is not None
    return campus, admin


def test_commit_all_or_nothing_valid_only_double_commit_expiration_and_errors_csv(
    app: Flask,
) -> None:
    from app.services.import_service import commit_import_job, render_job_errors_csv

    engine = get_db_engine(app)
    suffix = uuid.uuid4().hex[:6].upper()
    code_1 = f"SBU-CM-{suffix}-1"
    code_2 = f"SBU-CM-{suffix}-2"
    created_job_ids: list[uuid.UUID] = []

    try:
        rows = [
            [
                code_1, "ភិក្ខុ ពិសិដ្ឋ កុសល", "Bhikkhu Piseth Kosal", "MALE",
                "2003-03-15", "012-100-200", "MONK_NOVICE", "ព្រះភិក្ខុ", "Bhikkhu",
                "វត្តឧណ្ណាលោម", "Wat Ounalom", "Phnom Penh", "", "", "", "",
                "PALI", "BACHELOR", "21", "MORNING", "IN_PROGRESS", "ACTIVE", "2026-10-01",
            ],
            [
                code_2, "នី ស្រីនាង", "Ny Sreyneang", "FEMALE",
                "2005-07-08", "015-200-300", "LAY", "", "", "", "", "",
                "ភ្នំពេញ", "Phnom Penh", "Ny Dara", "012-400-500",
                "IT", "BACHELOR", "21", "AFTERNOON", "IN_PROGRESS", "ACTIVE", "2026-10-01",
            ],
            # Intentionally invalid row with formula-injection attempt in major_code
            [
                f"SBU-CM-{suffix}-3", "កំហុស ជំនាញ", "Bad Row", "MALE",
                "", "", "LAY", "", "", "", "", "", "", "", "", "",
                "=CMD", "BACHELOR", "21", "MORNING", "IN_PROGRESS", "ACTIVE", "",
            ],
        ]
        csv_bytes = encode_utf8_bom_csv(STUDENTS_COLUMNS, rows)

        with Session(engine) as session:
            campus, admin = _load_campus_and_admin(session)
            dry = run_dry_run(
                session,
                campus_id=campus.id,
                actor=admin,
                import_type="STUDENTS",
                file_bytes=csv_bytes,
            )
            job_id = uuid.UUID(dry["id"])
            created_job_ids.append(job_id)

            # 1. ALL_OR_NOTHING aborts with 409 when error_rows > 0, inserting 0 students
            with pytest.raises(CsvImportError) as exc_aon:
                commit_import_job(
                    session,
                    campus_id=campus.id,
                    actor=admin,
                    job_id=job_id,
                    mode="ALL_OR_NOTHING",
                )
            assert exc_aon.value.status_code == 409
            assert exc_aon.value.code == "validation_errors_present"

            count_after_abort = session.scalar(
                select(func.count(Student.id)).where(
                    Student.student_code.in_([code_1, code_2])
                )
            )
            assert count_after_abort == 0

            # 2. render_job_errors_csv returns UTF-8 BOM + escaped bilingual error CSV
            err_filename, err_csv = render_job_errors_csv(
                session, campus_id=campus.id, job_id=job_id
            )
            assert err_filename.endswith(".csv")
            assert err_csv.startswith(UTF8_BOM)
            err_text = err_csv.decode("utf-8-sig")
            assert "row_number,field,error_message_en,error_message_kh" in err_text
            assert "major_code" in err_text

            # 3. VALID_ONLY commits the 2 valid rows atomically and writes 1 audit log
            committed = commit_import_job(
                session,
                campus_id=campus.id,
                actor=admin,
                job_id=job_id,
                mode="VALID_ONLY",
            )
            assert committed["job"]["status"] == "COMMITTED"
            assert committed["job"]["committed_at"] is not None
            assert committed["inserted_count"] == 2
            assert committed["skipped_error_rows"] == 1
            assert committed["mode"] == "VALID_ONLY"

            inserted_codes = set(
                session.scalars(
                    select(Student.student_code).where(
                        Student.student_code.in_([code_1, code_2])
                    )
                ).all()
            )
            assert inserted_codes == {code_1, code_2}

            # Verify single batched CSV_IMPORT_COMMITTED audit entry
            logs = session.scalars(
                select(AuditLog).where(
                    AuditLog.entity_type == "csv_import_job",
                    AuditLog.entity_id == job_id,
                )
            ).all()
            assert len(logs) == 1
            assert logs[0].action == "CSV_IMPORT_COMMITTED"
            assert logs[0].after_data["inserted_count"] == 2
            assert logs[0].after_data["skipped_error_rows"] == 1
            assert logs[0].after_data["mode"] == "VALID_ONLY"

            # 4. Double-commit rejected with 409
            with pytest.raises(CsvImportError) as exc_double:
                commit_import_job(
                    session,
                    campus_id=campus.id,
                    actor=admin,
                    job_id=job_id,
                    mode="VALID_ONLY",
                )
            assert exc_double.value.status_code == 409
            assert exc_double.value.code == "job_already_committed"

            # 5. Expiration guard: job older than 24h auto-marks EXPIRED and returns 409
            exp_dry = run_dry_run(
                session,
                campus_id=campus.id,
                actor=admin,
                import_type="COURSES",
                file_bytes=encode_utf8_bom_csv(
                    COURSES_COLUMNS,
                    [[f"EXP-{suffix}", "IT", "តេស្ត", "Expired Test", "3.0", "true"]],
                ),
            )
            exp_job_id = uuid.UUID(exp_dry["id"])
            created_job_ids.append(exp_job_id)

            exp_job = session.get(CsvImportJob, exp_job_id)
            assert exp_job is not None
            exp_job.created_at = datetime.now(timezone.utc) - timedelta(hours=25)
            session.commit()

            with pytest.raises(CsvImportError) as exc_exp:
                commit_import_job(
                    session,
                    campus_id=campus.id,
                    actor=admin,
                    job_id=exp_job_id,
                    mode="ALL_OR_NOTHING",
                )
            assert exc_exp.value.status_code == 409
            assert exc_exp.value.code == "job_expired"

            session.expire_all()
            reloaded = session.get(CsvImportJob, exp_job_id)
            assert reloaded is not None and reloaded.status == "EXPIRED"
    finally:
        with Session(engine) as session:
            session.execute(
                delete(Student).where(Student.student_code.in_([code_1, code_2]))
            )
            if created_job_ids:
                session.execute(
                    delete(CsvImportJob).where(CsvImportJob.id.in_(created_job_ids))
                )
            session.commit()


def test_commit_courses_and_enrollments_all_or_nothing(app: Flask) -> None:
    from app.services.import_service import commit_import_job

    engine = get_db_engine(app)
    suffix = uuid.uuid4().hex[:6].upper()
    course_code = f"IT-CM{suffix[:4]}"
    created_job_ids: list[uuid.UUID] = []
    created_enrollment_student_id: uuid.UUID | None = None

    try:
        with Session(engine) as session:
            campus, admin = _load_campus_and_admin(session)

            # Commit a clean COURSES import with ALL_OR_NOTHING
            c_dry = run_dry_run(
                session,
                campus_id=campus.id,
                actor=admin,
                import_type="COURSES",
                file_bytes=encode_utf8_bom_csv(
                    COURSES_COLUMNS,
                    [[course_code, "IT", "មុខវិជ្ជា នាំចូល", "Imported Course", "2.5", "true"]],
                ),
            )
            c_job_id = uuid.UUID(c_dry["id"])
            created_job_ids.append(c_job_id)

            c_commit = commit_import_job(
                session,
                campus_id=campus.id,
                actor=admin,
                job_id=c_job_id,
                mode="ALL_OR_NOTHING",
            )
            assert c_commit["inserted_count"] == 1
            created_course = session.scalar(
                select(Course).where(
                    Course.campus_id == campus.id,
                    Course.course_code == course_code,
                )
            )
            assert created_course is not None
            assert str(created_course.credits) == "2.5"

            # Commit a clean ENROLLMENTS import (SBU-2025-0002 into 2025-2026 Term 2 PHIL-101 SEC-01)
            lay = session.scalar(
                select(Student).where(
                    Student.campus_id == campus.id,
                    Student.student_code == "SBU-2025-0002",
                )
            )
            assert lay is not None
            created_enrollment_student_id = lay.id

            e_dry = run_dry_run(
                session,
                campus_id=campus.id,
                actor=admin,
                import_type="ENROLLMENTS",
                file_bytes=encode_utf8_bom_csv(
                    ENROLLMENTS_COLUMNS,
                    [["SBU-2025-0002", "2025-2026", "2", "PHIL-101", "SEC-01"]],
                ),
            )
            e_job_id = uuid.UUID(e_dry["id"])
            created_job_ids.append(e_job_id)

            e_commit = commit_import_job(
                session,
                campus_id=campus.id,
                actor=admin,
                job_id=e_job_id,
                mode="ALL_OR_NOTHING",
            )
            assert e_commit["inserted_count"] == 1
            staged_sec_id = uuid.UUID(
                session.get(CsvImportJob, e_job_id).staged_payload[0]["section_id"]  # type: ignore[union-attr]
            )
            enr = session.scalar(
                select(Enrollment).where(
                    Enrollment.section_id == staged_sec_id,
                    Enrollment.student_id == lay.id,
                )
            )
            assert enr is not None and enr.status == "ENROLLED"

            # Clean up the created enrollment inside same session scope
            session.delete(enr)
            session.commit()
    finally:
        with Session(engine) as session:
            session.execute(delete(Course).where(Course.course_code == course_code))
            if created_job_ids:
                session.execute(
                    delete(CsvImportJob).where(CsvImportJob.id.in_(created_job_ids))
                )
            session.commit()
        _ = created_enrollment_student_id


def test_5000_row_khmer_students_dry_run_and_commit_under_15_seconds(
    app: Flask,
) -> None:
    from app.services.import_service import commit_import_job

    engine = get_db_engine(app)
    prefix = f"BM{uuid.uuid4().hex[:5].upper()}"
    row_count = 5000
    created_job_ids: list[uuid.UUID] = []

    # Build 5,000 synthetic Khmer/English student rows (alternating MONK_NOVICE & LAY)
    rows: list[list[str]] = []
    for i in range(1, row_count + 1):
        code = f"{prefix}-{i:04d}"
        if i % 2 == 1:
            rows.append(
                [
                    code,
                    f"ភិក្ខុ សាកល្បង {i}",
                    f"Bhikkhu Benchmark {i}",
                    "MALE",
                    "2003-01-15",
                    "012-000-001",
                    "MONK_NOVICE",
                    "ព្រះភិក្ខុ",
                    "Bhikkhu",
                    "វត្តឧណ្ណាលោម",
                    "Wat Ounalom",
                    "Phnom Penh",
                    "",
                    "",
                    "",
                    "",
                    "PALI",
                    "BACHELOR",
                    "21",
                    "MORNING",
                    "IN_PROGRESS",
                    "ACTIVE",
                    "2026-10-01",
                ]
            )
        else:
            rows.append(
                [
                    code,
                    f"និស្សិត សាកល្បង {i}",
                    f"Lay Benchmark {i}",
                    "FEMALE",
                    "2004-06-20",
                    "015-000-002",
                    "LAY",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "រាជធានីភ្នំពេញ",
                    "Phnom Penh",
                    "Guardian",
                    "012-999-999",
                    "IT",
                    "BACHELOR",
                    "21",
                    "AFTERNOON",
                    "IN_PROGRESS",
                    "ACTIVE",
                    "2026-10-01",
                ]
            )

    csv_bytes = encode_utf8_bom_csv(STUDENTS_COLUMNS, rows)

    try:
        with Session(engine) as session:
            campus, admin = _load_campus_and_admin(session)

            started = time.perf_counter()
            dry = run_dry_run(
                session,
                campus_id=campus.id,
                actor=admin,
                import_type="STUDENTS",
                file_bytes=csv_bytes,
            )
            job_id = uuid.UUID(dry["id"])
            created_job_ids.append(job_id)

            assert dry["total_rows"] == row_count
            assert dry["valid_rows"] == row_count
            assert dry["error_rows"] == 0

            commit_res = commit_import_job(
                session,
                campus_id=campus.id,
                actor=admin,
                job_id=job_id,
                mode="ALL_OR_NOTHING",
            )
            elapsed = time.perf_counter() - started

            assert commit_res["inserted_count"] == row_count
            inserted_in_db = session.scalar(
                select(func.count(Student.id)).where(
                    Student.campus_id == campus.id,
                    Student.student_code.like(f"{prefix}-%"),
                )
            )
            assert inserted_in_db == row_count
            print(f"\n[M4-T4 Benchmark] 5,000-row dry-run + commit finished in {elapsed:.2f}s")
            assert elapsed < 15.0, f"5,000-row import took {elapsed:.2f}s (target < 15s)"
    finally:
        with Session(engine) as session:
            session.execute(
                delete(Student).where(Student.student_code.like(f"{prefix}-%"))
            )
            if created_job_ids:
                session.execute(
                    delete(CsvImportJob).where(CsvImportJob.id.in_(created_job_ids))
                )
            session.commit()
