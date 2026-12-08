"""Add pg_trgm GIN search indexes and composite facet indexes on students.

Revision ID: 0004_student_search_indexes
Revises: 0003_academic_grading_core
Create Date: 2026-12-08
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0004_student_search_indexes"
down_revision: str | None = "0003_academic_grading_core"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "ix_students_full_name_kh_trgm",
        "students",
        ["full_name_kh"],
        unique=False,
        postgresql_using="gin",
        postgresql_ops={"full_name_kh": "gin_trgm_ops"},
    )
    op.create_index(
        "ix_students_full_name_en_trgm",
        "students",
        ["full_name_en"],
        unique=False,
        postgresql_using="gin",
        postgresql_ops={"full_name_en": "gin_trgm_ops"},
    )
    op.create_index(
        "ix_students_student_code_trgm",
        "students",
        ["student_code"],
        unique=False,
        postgresql_using="gin",
        postgresql_ops={"student_code": "gin_trgm_ops"},
    )
    op.create_index(
        "ix_students_campus_faculty_major_status",
        "students",
        ["campus_id", "faculty_id", "major_id", "enrollment_status"],
        unique=False,
    )
    op.create_index(
        "ix_students_campus_type_degree_gen_shift",
        "students",
        ["campus_id", "student_type", "degree_level", "generation", "study_shift"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_students_campus_type_degree_gen_shift", table_name="students")
    op.drop_index("ix_students_campus_faculty_major_status", table_name="students")
    op.drop_index("ix_students_student_code_trgm", table_name="students")
    op.drop_index("ix_students_full_name_en_trgm", table_name="students")
    op.drop_index("ix_students_full_name_kh_trgm", table_name="students")
