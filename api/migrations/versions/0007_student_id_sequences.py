"""Create student_id_sequences table for atomic degree+year Student ID generation.

Revision ID: 0007_student_id_sequences
Revises: 0006_holidays_and_audit_indexes
Create Date: 2026-12-09
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007_student_id_sequences"
down_revision: str | None = "0006_holidays_and_audit_indexes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "student_id_sequences",
        sa.Column(
            "campus_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("campuses.id", ondelete="RESTRICT"),
            primary_key=True,
            nullable=False,
        ),
        sa.Column(
            "degree_level",
            sa.String(length=20),
            primary_key=True,
            nullable=False,
        ),
        sa.Column(
            "registration_year",
            sa.Integer(),
            primary_key=True,
            nullable=False,
        ),
        sa.Column(
            "last_number",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.CheckConstraint(
            "degree_level IN ('ASSOCIATE', 'BACHELOR', 'MASTER', 'PHD')",
            name="ck_student_id_sequences_degree_level",
        ),
        sa.CheckConstraint(
            "registration_year >= 1900 AND registration_year <= 9999",
            name="ck_student_id_sequences_year",
        ),
        sa.CheckConstraint(
            "last_number >= 0",
            name="ck_student_id_sequences_last_number",
        ),
    )


def downgrade() -> None:
    op.drop_table("student_id_sequences")
