"""Metadata & constraint tests for M2 academic, student, enrollment, and grade ORM models."""

from __future__ import annotations

from sqlalchemy import CheckConstraint, Numeric, UniqueConstraint

import app.models  # noqa: F401
from app import Base
from app.models import (
    Course,
    Enrollment,
    Faculty,
    Grade,
    Major,
    Section,
    Semester,
    Student,
)


EXPECTED_M2_TABLES = {
    "faculties",
    "majors",
    "courses",
    "semesters",
    "sections",
    "students",
    "enrollments",
    "grades",
}


def test_m2_models_registered_with_campus_id_and_uuidv7() -> None:
    assert EXPECTED_M2_TABLES <= set(Base.metadata.tables.keys())

    for table_name in EXPECTED_M2_TABLES:
        table = Base.metadata.tables[table_name]
        assert "id" in table.columns
        assert "campus_id" in table.columns
        assert table.columns["campus_id"].nullable is False
        assert table.columns["id"].server_default is not None


def test_m2_numeric_and_sbu_constraints_defined() -> None:
    credits_col = Course.__table__.columns["credits"]
    assert isinstance(credits_col.type, Numeric)
    assert (credits_col.type.precision, credits_col.type.scale) == (3, 1)

    gp_col = Grade.__table__.columns["grade_points"]
    assert isinstance(gp_col.type, Numeric)
    assert (gp_col.type.precision, gp_col.type.scale) == (2, 1)
    assert gp_col.nullable is True

    section_checks = {
        c.name for c in Section.__table__.constraints if isinstance(c, CheckConstraint)
    }
    assert {
        "ck_sections_shift",
        "ck_sections_days_of_week",
        "ck_sections_max_capacity",
        "ck_sections_grade_status",
    } <= section_checks

    student_checks = {
        c.name for c in Student.__table__.constraints if isinstance(c, CheckConstraint)
    }
    assert {
        "ck_students_gender",
        "ck_students_student_type",
        "ck_students_degree_level",
        "ck_students_generation",
        "ck_students_study_shift",
        "ck_students_foundation_year_status",
        "ck_students_enrollment_status",
    } <= student_checks

    grade_checks = {
        c.name for c in Grade.__table__.constraints if isinstance(c, CheckConstraint)
    }
    assert "ck_grades_letter_grade" in grade_checks

    enrollment_uniques = {
        tuple(c.columns.keys())
        for c in Enrollment.__table__.constraints
        if isinstance(c, UniqueConstraint)
    }
    assert ("section_id", "student_id") in enrollment_uniques

    for model_cls, expected_unique in (
        (Faculty, ("campus_id", "code")),
        (Major, ("campus_id", "code")),
        (Course, ("campus_id", "course_code")),
        (Semester, ("campus_id", "academic_year", "term_number")),
        (Student, ("campus_id", "student_code")),
    ):
        uniques = {
            tuple(c.columns.keys())
            for c in model_cls.__table__.constraints
            if isinstance(c, UniqueConstraint)
        }
        assert expected_unique in uniques
