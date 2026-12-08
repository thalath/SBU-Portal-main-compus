"""Campus Holiday Calendar ORM model (National, Buddhist, and International holidays)."""

from __future__ import annotations

from datetime import date, datetime
import uuid

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    String,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app import Base


class Holiday(Base):
    __tablename__ = "holidays"
    __table_args__ = (
        CheckConstraint(
            "end_date >= start_date",
            name="ck_holidays_date_range",
        ),
        CheckConstraint(
            "category IN ('NATIONAL', 'BUDDHIST', 'INTERNATIONAL')",
            name="ck_holidays_category",
        ),
        Index(
            "ix_holidays_campus_dates",
            "campus_id",
            "start_date",
            "end_date",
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
    name_kh: Mapped[str] = mapped_column(String(255), nullable=False)
    name_en: Mapped[str] = mapped_column(String(255), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    category: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("NOW()"),
    )
