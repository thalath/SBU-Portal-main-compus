"""5,000-student Phnom Penh performance benchmark & PostgreSQL 18 EXPLAIN ANALYZE verifier.

Usage:
    python scripts/benchmark_5k_students.py
    python scripts/benchmark_5k_students.py --count 5000 --iterations 5 --json

All synthetic records are inserted inside a single rolled-back database transaction
so running this benchmark leaves zero leftover rows in PostgreSQL.
"""

from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass
from datetime import date
import json
import math
from pathlib import Path
import sys
import time
from typing import Any
from uuid import UUID

API_ROOT = Path(__file__).resolve().parents[1]
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from flask import Flask, has_app_context
from sqlalchemy import Engine, insert, select, text
from sqlalchemy.orm import Session

from app import create_app, get_db_engine
from app.models.academic import Faculty, Major
from app.models.campus import Campus
from app.models.student import Student
from app.services.student_service import list_students
from app.services.transcript_service import render_unofficial_transcript_pdf

READ_P95_BUDGET_MS = 500.0
PDF_RENDER_BUDGET_MS = 3_000.0

_KHMER_SURNAMES = (
    ("សុខ", "Sok"),
    ("ចាន់", "Chan"),
    ("កែវ", "Keo"),
    ("លី", "Ly"),
    ("ហេង", "Heng"),
    ("ពេជ្រ", "Pich"),
    ("នួន", "Noun"),
    ("រស់", "Ros"),
    ("សេង", "Seng"),
    ("គឹម", "Kim"),
    ("វ៉ាន់", "Vann"),
    ("ប្រាក់", "Prak"),
)

_KHMER_GIVEN_NAMES = (
    ("វិបុល", "Vibol"),
    ("ដារ៉ា", "Dara"),
    ("ម៉ាលី", "Maly"),
    ("សោភា", "Sophea"),
    ("ពិសិដ្ឋ", "Piseth"),
    ("រតនា", "Ratana"),
    ("បញ្ញា", "Panhnha"),
    ("សំណាង", "Samnang"),
    ("កញ្ញា", "Kanha"),
    ("ធីតា", "Thida"),
    ("វីរៈ", "Vireak"),
    ("សុជាតិ", "Socheat"),
)

_MONASTIC_TITLES = (
    ("ព្រះភិក្ខុ", "Bhikkhu"),
    ("សាមណេរ", "Samanera"),
)

_PAGODAS = (
    ("វត្តឧណ្ណាលោម", "Wat Ounalom"),
    ("វត្តលង្កា", "Wat Langka"),
    ("វត្តបទុមវតី", "Wat Botum"),
    ("វត្តសារាវ័ន្ត", "Wat Saravan"),
)

_DEGREE_LEVELS = ("BACHELOR", "BACHELOR", "BACHELOR", "ASSOCIATE", "MASTER", "PHD")
_SHIFTS = ("MORNING", "AFTERNOON")
_FOUNDATION_STATUSES = ("COMPLETED", "IN_PROGRESS", "EXEMPT")
_ENROLLMENT_STATUSES = (
    "ACTIVE",
    "ACTIVE",
    "ACTIVE",
    "ACTIVE",
    "ACTIVE",
    "ACTIVE",
    "ACTIVE",
    "GRADUATED",
    "ON_LEAVE",
    "WITHDRAWN",
)

# Distinctive selective marker injected into ~20 of 5,000 rows (~0.4% selectivity)
_KHMER_MARKER = "ចន្ទ្រាវឌ្ឍនា"
_ENGLISH_MARKER = "Chandravathana"
_CODE_MARKER = "BENCH-042"


@dataclass(frozen=True)
class QueryLatencyResult:
    """Measured latency statistics for one read query scenario."""

    name: str
    iterations: int
    result_total: int
    p50_ms: float
    p95_ms: float
    max_ms: float


@dataclass(frozen=True)
class ExplainPlanSummary:
    """Summary extracted from PostgreSQL 18 EXPLAIN (ANALYZE, FORMAT JSON)."""

    name: str
    execution_time_ms: float
    planning_time_ms: float
    indexes_used: list[str]
    node_types: list[str]


@dataclass(frozen=True)
class BenchmarkReport:
    """Complete 5,000-student performance and index verification report."""

    inserted_count: int
    insert_elapsed_ms: float
    analyze_elapsed_ms: float
    overall_p50_ms: float
    overall_p95_ms: float
    overall_max_ms: float
    scenarios: list[QueryLatencyResult]
    explain_plans: list[ExplainPlanSummary]
    pdf_render_ms: float
    pdf_size_bytes: int


def percentile(samples: list[float], pct: float) -> float:
    """Return the nearest-rank percentile (0..100) for a non-empty list of samples."""
    if not samples:
        raise ValueError("samples must not be empty")
    ordered = sorted(samples)
    rank = max(1, math.ceil((pct / 100.0) * len(ordered)))
    return round(ordered[min(rank, len(ordered)) - 1], 2)


def extract_plan_indexes(plan_node: dict[str, Any]) -> set[str]:
    """Recursively collect every Index Name referenced in a PostgreSQL JSON plan tree."""
    indexes: set[str] = set()
    index_name = plan_node.get("Index Name")
    if isinstance(index_name, str) and index_name:
        indexes.add(index_name)
    for child in plan_node.get("Plans", []) or []:
        if isinstance(child, dict):
            indexes.update(extract_plan_indexes(child))
    return indexes


def _extract_node_types(plan_node: dict[str, Any]) -> list[str]:
    nodes: list[str] = []
    node_type = plan_node.get("Node Type")
    if isinstance(node_type, str) and node_type:
        nodes.append(node_type)
    for child in plan_node.get("Plans", []) or []:
        if isinstance(child, dict):
            nodes.extend(_extract_node_types(child))
    return nodes


def _build_synthetic_student_rows(
    *,
    campus_id: UUID,
    major_pairs: list[tuple[UUID, UUID]],
    count: int,
) -> list[dict[str, Any]]:
    """Build ``count`` realistic bilingual Phnom Penh synthetic student dictionaries."""
    rows: list[dict[str, Any]] = []
    n_majors = len(major_pairs)
    n_surnames = len(_KHMER_SURNAMES)
    n_given = len(_KHMER_GIVEN_NAMES)

    for idx in range(1, count + 1):
        faculty_id, major_id = major_pairs[(idx - 1) % n_majors]
        sur_kh, sur_en = _KHMER_SURNAMES[idx % n_surnames]
        giv_kh, giv_en = _KHMER_GIVEN_NAMES[(idx // n_surnames) % n_given]

        # Inject distinctive selective marker in ~20 rows across the 5,000-row dataset
        if idx % 250 == 42:
            full_name_kh = f"{sur_kh} {_KHMER_MARKER} {idx}"
            full_name_en = f"{sur_en} {_ENGLISH_MARKER} {idx}"
        else:
            full_name_kh = f"{sur_kh} {giv_kh} {idx}"
            full_name_en = f"{sur_en} {giv_en} {idx}"

        is_monk = idx % 2 == 1
        student_type = "MONK_NOVICE" if is_monk else "LAY"
        gender = "MALE" if is_monk else ("FEMALE" if (idx // 2) % 2 == 0 else "MALE")
        degree_level = _DEGREE_LEVELS[(idx // 3) % len(_DEGREE_LEVELS)]
        generation = 10 + ((idx // 5) % 15)  # Cohorts 10..24
        study_shift = _SHIFTS[(idx // 2) % 2]
        foundation_status = _FOUNDATION_STATUSES[(idx // 4) % len(_FOUNDATION_STATUSES)]
        enrollment_status = _ENROLLMENT_STATUSES[(idx // 7) % len(_ENROLLMENT_STATUSES)]

        if is_monk:
            title_kh, title_en = _MONASTIC_TITLES[idx % len(_MONASTIC_TITLES)]
            pagoda_kh, pagoda_en = _PAGODAS[idx % len(_PAGODAS)]
            monastic_fields: dict[str, Any] = {
                "monastic_title_kh": title_kh,
                "monastic_title_en": title_en,
                "pagoda_name_kh": pagoda_kh,
                "pagoda_name_en": pagoda_en,
                "pagoda_province": "Phnom Penh",
                "address_kh": None,
                "address_en": None,
                "emergency_contact_name": None,
                "emergency_contact_phone": None,
            }
        else:
            monastic_fields = {
                "monastic_title_kh": None,
                "monastic_title_en": None,
                "pagoda_name_kh": None,
                "pagoda_name_en": None,
                "pagoda_province": None,
                "address_kh": f"សង្កាត់ចតុមុខ ខណ្ឌដូនពេញ ភ្នំពេញ #{idx}",
                "address_en": f"Chaktomuk, Daun Penh, Phnom Penh #{idx}",
                "emergency_contact_name": f"{sur_en} Guardian",
                "emergency_contact_phone": f"012{idx:06d}"[:10],
            }

        rows.append(
            {
                "campus_id": campus_id,
                "user_id": None,
                "student_code": f"SBU-BENCH-{idx:05d}",
                "full_name_kh": full_name_kh,
                "full_name_en": full_name_en,
                "gender": gender,
                "date_of_birth": date(1998 + (idx % 8), 1 + (idx % 12), 1 + (idx % 28)),
                "phone": f"099{idx:06d}"[:10],
                "student_type": student_type,
                "faculty_id": faculty_id,
                "major_id": major_id,
                "degree_level": degree_level,
                "generation": generation,
                "study_shift": study_shift,
                "foundation_year_status": foundation_status,
                "enrollment_status": enrollment_status,
                "admission_date": date(2025, 10, 1),
                **monastic_fields,
            }
        )
    return rows


def _run_explain_json(
    session: Session,
    *,
    name: str,
    sql: str,
    params: dict[str, Any],
) -> ExplainPlanSummary:
    raw = session.execute(
        text(f"EXPLAIN (ANALYZE, FORMAT JSON) {sql}"),
        params,
    ).scalar_one()
    plan_doc = raw[0] if isinstance(raw, list) else json.loads(raw)[0]
    root_plan = plan_doc["Plan"]
    return ExplainPlanSummary(
        name=name,
        execution_time_ms=round(float(plan_doc.get("Execution Time", 0.0)), 3),
        planning_time_ms=round(float(plan_doc.get("Planning Time", 0.0)), 3),
        indexes_used=sorted(extract_plan_indexes(root_plan)),
        node_types=_extract_node_types(root_plan),
    )


def run_benchmark(
    engine: Engine,
    *,
    student_count: int = 5_000,
    iterations: int = 5,
    flask_app: Flask | None = None,
) -> BenchmarkReport:
    """Execute the isolated 5,000-student benchmark inside a rolled-back transaction."""
    if not has_app_context():
        target_app = flask_app or create_app()
        dispose_created = flask_app is None
        try:
            with target_app.app_context():
                return run_benchmark(
                    engine,
                    student_count=student_count,
                    iterations=iterations,
                    flask_app=target_app,
                )
        finally:
            if dispose_created:
                get_db_engine(target_app).dispose()

    with engine.connect() as conn:
        trans = conn.begin()
        try:
            session = Session(bind=conn, autoflush=False, expire_on_commit=False)

            campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            if campus is None:
                raise RuntimeError("Seeded Phnom Penh Main Campus (PP-MAIN) not found.")

            majors = session.execute(
                select(Major.faculty_id, Major.id)
                .join(Faculty, Faculty.id == Major.faculty_id)
                .where(Major.campus_id == campus.id)
                .order_by(Faculty.code.asc(), Major.code.asc())
            ).all()
            if not majors:
                raise RuntimeError("Seeded majors for PP-MAIN not found.")
            major_pairs = [(row[0], row[1]) for row in majors]

            seeded_monk = session.scalar(
                select(Student).where(
                    Student.campus_id == campus.id,
                    Student.student_code == "SBU-2025-0001",
                )
            )
            if seeded_monk is None:
                raise RuntimeError("Seeded student SBU-2025-0001 not found.")

            # 1. Bulk-insert 5,000 synthetic students inside the isolated transaction
            synthetic_rows = _build_synthetic_student_rows(
                campus_id=campus.id,
                major_pairs=major_pairs,
                count=student_count,
            )
            insert_start = time.perf_counter()
            chunk_size = 1_000
            for start in range(0, len(synthetic_rows), chunk_size):
                session.execute(insert(Student), synthetic_rows[start : start + chunk_size])
            session.flush()
            insert_elapsed_ms = round((time.perf_counter() - insert_start) * 1000.0, 2)

            # Flush GIN pending lists (matching autovacuum in production) and update planner
            # statistics within this transaction so PostgreSQL 18 evaluates GIN trigram costs accurately.
            analyze_start = time.perf_counter()
            for trgm_index in (
                "ix_students_full_name_kh_trgm",
                "ix_students_full_name_en_trgm",
                "ix_students_student_code_trgm",
            ):
                session.execute(
                    text("SELECT gin_clean_pending_list(:idx_name)"),
                    {"idx_name": trgm_index},
                )
            session.execute(text("ANALYZE students"))
            analyze_elapsed_ms = round((time.perf_counter() - analyze_start) * 1000.0, 2)

            target_faculty_id, target_major_id = major_pairs[0]

            # 2. Capture EXPLAIN (ANALYZE, FORMAT JSON) plans matching real list_students queries
            explain_plans = [
                _run_explain_json(
                    session,
                    name="khmer_trgm_search",
                    sql="""
                        SELECT id, student_code, full_name_kh
                        FROM students
                        WHERE campus_id = :campus_id
                          AND full_name_kh ILIKE :pattern
                        ORDER BY created_at DESC, student_code ASC
                        LIMIT 25
                    """,
                    params={"campus_id": campus.id, "pattern": f"%{_KHMER_MARKER}%"},
                ),
                _run_explain_json(
                    session,
                    name="english_trgm_search",
                    sql="""
                        SELECT id, student_code, full_name_en
                        FROM students
                        WHERE campus_id = :campus_id
                          AND full_name_en ILIKE :pattern
                        ORDER BY created_at DESC, student_code ASC
                        LIMIT 25
                    """,
                    params={
                        "campus_id": campus.id,
                        "pattern": f"%{_ENGLISH_MARKER.lower()}%",
                    },
                ),
                _run_explain_json(
                    session,
                    name="student_code_trgm_search",
                    sql="""
                        SELECT id, student_code
                        FROM students
                        WHERE campus_id = :campus_id
                          AND student_code ILIKE :pattern
                        ORDER BY created_at DESC, student_code ASC
                        LIMIT 25
                    """,
                    params={"campus_id": campus.id, "pattern": f"%{_CODE_MARKER}%"},
                ),
                _run_explain_json(
                    session,
                    name="multi_facet_type_degree_gen_shift",
                    sql="""
                        SELECT id, student_code
                        FROM students
                        WHERE campus_id = :campus_id
                          AND student_type = 'MONK_NOVICE'
                          AND degree_level = 'MASTER'
                          AND generation = 19
                          AND study_shift = 'AFTERNOON'
                        LIMIT 25
                    """,
                    params={"campus_id": campus.id},
                ),
                _run_explain_json(
                    session,
                    name="multi_facet_faculty_major_status",
                    sql="""
                        SELECT id, student_code
                        FROM students
                        WHERE campus_id = :campus_id
                          AND faculty_id = :faculty_id
                          AND major_id = :major_id
                          AND enrollment_status = 'ON_LEAVE'
                        LIMIT 25
                    """,
                    params={
                        "campus_id": campus.id,
                        "faculty_id": target_faculty_id,
                        "major_id": target_major_id,
                    },
                ),
            ]

            # 3. Benchmark real ORM service reads (student_service.list_students)
            read_cases: list[tuple[str, dict[str, Any]]] = [
                ("khmer_trgm_search", {"q": _KHMER_MARKER, "page": 1, "page_size": 25}),
                (
                    "english_trgm_search",
                    {"q": _ENGLISH_MARKER.lower(), "page": 1, "page_size": 25},
                ),
                (
                    "student_code_trgm_search",
                    {"q": _CODE_MARKER, "page": 1, "page_size": 25},
                ),
                (
                    "multi_facet_type_degree_gen_shift",
                    {
                        "student_type": "MONK_NOVICE",
                        "degree_level": "MASTER",
                        "generation": 19,
                        "study_shift": "AFTERNOON",
                        "page": 1,
                        "page_size": 25,
                    },
                ),
                (
                    "multi_facet_faculty_major_status",
                    {
                        "faculty_id": target_faculty_id,
                        "major_id": target_major_id,
                        "enrollment_status": "ON_LEAVE",
                        "page": 1,
                        "page_size": 25,
                    },
                ),
            ]

            all_samples: list[float] = []
            scenarios: list[QueryLatencyResult] = []

            for scenario_name, kwargs in read_cases:
                samples: list[float] = []
                last_total = 0
                for _ in range(iterations):
                    started = time.perf_counter()
                    res = list_students(session, campus_id=campus.id, **kwargs)
                    elapsed_ms = (time.perf_counter() - started) * 1000.0
                    samples.append(elapsed_ms)
                    all_samples.append(elapsed_ms)
                    last_total = int(res["total"])
                scenarios.append(
                    QueryLatencyResult(
                        name=scenario_name,
                        iterations=iterations,
                        result_total=last_total,
                        p50_ms=percentile(samples, 50),
                        p95_ms=percentile(samples, 95),
                        max_ms=round(max(samples), 2),
                    )
                )

            # 4. Measure WeasyPrint bilingual Khmer PDF transcript render latency
            pdf_start = time.perf_counter()
            pdf_bytes, _student_code = render_unofficial_transcript_pdf(
                session,
                campus_id=campus.id,
                student_id=seeded_monk.id,
            )
            pdf_render_ms = round((time.perf_counter() - pdf_start) * 1000.0, 2)
            if not pdf_bytes.startswith(b"%PDF-"):
                raise RuntimeError("Generated transcript did not start with %PDF- header.")

            session.close()
            return BenchmarkReport(
                inserted_count=student_count,
                insert_elapsed_ms=insert_elapsed_ms,
                analyze_elapsed_ms=analyze_elapsed_ms,
                overall_p50_ms=percentile(all_samples, 50),
                overall_p95_ms=percentile(all_samples, 95),
                overall_max_ms=round(max(all_samples), 2),
                scenarios=scenarios,
                explain_plans=explain_plans,
                pdf_render_ms=pdf_render_ms,
                pdf_size_bytes=len(pdf_bytes),
            )
        finally:
            trans.rollback()


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Run SBU 5,000-student PostgreSQL 18 performance & EXPLAIN ANALYZE benchmark."
    )
    parser.add_argument("--count", type=int, default=5_000, help="Synthetic student count")
    parser.add_argument("--iterations", type=int, default=5, help="Iterations per read query")
    parser.add_argument("--json", action="store_true", help="Output report as JSON")
    args = parser.parse_args()

    app = create_app()
    engine = get_db_engine(app)
    try:
        report = run_benchmark(
            engine,
            student_count=args.count,
            iterations=args.iterations,
            flask_app=app,
        )
    finally:
        engine.dispose()

    if args.json:
        print(json.dumps(asdict(report), ensure_ascii=False, indent=2))
    else:
        print(
            f"SBU 5,000-Student Benchmark (inserted={report.inserted_count} in "
            f"{report.insert_elapsed_ms:.1f}ms, ANALYZE={report.analyze_elapsed_ms:.1f}ms)"
        )
        print(
            f"Overall Read Latency: p50={report.overall_p50_ms:.2f}ms | "
            f"p95={report.overall_p95_ms:.2f}ms (budget < {READ_P95_BUDGET_MS:.0f}ms) | "
            f"max={report.overall_max_ms:.2f}ms"
        )
        print("\nRead Scenarios (student_service.list_students):")
        for sc in report.scenarios:
            print(
                f"  - {sc.name:36s} total={sc.result_total:4d} "
                f"p50={sc.p50_ms:6.2f}ms p95={sc.p95_ms:6.2f}ms max={sc.max_ms:6.2f}ms"
            )
        print("\nPostgreSQL 18 EXPLAIN ANALYZE Plans:")
        for plan in report.explain_plans:
            print(
                f"  - {plan.name:36s} exec={plan.execution_time_ms:6.3f}ms "
                f"indexes={plan.indexes_used}"
            )
        print(
            f"\nWeasyPrint Khmer PDF Transcript: {report.pdf_render_ms:.2f}ms "
            f"({report.pdf_size_bytes} bytes, budget < {PDF_RENDER_BUDGET_MS:.0f}ms)"
        )

    ok = (
        report.overall_p95_ms < READ_P95_BUDGET_MS
        and report.pdf_render_ms < PDF_RENDER_BUDGET_MS
    )
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
