"""Idempotent database seed script for SBU Academic Portal."""

from __future__ import annotations

import os

from sqlalchemy import create_engine, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.config import Config
from app.models.campus import Campus
from app.models.user import User
from app.security.tokens import hash_password

PHNOM_PENH_CAMPUS = {
    "code": "PP-MAIN",
    "name_kh": "ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ",
    "name_en": "Preah Sīhanouk Rāja Buddhist University — Phnom Penh Main Campus",
    "address_kh": "មហាវិថីព្រះស៊ីសុវត្ថិ សង្កាត់ជ័យជំនះ ខណ្ឌដូនពេញ រាជធានីភ្នំពេញ",
    "address_en": "Preah Sisowath Quay, Sangkat Chey Chumneas, Khan Daun Penh, Phnom Penh, Cambodia",
    "is_active": True,
}

DEFAULT_SEED_PASSWORD = os.environ.get("SEED_DEFAULT_PASSWORD", "SbuPortal2026!")

SEED_USERS = [
    {
        "email": "admin@sbu.edu.kh",
        "role": "ADMIN",
        "full_name_kh": "អ្នកគ្រប់គ្រងការិយាល័យសិក្សា",
        "full_name_en": "SBU Registrar Admin",
        "preferred_locale": "km",
    },
    {
        "email": "instructor@sbu.edu.kh",
        "role": "INSTRUCTOR",
        "full_name_kh": "សាស្ត្រាចារ្យ សុខា ចាន់",
        "full_name_en": "Prof. Sokha Chan",
        "preferred_locale": "km",
    },
    {
        "email": "student@sbu.edu.kh",
        "role": "STUDENT",
        "full_name_kh": "ភិក្ខុ សុវណ្ណ វឌ្ឍនា",
        "full_name_en": "Bhikkhu Sovann Vathana",
        "preferred_locale": "km",
    },
]


def seed_campuses(session: Session) -> Campus:
    """Idempotently upsert the Phnom Penh Main Campus record and return it."""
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
    return session.scalar(select(Campus).where(Campus.code == PHNOM_PENH_CAMPUS["code"]))  # type: ignore[return-value]


def seed_users(session: Session, campus: Campus, *, password: str | None = None) -> None:
    """Idempotently create initial PP-MAIN ADMIN/INSTRUCTOR/STUDENT accounts without overwriting changes."""
    plain_password = password or os.environ.get("SEED_DEFAULT_PASSWORD", DEFAULT_SEED_PASSWORD)
    for account in SEED_USERS:
        existing = session.scalar(select(User.id).where(User.email == account["email"]))
        if existing is not None:
            continue
        stmt = (
            insert(User)
            .values(
                campus_id=campus.id,
                email=account["email"],
                password_hash=hash_password(plain_password),
                role=account["role"],
                full_name_kh=account["full_name_kh"],
                full_name_en=account["full_name_en"],
                preferred_locale=account["preferred_locale"],
                is_active=True,
                must_change_password=False,
            )
            .on_conflict_do_nothing(index_elements=[User.email])
        )
        session.execute(stmt)


def run_seed(database_url: str | None = None) -> None:
    """Run all idempotent seed steps against the configured database."""
    config = Config.from_env()
    url = database_url or config.DATABASE_URL
    should_seed_users = config.FLASK_ENV != "production" or (
        os.environ.get("SEED_DEFAULT_USERS", "false").strip().lower() in {"1", "true", "yes"}
    )

    engine = create_engine(url, pool_pre_ping=True)
    try:
        with Session(engine) as session, session.begin():
            campus = seed_campuses(session)
            if should_seed_users:
                seed_users(session, campus)
    finally:
        engine.dispose()


if __name__ == "__main__":
    run_seed()
    print("Seeded campus PP-MAIN and initial user accounts successfully.")
