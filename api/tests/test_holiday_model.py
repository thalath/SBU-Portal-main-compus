"""Model metadata, CHECK constraint, index, and idempotent seed tests for holidays."""

from __future__ import annotations

from datetime import date
import uuid

from flask import Flask
import pytest
from sqlalchemy import CheckConstraint, delete, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app import Base, get_db_engine
from app.models.campus import Campus


def test_holiday_and_audit_index_metadata() -> None:
    assert "holidays" in Base.metadata.tables
    table = Base.metadata.tables["holidays"]

    assert "id" in table.columns and table.columns["id"].server_default is not None
    assert "campus_id" in table.columns and table.columns["campus_id"].nullable is False
    assert "name_kh" in table.columns and table.columns["name_kh"].nullable is False
    assert "name_en" in table.columns and table.columns["name_en"].nullable is False
    assert "start_date" in table.columns and table.columns["start_date"].nullable is False
    assert "end_date" in table.columns and table.columns["end_date"].nullable is False
    assert "category" in table.columns and table.columns["category"].nullable is False

    checks = {c.name for c in table.constraints if isinstance(c, CheckConstraint)}
    assert {"ck_holidays_date_range", "ck_holidays_category"} <= checks

    holiday_indexes = {idx.name for idx in table.indexes}
    assert "ix_holidays_campus_dates" in holiday_indexes

    audit_table = Base.metadata.tables["audit_logs"]
    audit_indexes = {idx.name for idx in audit_table.indexes}
    assert "ix_audit_logs_campus_created_entity" in audit_indexes


def test_holiday_roundtrip_check_constraints_and_idempotent_seed(app: Flask) -> None:
    from app.models.holiday import Holiday
    from app.seed import SBU_HOLIDAYS, seed_holidays

    engine = get_db_engine(app)
    created_ids: list[uuid.UUID] = []

    try:
        with Session(engine) as session:
            campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            assert campus is not None

            # Verify indexes exist in PostgreSQL pg_indexes
            pg_idx_rows = session.execute(
                text(
                    """
                    SELECT tablename, indexname
                    FROM pg_indexes
                    WHERE schemaname = 'public'
                      AND tablename IN ('holidays', 'audit_logs')
                    """
                )
            ).all()
            pg_idx_set = {(tbl, idx) for tbl, idx in pg_idx_rows}
            assert ("holidays", "ix_holidays_campus_dates") in pg_idx_set
            assert ("audit_logs", "ix_audit_logs_campus_created_entity") in pg_idx_set

            # Insert a valid Khmer/English multi-day Buddhist holiday
            holiday = Holiday(
                campus_id=campus.id,
                name_kh="ពិធីបុណ្យកឋិនទានសាកល្បង",
                name_en="Kathina Test Celebration",
                start_date=date(2027, 10, 20),
                end_date=date(2027, 10, 22),
                category="BUDDHIST",
            )
            session.add(holiday)
            session.commit()
            created_ids.append(holiday.id)
            holiday_id = holiday.id

        with Session(engine) as session:
            loaded = session.get(Holiday, holiday_id)
            assert loaded is not None
            assert loaded.name_kh == "ពិធីបុណ្យកឋិនទានសាកល្បង"
            assert loaded.start_date == date(2027, 10, 20)
            assert loaded.end_date == date(2027, 10, 22)
            assert loaded.category == "BUDDHIST"
            assert loaded.created_at is not None

            # end_date < start_date -> IntegrityError
            with pytest.raises(IntegrityError):
                session.add(
                    Holiday(
                        campus_id=loaded.campus_id,
                        name_kh="ថ្ងៃឈប់សម្រាកខុសកាលបរិច្ឆេទ",
                        name_en="Invalid Date Range Holiday",
                        start_date=date(2027, 5, 10),
                        end_date=date(2027, 5, 9),
                        category="NATIONAL",
                    )
                )
                session.commit()
            session.rollback()

            # Invalid category -> IntegrityError
            with pytest.raises(IntegrityError):
                session.add(
                    Holiday(
                        campus_id=loaded.campus_id,
                        name_kh="ប្រភេទមិនត្រឹមត្រូវ",
                        name_en="Invalid Category Holiday",
                        start_date=date(2027, 6, 1),
                        end_date=date(2027, 6, 1),
                        category="SCHOOL_ONLY",
                    )
                )
                session.commit()
            session.rollback()

            # Idempotent Cambodian holiday seed
            campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            assert campus is not None
            first_count = len(seed_holidays(session, campus))
            session.commit()
            second_count = len(seed_holidays(session, campus))
            session.commit()

            assert first_count == len(SBU_HOLIDAYS)
            assert second_count == len(SBU_HOLIDAYS)

            seeded_names = {
                row.name_en
                for row in session.scalars(
                    select(Holiday).where(Holiday.campus_id == campus.id)
                ).all()
            }
            assert "Khmer New Year" in seeded_names
            assert "Visak Bochea Day" in seeded_names
            assert "Pchum Ben" in seeded_names
    finally:
        if created_ids:
            with Session(engine) as session:
                session.execute(delete(Holiday).where(Holiday.id.in_(created_ids)))
                session.commit()
