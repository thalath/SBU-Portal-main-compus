"""Create academic structure, student profiles, enrollments, and grades tables.

Revision ID: 0003_academic_grading_core
Revises: 0002_auth_and_audit
Create Date: 2026-12-08
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003_academic_grading_core"
down_revision: str | None = "0002_auth_and_audit"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "faculties",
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
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name_kh", sa.String(length=255), nullable=False),
        sa.Column("name_en", sa.String(length=255), nullable=False),
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.UniqueConstraint("campus_id", "code", name="uq_faculties_campus_code"),
    )
    op.create_index("ix_faculties_campus_id", "faculties", ["campus_id"], unique=False)

    op.create_table(
        "majors",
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
            "faculty_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("faculties.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name_kh", sa.String(length=255), nullable=False),
        sa.Column("name_en", sa.String(length=255), nullable=False),
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.UniqueConstraint("campus_id", "code", name="uq_majors_campus_code"),
    )
    op.create_index("ix_majors_campus_id", "majors", ["campus_id"], unique=False)
    op.create_index("ix_majors_faculty_id", "majors", ["faculty_id"], unique=False)

    op.create_table(
        "courses",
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
            "major_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("majors.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("course_code", sa.String(length=32), nullable=False),
        sa.Column("title_kh", sa.String(length=255), nullable=False),
        sa.Column("title_en", sa.String(length=255), nullable=False),
        sa.Column("credits", sa.Numeric(precision=3, scale=1), nullable=False),
        sa.Column(
            "is_active",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("true"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.UniqueConstraint(
            "campus_id",
            "course_code",
            name="uq_courses_campus_course_code",
        ),
        sa.CheckConstraint(
            "credits > 0 AND credits <= 12.0",
            name="ck_courses_credits",
        ),
    )
    op.create_index("ix_courses_campus_id", "courses", ["campus_id"], unique=False)
    op.create_index("ix_courses_major_id", "courses", ["major_id"], unique=False)

    op.create_table(
        "semesters",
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
        sa.Column("academic_year", sa.String(length=20), nullable=False),
        sa.Column("term_number", sa.Integer(), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("grade_submission_deadline", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            nullable=False,
            server_default=sa.text("'UPCOMING'"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.UniqueConstraint(
            "campus_id",
            "academic_year",
            "term_number",
            name="uq_semesters_campus_year_term",
        ),
        sa.CheckConstraint("term_number IN (1, 2)", name="ck_semesters_term_number"),
        sa.CheckConstraint("end_date >= start_date", name="ck_semesters_date_range"),
        sa.CheckConstraint(
            "status IN ('UPCOMING', 'ACTIVE', 'CLOSED')",
            name="ck_semesters_status",
        ),
    )
    op.create_index("ix_semesters_campus_id", "semesters", ["campus_id"], unique=False)

    op.create_table(
        "sections",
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
            "semester_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("semesters.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "course_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("courses.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "instructor_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("section_code", sa.String(length=32), nullable=False),
        sa.Column("shift", sa.String(length=20), nullable=False),
        sa.Column("days_of_week", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("start_time", sa.Time(), nullable=False),
        sa.Column("end_time", sa.Time(), nullable=False),
        sa.Column("room", sa.String(length=64), nullable=True),
        sa.Column("max_capacity", sa.Integer(), nullable=False),
        sa.Column(
            "grade_status",
            sa.String(length=24),
            nullable=False,
            server_default=sa.text("'DRAFT'"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.UniqueConstraint(
            "semester_id",
            "course_id",
            "section_code",
            name="uq_sections_semester_course_code",
        ),
        sa.CheckConstraint(
            "shift IN ('MORNING', 'AFTERNOON')",
            name="ck_sections_shift",
        ),
        sa.CheckConstraint(
            "days_of_week <@ ARRAY['MON','TUE','WED','THU','FRI','SAT']::TEXT[] "
            "AND cardinality(days_of_week) >= 1",
            name="ck_sections_days_of_week",
        ),
        sa.CheckConstraint("max_capacity > 0", name="ck_sections_max_capacity"),
        sa.CheckConstraint(
            "grade_status IN ('DRAFT', 'SUBMITTED', 'PUBLISHED_LOCKED')",
            name="ck_sections_grade_status",
        ),
    )
    op.create_index("ix_sections_campus_id", "sections", ["campus_id"], unique=False)
    op.create_index("ix_sections_semester_id", "sections", ["semester_id"], unique=False)
    op.create_index("ix_sections_course_id", "sections", ["course_id"], unique=False)
    op.create_index("ix_sections_instructor_id", "sections", ["instructor_id"], unique=False)

    op.create_table(
        "students",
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
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
            unique=True,
        ),
        sa.Column("student_code", sa.String(length=32), nullable=False),
        sa.Column("full_name_kh", sa.String(length=255), nullable=False),
        sa.Column("full_name_en", sa.String(length=255), nullable=False),
        sa.Column("gender", sa.String(length=16), nullable=False),
        sa.Column("date_of_birth", sa.Date(), nullable=True),
        sa.Column("phone", sa.String(length=32), nullable=True),
        sa.Column("student_type", sa.String(length=20), nullable=False),
        sa.Column("monastic_title_kh", sa.String(length=128), nullable=True),
        sa.Column("monastic_title_en", sa.String(length=128), nullable=True),
        sa.Column("pagoda_name_kh", sa.String(length=255), nullable=True),
        sa.Column("pagoda_name_en", sa.String(length=255), nullable=True),
        sa.Column("pagoda_province", sa.String(length=128), nullable=True),
        sa.Column("address_kh", sa.Text(), nullable=True),
        sa.Column("address_en", sa.Text(), nullable=True),
        sa.Column("emergency_contact_name", sa.String(length=255), nullable=True),
        sa.Column("emergency_contact_phone", sa.String(length=32), nullable=True),
        sa.Column(
            "faculty_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("faculties.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "major_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("majors.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("degree_level", sa.String(length=20), nullable=False),
        sa.Column("generation", sa.Integer(), nullable=False),
        sa.Column("study_shift", sa.String(length=20), nullable=False),
        sa.Column(
            "foundation_year_status",
            sa.String(length=20),
            nullable=False,
            server_default=sa.text("'IN_PROGRESS'"),
        ),
        sa.Column(
            "enrollment_status",
            sa.String(length=20),
            nullable=False,
            server_default=sa.text("'ACTIVE'"),
        ),
        sa.Column("admission_date", sa.Date(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.UniqueConstraint(
            "campus_id",
            "student_code",
            name="uq_students_campus_student_code",
        ),
        sa.CheckConstraint("gender IN ('MALE', 'FEMALE', 'OTHER')", name="ck_students_gender"),
        sa.CheckConstraint(
            "student_type IN ('MONK_NOVICE', 'LAY')",
            name="ck_students_student_type",
        ),
        sa.CheckConstraint(
            "degree_level IN ('ASSOCIATE', 'BACHELOR', 'MASTER', 'PHD')",
            name="ck_students_degree_level",
        ),
        sa.CheckConstraint("generation > 0", name="ck_students_generation"),
        sa.CheckConstraint(
            "study_shift IN ('MORNING', 'AFTERNOON')",
            name="ck_students_study_shift",
        ),
        sa.CheckConstraint(
            "foundation_year_status IN ('IN_PROGRESS', 'COMPLETED', 'EXEMPT')",
            name="ck_students_foundation_year_status",
        ),
        sa.CheckConstraint(
            "enrollment_status IN ('ACTIVE', 'ON_LEAVE', 'GRADUATED', 'SUSPENDED', 'WITHDRAWN')",
            name="ck_students_enrollment_status",
        ),
    )
    op.create_index("ix_students_campus_id", "students", ["campus_id"], unique=False)
    op.create_index("ix_students_faculty_id", "students", ["faculty_id"], unique=False)
    op.create_index("ix_students_major_id", "students", ["major_id"], unique=False)

    op.create_table(
        "enrollments",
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
            "section_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("sections.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "student_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("students.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "status",
            sa.String(length=20),
            nullable=False,
            server_default=sa.text("'ENROLLED'"),
        ),
        sa.Column(
            "enrolled_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.Column("dropped_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.UniqueConstraint(
            "section_id",
            "student_id",
            name="uq_enrollments_section_student",
        ),
        sa.CheckConstraint(
            "status IN ('ENROLLED', 'DROPPED', 'WITHDRAWN', 'COMPLETED')",
            name="ck_enrollments_status",
        ),
    )
    op.create_index("ix_enrollments_campus_id", "enrollments", ["campus_id"], unique=False)
    op.create_index("ix_enrollments_section_id", "enrollments", ["section_id"], unique=False)
    op.create_index("ix_enrollments_student_id", "enrollments", ["student_id"], unique=False)

    op.create_table(
        "grades",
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
            "enrollment_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("enrollments.id", ondelete="RESTRICT"),
            nullable=False,
            unique=True,
        ),
        sa.Column("letter_grade", sa.String(length=4), nullable=False),
        sa.Column("grade_points", sa.Numeric(precision=2, scale=1), nullable=True),
        sa.Column(
            "is_published",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("locked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_by",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("NOW()"),
        ),
        sa.CheckConstraint(
            "letter_grade IN ('A','A-','B+','B','B-','C+','C','C-','D+','D','F','W','I')",
            name="ck_grades_letter_grade",
        ),
    )
    op.create_index("ix_grades_campus_id", "grades", ["campus_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_grades_campus_id", table_name="grades")
    op.drop_table("grades")

    op.drop_index("ix_enrollments_student_id", table_name="enrollments")
    op.drop_index("ix_enrollments_section_id", table_name="enrollments")
    op.drop_index("ix_enrollments_campus_id", table_name="enrollments")
    op.drop_table("enrollments")

    op.drop_index("ix_students_major_id", table_name="students")
    op.drop_index("ix_students_faculty_id", table_name="students")
    op.drop_index("ix_students_campus_id", table_name="students")
    op.drop_table("students")

    op.drop_index("ix_sections_instructor_id", table_name="sections")
    op.drop_index("ix_sections_course_id", table_name="sections")
    op.drop_index("ix_sections_semester_id", table_name="sections")
    op.drop_index("ix_sections_campus_id", table_name="sections")
    op.drop_table("sections")

    op.drop_index("ix_semesters_campus_id", table_name="semesters")
    op.drop_table("semesters")

    op.drop_index("ix_courses_major_id", table_name="courses")
    op.drop_index("ix_courses_campus_id", table_name="courses")
    op.drop_table("courses")

    op.drop_index("ix_majors_faculty_id", table_name="majors")
    op.drop_index("ix_majors_campus_id", table_name="majors")
    op.drop_table("majors")

    op.drop_index("ix_faculties_campus_id", table_name="faculties")
    op.drop_table("faculties")
