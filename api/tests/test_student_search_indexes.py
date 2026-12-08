"""Integration tests for M3-T1 student pg_trgm GIN and composite facet indexes."""

from __future__ import annotations

from flask import Flask
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.campus import Campus
from app.models.student import Student


EXPECTED_TRGM_INDEXES = {
    "ix_students_full_name_kh_trgm": "full_name_kh",
    "ix_students_full_name_en_trgm": "full_name_en",
    "ix_students_student_code_trgm": "student_code",
}

EXPECTED_FACET_INDEXES = {
    "ix_students_campus_faculty_major_status": (
        "campus_id",
        "faculty_id",
        "major_id",
        "enrollment_status",
    ),
    "ix_students_campus_type_degree_gen_shift": (
        "campus_id",
        "student_type",
        "degree_level",
        "generation",
        "study_shift",
    ),
}


def test_student_pg_trgm_and_facet_indexes_exist_in_pg_indexes(app: Flask) -> None:
    engine = get_db_engine(app)

    with Session(engine) as session:
        rows = session.execute(
            text(
                """
                SELECT indexname, indexdef
                FROM pg_indexes
                WHERE schemaname = 'public'
                  AND tablename = 'students'
                """
            )
        ).all()

    indexes_by_name = {name: definition for name, definition in rows}

    for index_name, column_name in EXPECTED_TRGM_INDEXES.items():
        assert index_name in indexes_by_name, f"Missing GIN trigram index: {index_name}"
        index_def = indexes_by_name[index_name]
        assert "USING gin" in index_def
        assert column_name in index_def
        assert "gin_trgm_ops" in index_def

    for index_name, columns in EXPECTED_FACET_INDEXES.items():
        assert index_name in indexes_by_name, f"Missing facet index: {index_name}"
        index_def = indexes_by_name[index_name]
        assert "USING btree" in index_def
        expected_cols = ", ".join(columns)
        assert f"({expected_cols})" in index_def


def test_khmer_english_and_code_substring_search_and_facets(app: Flask) -> None:
    engine = get_db_engine(app)

    with Session(engine) as session:
        campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
        assert campus is not None

        # Khmer substring search (seeded Monk student: ភិក្ខុ សុវណ្ណ វឌ្ឍនា)
        khmer_monk_matches = session.scalars(
            select(Student).where(
                Student.campus_id == campus.id,
                Student.full_name_kh.ilike("%សុវណ្ណ%"),
            )
        ).all()
        assert [s.student_code for s in khmer_monk_matches] == ["SBU-2025-0001"]

        # Khmer substring search (seeded Lay student: សុខ ម៉ាលី)
        khmer_lay_matches = session.scalars(
            select(Student).where(
                Student.campus_id == campus.id,
                Student.full_name_kh.ilike("%ម៉ាលី%"),
            )
        ).all()
        assert [s.student_code for s in khmer_lay_matches] == ["SBU-2025-0002"]

        # English partial-match search (case-insensitive)
        english_matches = session.scalars(
            select(Student).where(
                Student.campus_id == campus.id,
                Student.full_name_en.ilike("%vathana%"),
            )
        ).all()
        assert [s.student_code for s in english_matches] == ["SBU-2025-0001"]

        # Student code partial-match search
        code_matches = session.scalars(
            select(Student).where(
                Student.campus_id == campus.id,
                Student.student_code.ilike("%2025-0002%"),
            )
        ).all()
        assert [s.student_code for s in code_matches] == ["SBU-2025-0002"]

        # Composite facet filter check (MONK_NOVICE, BACHELOR, gen 20, MORNING, ACTIVE)
        facet_matches = session.scalars(
            select(Student).where(
                Student.campus_id == campus.id,
                Student.student_type == "MONK_NOVICE",
                Student.degree_level == "BACHELOR",
                Student.generation == 20,
                Student.study_shift == "MORNING",
                Student.enrollment_status == "ACTIVE",
            )
        ).all()
        assert [s.student_code for s in facet_matches] == ["SBU-2025-0001"]
