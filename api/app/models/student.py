"""Student academic profile ORM model supporting MONK_NOVICE and LAY students."""

from __future__ import annotations

from datetime import date, datetime
import uuid

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app import Base


class Student(Base):
    __tablename__ = "students"
    __table_args__ = (
        UniqueConstraint(
            "campus_id",
            "student_code",
            name="uq_students_campus_student_code",
        ),
        CheckConstraint(
            "gender IN ('MALE', 'FEMALE', 'OTHER')",
            name="ck_students_gender",
        ),
        CheckConstraint(
            "student_type IN ('MONK_NOVICE', 'LAY')",
            name="ck_students_student_type",
        ),
        CheckConstraint(
            "degree_level IN ('ASSOCIATE', 'BACHELOR', 'MASTER', 'PHD')",
            name="ck_students_degree_level",
        ),
        CheckConstraint(
            "generation > 0",
            name="ck_students_generation",
        ),
        CheckConstraint(
            "study_shift IN ('MORNING', 'AFTERNOON')",
            name="ck_students_study_shift",
        ),
        CheckConstraint(
            "foundation_year_status IN ('IN_PROGRESS', 'COMPLETED', 'EXEMPT')",
            name="ck_students_foundation_year_status",
        ),
        CheckConstraint(
            "enrollment_status IN ('ACTIVE', 'ON_LEAVE', 'GRADUATED', 'SUSPENDED', 'WITHDRAWN')",
            name="ck_students_enrollment_status",
        ),
        Index(
            "ix_students_full_name_kh_trgm",
            "full_name_kh",
            postgresql_using="gin",
            postgresql_ops={"full_name_kh": "gin_trgm_ops"},
        ),
        Index(
            "ix_students_full_name_en_trgm",
            "full_name_en",
            postgresql_using="gin",
            postgresql_ops={"full_name_en": "gin_trgm_ops"},
        ),
        Index(
            "ix_students_student_code_trgm",
            "student_code",
            postgresql_using="gin",
            postgresql_ops={"student_code": "gin_trgm_ops"},
        ),
        Index(
            "ix_students_campus_faculty_major_status",
            "campus_id",
            "faculty_id",
            "major_id",
            "enrollment_status",
        ),
        Index(
            "ix_students_campus_type_degree_gen_shift",
            "campus_id",
            "student_type",
            "degree_level",
            "generation",
            "study_shift",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=text("uuidv7()"),
    )
    campus_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("campuses.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        unique=True,
        nullable=True,
    )
    student_code: Mapped[str] = mapped_column(String(32), nullable=False)
    full_name_kh: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name_en: Mapped[str] = mapped_column(String(255), nullable=False)
    gender: Mapped[str] = mapped_column(String(16), nullable=False)
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    phone: Mapped[str | None] = mapped_column(String(32), nullable=True)

    # Monastic vs. Lay student attributes
    student_type: Mapped[str] = mapped_column(String(20), nullable=False)
    monastic_title_kh: Mapped[str | None] = mapped_column(String(128), nullable=True)
    monastic_title_en: Mapped[str | None] = mapped_column(String(128), nullable=True)
    pagoda_name_kh: Mapped[str | None] = mapped_column(String(255), nullable=True)
    pagoda_name_en: Mapped[str | None] = mapped_column(String(255), nullable=True)
    pagoda_province: Mapped[str | None] = mapped_column(String(128), nullable=True)
    address_kh: Mapped[str | None] = mapped_column(Text, nullable=True)
    address_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    emergency_contact_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    emergency_contact_phone: Mapped[str | None] = mapped_column(String(32), nullable=True)

    # Academic placement
    faculty_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("faculties.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    major_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("majors.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    degree_level: Mapped[str] = mapped_column(String(20), nullable=False)
    generation: Mapped[int] = mapped_column(Integer, nullable=False)
    study_shift: Mapped[str] = mapped_column(String(20), nullable=False)
    foundation_year_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        server_default=text("'IN_PROGRESS'"),
    )
    enrollment_status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        server_default=text("'ACTIVE'"),
    )
    admission_date: Mapped[date | None] = mapped_column(Date, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("NOW()"),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("NOW()"),
    )


class StudentIdSequence(Base):
    """Atomic per-campus, per-degree, per-year counter for Student IDs (e.g. B20260001)."""

    __tablename__ = "student_id_sequences"
    __table_args__ = (
        CheckConstraint(
            "degree_level IN ('ASSOCIATE', 'BACHELOR', 'MASTER', 'PHD')",
            name="ck_student_id_sequences_degree_level",
        ),
        CheckConstraint(
            "registration_year >= 1900 AND registration_year <= 9999",
            name="ck_student_id_sequences_year",
        ),
        CheckConstraint(
            "last_number >= 0",
            name="ck_student_id_sequences_last_number",
        ),
    )

    campus_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("campuses.id", ondelete="RESTRICT"),
        primary_key=True,
        nullable=False,
    )
    degree_level: Mapped[str] = mapped_column(
        String(20),
        primary_key=True,
        nullable=False,
    )
    registration_year: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        nullable=False,
    )
    last_number: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        server_default=text("0"),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("NOW()"),
    )
