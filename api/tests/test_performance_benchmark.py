"""Performance & PostgreSQL 18 EXPLAIN ANALYZE verification on a 5,000-student Phnom Penh dataset."""

from __future__ import annotations

from flask import Flask
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.student import Student
from scripts.benchmark_5k_students import (
    PDF_RENDER_BUDGET_MS,
    READ_P95_BUDGET_MS,
    extract_plan_indexes,
    percentile,
    run_benchmark,
)


def test_percentile_and_plan_index_extraction_helpers() -> None:
    assert percentile([10.0, 20.0, 30.0, 40.0, 50.0], 95) == 50.0
    assert percentile([5.0], 95) == 5.0

    sample_plan = {
        "Node Type": "Limit",
        "Plans": [
            {
                "Node Type": "Bitmap Heap Scan",
                "Plans": [
                    {
                        "Node Type": "Bitmap Index Scan",
                        "Index Name": "ix_students_full_name_kh_trgm",
                    }
                ],
            }
        ],
    }
    assert extract_plan_indexes(sample_plan) == {"ix_students_full_name_kh_trgm"}


def test_5000_student_p95_reads_index_usage_and_pdf_render_within_budgets(app: Flask) -> None:
    engine = get_db_engine(app)

    with app.app_context():
        report = run_benchmark(engine, student_count=5_000, iterations=5, flask_app=app)

    assert report.inserted_count == 5_000
    assert report.overall_p95_ms < READ_P95_BUDGET_MS, (
        f"Overall p95 read latency {report.overall_p95_ms:.2f}ms exceeded {READ_P95_BUDGET_MS}ms"
    )

    scenarios_by_name = {s.name: s for s in report.scenarios}
    for expected_name in (
        "khmer_trgm_search",
        "english_trgm_search",
        "student_code_trgm_search",
        "multi_facet_type_degree_gen_shift",
        "multi_facet_faculty_major_status",
    ):
        assert expected_name in scenarios_by_name, f"Missing scenario: {expected_name}"
        scenario = scenarios_by_name[expected_name]
        assert scenario.result_total > 0, f"Scenario {expected_name} returned 0 rows"
        assert scenario.p95_ms < READ_P95_BUDGET_MS, (
            f"Scenario {expected_name} p95 {scenario.p95_ms:.2f}ms exceeded {READ_P95_BUDGET_MS}ms"
        )

    # Verify PostgreSQL 18 EXPLAIN ANALYZE actually used our GIN pg_trgm & B-tree facet indexes
    plans_by_name = {p.name: p for p in report.explain_plans}
    assert "ix_students_full_name_kh_trgm" in plans_by_name["khmer_trgm_search"].indexes_used
    assert "ix_students_full_name_en_trgm" in plans_by_name["english_trgm_search"].indexes_used
    assert "ix_students_student_code_trgm" in plans_by_name["student_code_trgm_search"].indexes_used
    assert (
        "ix_students_campus_type_degree_gen_shift"
        in plans_by_name["multi_facet_type_degree_gen_shift"].indexes_used
    )
    assert (
        "ix_students_campus_faculty_major_status"
        in plans_by_name["multi_facet_faculty_major_status"].indexes_used
    )

    # Verify WeasyPrint bilingual Khmer PDF transcript render budget (< 3 seconds)
    assert report.pdf_render_ms < PDF_RENDER_BUDGET_MS, (
        f"PDF render {report.pdf_render_ms:.2f}ms exceeded {PDF_RENDER_BUDGET_MS}ms"
    )
    assert report.pdf_size_bytes > 5_000

    # Verify transaction rollback left zero synthetic benchmark rows behind
    with Session(engine) as session:
        leftover = int(
            session.scalar(
                select(func.count(Student.id)).where(
                    Student.student_code.like("SBU-BENCH-%")
                )
            )
            or 0
        )
    assert leftover == 0, f"Benchmark transaction rollback leaked {leftover} synthetic rows"
