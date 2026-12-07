"""Idempotent database seed script for SBU Academic Portal."""

from __future__ import annotations

from sqlalchemy import create_engine
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.config import Config
from app.models.campus import Campus

PHNOM_PENH_CAMPUS = {
    "code": "PP-MAIN",
    "name_kh": "ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ",
    "name_en": "Preah Sīhanouk Rāja Buddhist University — Phnom Penh Main Campus",
    "address_kh": "មហាវិថីព្រះស៊ីសុវត្ថិ សង្កាត់ជ័យជំនះ ខណ្ឌដូនពេញ រាជធានីភ្នំពេញ",
    "address_en": "Preah Sisowath Quay, Sangkat Chey Chumneas, Khan Daun Penh, Phnom Penh, Cambodia",
    "is_active": True,
}


def seed_campuses(session: Session) -> None:
    """Idempotently upsert the Phnom Penh Main Campus record."""
    stmt = insert(Campus).values(**PHNOM_PENH_CAMPUS)
    stmt = stmt.on_conflict_do_update(
        index_elements=[Campus.code],
        set_={
            "name_kh": stmt.excluded.name_kh,
            "name_en": stmt.excluded.name_en,
            "address_kh": stmt.excluded.address_kh,
            "address_en": stmt.excluded.address_en,
            "is_active": stmt.excluded.is_active,
        },
    )
    session.execute(stmt)


def run_seed(database_url: str | None = None) -> None:
    """Run all idempotent seed steps against the configured database."""
    url = database_url or Config.from_env().DATABASE_URL
    engine = create_engine(url, pool_pre_ping=True)
    try:
        with Session(engine) as session, session.begin():
            seed_campuses(session)
    finally:
        engine.dispose()


if __name__ == "__main__":
    run_seed()
    print("Seeded campus PP-MAIN successfully.")
