"""Create csv_import_jobs staging table for CSV bulk imports.

Revision ID: 0005_csv_import_jobs
Revises: 0004_student_search_indexes
Create Date: 2026-12-08
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005_csv_import_jobs"
down_revision: str | None = "0004_student_search_indexes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "csv_import_jobs",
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
        sa.Column(
            "actor_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("import_type", sa.String(length=20), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            nullable=False,
            server_default=sa.text("'DRY_RUN'"),
        ),
        sa.Column(
            "total_rows",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "valid_rows",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "error_rows",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "staged_payload",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "errors_payload",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column("committed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "import_type IN ('STUDENTS', 'COURSES', 'ENROLLMENTS')",
            name="ck_csv_import_jobs_import_type",
        ),
        sa.CheckConstraint(
            "status IN ('DRY_RUN', 'COMMITTED', 'EXPIRED')",
            name="ck_csv_import_jobs_status",
        ),
        sa.CheckConstraint(
            "total_rows >= 0 AND valid_rows >= 0 AND error_rows >= 0",
            name="ck_csv_import_jobs_row_counts",
        ),
    )
    op.create_index(
        "ix_csv_import_jobs_campus_id",
        "csv_import_jobs",
        ["campus_id"],
        unique=False,
    )
    op.create_index(
        "ix_csv_import_jobs_actor_user_id",
        "csv_import_jobs",
        ["actor_user_id"],
        unique=False,
    )
    op.create_index(
        "ix_csv_import_jobs_campus_created",
        "csv_import_jobs",
        ["campus_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_csv_import_jobs_campus_created", table_name="csv_import_jobs")
    op.drop_index("ix_csv_import_jobs_actor_user_id", table_name="csv_import_jobs")
    op.drop_index("ix_csv_import_jobs_campus_id", table_name="csv_import_jobs")
    op.drop_table("csv_import_jobs")
