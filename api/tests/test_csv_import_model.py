"""Model metadata, JSONB round-trip, and CHECK constraint tests for csv_import_jobs."""

from __future__ import annotations

import uuid

from flask import Flask
import pytest
from sqlalchemy import CheckConstraint, delete, select, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app import Base, get_db_engine
from app.models.campus import Campus
from app.models.user import User


def test_csv_import_job_metadata_and_indexes() -> None:
    assert "csv_import_jobs" in Base.metadata.tables
    table = Base.metadata.tables["csv_import_jobs"]

    assert "id" in table.columns and table.columns["id"].server_default is not None
    assert "campus_id" in table.columns and table.columns["campus_id"].nullable is False
    assert isinstance(table.columns["staged_payload"].type, JSONB)
    assert isinstance(table.columns["errors_payload"].type, JSONB)

    checks = {
        c.name for c in table.constraints if isinstance(c, CheckConstraint)
    }
    assert {
        "ck_csv_import_jobs_import_type",
        "ck_csv_import_jobs_status",
        "ck_csv_import_jobs_row_counts",
    } <= checks

    index_names = {idx.name for idx in table.indexes}
    assert "ix_csv_import_jobs_campus_created" in index_names


def test_csv_import_job_khmer_jsonb_roundtrip_and_check_constraints(app: Flask) -> None:
    from app.models.csv_import import CsvImportJob

    engine = get_db_engine(app)
    created_ids: list[uuid.UUID] = []

    try:
        with Session(engine) as session:
            campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            admin = session.scalar(select(User).where(User.email == "admin@sbu.edu.kh"))
            assert campus is not None and admin is not None

            # Verify composite index exists in pg_indexes
            idx_rows = session.execute(
                text(
                    """
                    SELECT indexname, indexdef
                    FROM pg_indexes
                    WHERE schemaname = 'public'
                      AND tablename = 'csv_import_jobs'
                    """
                )
            ).all()
            idx_map = {name: definition for name, definition in idx_rows}
            assert "ix_csv_import_jobs_campus_created" in idx_map

            # Insert valid DRY_RUN job with Khmer JSONB payloads
            job = CsvImportJob(
                campus_id=campus.id,
                actor_user_id=admin.id,
                import_type="STUDENTS",
                total_rows=2,
                valid_rows=1,
                error_rows=1,
                staged_payload=[
                    {
                        "student_code": "SBU-2026-9001",
                        "full_name_kh": "ភិក្ខុ សុវណ្ណ ធម្ម",
                        "full_name_en": "Bhikkhu Sovann Thamma",
                    }
                ],
                errors_payload=[
                    {
                        "row_number": 3,
                        "field": "study_shift",
                        "error_message_en": "Invalid shift; expected MORNING or AFTERNOON.",
                        "error_message_kh": "វេនសិក្សាមិនត្រឹមត្រូវ; ត្រូវតែជា MORNING ឬ AFTERNOON។",
                    }
                ],
            )
            session.add(job)
            session.commit()
            created_ids.append(job.id)
            job_id = job.id

        with Session(engine) as session:
            loaded = session.get(CsvImportJob, job_id)
            assert loaded is not None
            assert loaded.status == "DRY_RUN"
            assert loaded.committed_at is None
            assert loaded.created_at is not None
            assert loaded.staged_payload[0]["full_name_kh"] == "ភិក្ខុ សុវណ្ណ ធម្ម"
            assert (
                loaded.errors_payload[0]["error_message_kh"]
                == "វេនសិក្សាមិនត្រឹមត្រូវ; ត្រូវតែជា MORNING ឬ AFTERNOON។"
            )

            # Invalid import_type -> IntegrityError
            with pytest.raises(IntegrityError):
                session.add(
                    CsvImportJob(
                        campus_id=loaded.campus_id,
                        actor_user_id=loaded.actor_user_id,
                        import_type="GRADES",
                        total_rows=0,
                        valid_rows=0,
                        error_rows=0,
                    )
                )
                session.commit()
            session.rollback()

            # Invalid status -> IntegrityError
            with pytest.raises(IntegrityError):
                session.add(
                    CsvImportJob(
                        campus_id=loaded.campus_id,
                        actor_user_id=loaded.actor_user_id,
                        import_type="COURSES",
                        status="PENDING",
                        total_rows=0,
                        valid_rows=0,
                        error_rows=0,
                    )
                )
                session.commit()
            session.rollback()

            # Negative row count -> IntegrityError
            with pytest.raises(IntegrityError):
                session.add(
                    CsvImportJob(
                        campus_id=loaded.campus_id,
                        actor_user_id=loaded.actor_user_id,
                        import_type="ENROLLMENTS",
                        total_rows=-1,
                        valid_rows=0,
                        error_rows=0,
                    )
                )
                session.commit()
            session.rollback()
    finally:
        if created_ids:
            with Session(engine) as session:
                session.execute(
                    delete(CsvImportJob).where(CsvImportJob.id.in_(created_ids))
                )
                session.commit()
