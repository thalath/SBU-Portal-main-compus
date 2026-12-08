"""Create holidays table and composite audit_logs viewer index.

Revision ID: 0006_holidays_and_audit_indexes
Revises: 0005_csv_import_jobs
Create Date: 2026-12-08
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0006_holidays_and_audit_indexes"
down_revision: str | None = "0005_csv_import_jobs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "holidays",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
            server_default=sa.text("uuidv7()"),
        ),
        sa.Column(
            "campus_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("campuses.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("name_kh", sa.String(length=255), nullable=False),
        sa.Column("name_en", sa.String(length=255), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("category", sa.String(length=20), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.CheckConstraint(
            "end_date >= start_date",
            name="ck_holidays_date_range",
        ),
        sa.CheckConstraint(
            "category IN ('NATIONAL', 'BUDDHIST', 'INTERNATIONAL')",
            name="ck_holidays_category",
        ),
    )
    op.create_index(
        "ix_holidays_campus_id",
        "holidays",
        ["campus_id"],
        unique=False,
    )
    op.create_index(
        "ix_holidays_campus_dates",
        "holidays",
        ["campus_id", "start_date", "end_date"],
        unique=False,
    )
    op.create_index(
        "ix_audit_logs_campus_created_entity",
        "audit_logs",
        ["campus_id", sa.text("created_at DESC"), "entity_type"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_audit_logs_campus_created_entity", table_name="audit_logs")
    op.drop_index("ix_holidays_campus_dates", table_name="holidays")
    op.drop_index("ix_holidays_campus_id", table_name="holidays")
    op.drop_table("holidays")
