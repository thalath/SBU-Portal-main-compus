"""Unit and PostgreSQL integration tests for the Decimal 4.0 GPA & Retake Engine."""

from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
import uuid

from flask import Flask
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.student import Student
from app.services.gpa_service import (
    GRADE_POINTS,
    NON_GPA_GRADES,
    PublishedGradeRecord,
    calculate_academic_summary,
    compute_student_academic_summary,
    grade_points_for_letter,
    round_gpa,
)


def _make_record(
    *,
    semester_id: uuid.UUID,
    academic_year: str,
    term_number: int,
    semester_start: date,
    course_id: uuid.UUID,
    course_code: str,
    credits: str,
    letter_grade: str,
    locked_at: datetime,
) -> PublishedGradeRecord:
    return PublishedGradeRecord(
        enrollment_id=uuid.uuid4(),
        grade_id=uuid.uuid4(),
        semester_id=semester_id,
        academic_year=academic_year,
        term_number=term_number,
        semester_start_date=semester_start,
        course_id=course_id,
        course_code=course_code,
        course_title_kh=f"មុខវិជ្ជា {course_code}",
        course_title_en=f"Course {course_code}",
        section_code="SEC-01",
        credits=Decimal(credits),
        letter_grade=letter_grade,
        locked_at=locked_at,
    )


def test_grade_points_scale_and_half_up_rounding() -> None:
    expected = {
        "A": Decimal("4.0"),
        "A-": Decimal("3.7"),
        "B+": Decimal("3.3"),
        "B": Decimal("3.0"),
        "B-": Decimal("2.7"),
        "C+": Decimal("2.3"),
        "C": Decimal("2.0"),
        "C-": Decimal("1.7"),
        "D+": Decimal("1.3"),
        "D": Decimal("1.0"),
        "F": Decimal("0.0"),
    }
    assert GRADE_POINTS == expected
    assert NON_GPA_GRADES == frozenset({"W", "I"})
    assert grade_points_for_letter("B+") == Decimal("3.3")
    assert grade_points_for_letter("W") is None
    assert grade_points_for_letter("I") is None

    # Half-up rounding (not banker's rounding!)
    assert round_gpa(Decimal("3.345")) == Decimal("3.35")
    assert round_gpa(Decimal("2.665")) == Decimal("2.67")
    assert round_gpa(Decimal("3.344")) == Decimal("3.34")


def test_fractional_credits_and_w_i_exclusion() -> None:
    sem1 = uuid.uuid4()
    ts = datetime(2026, 2, 1, 9, 0, tzinfo=timezone.utc)

    # All W/I semester -> None GPA, 0 attempted/earned credits
    only_non_gpa = calculate_academic_summary(
        [
            _make_record(
                semester_id=sem1,
                academic_year="2025-2026",
                term_number=1,
                semester_start=date(2025, 10, 1),
                course_id=uuid.uuid4(),
                course_code="KHL-101",
                credits="3.0",
                letter_grade="W",
                locked_at=ts,
            ),
            _make_record(
                semester_id=sem1,
                academic_year="2025-2026",
                term_number=1,
                semester_start=date(2025, 10, 1),
                course_id=uuid.uuid4(),
                course_code="IT-101",
                credits="1.5",
                letter_grade="I",
                locked_at=ts,
            ),
        ]
    )
    assert only_non_gpa.cumulative_gpa is None
    assert only_non_gpa.total_attempted_credits == Decimal("0.0")
    assert only_non_gpa.total_earned_credits == Decimal("0.0")
    assert only_non_gpa.semesters[0].term_gpa is None

    # Fractional 1.5-credit courses: (1.5*3.7 + 3.0*3.3 + 1.5*2.7) / 6.0 = 19.50 / 6.0 = 3.25
    mixed = calculate_academic_summary(
        [
            _make_record(
                semester_id=sem1,
                academic_year="2025-2026",
                term_number=1,
                semester_start=date(2025, 10, 1),
                course_id=uuid.uuid4(),
                course_code="C1",
                credits="1.5",
                letter_grade="A-",
                locked_at=ts,
            ),
            _make_record(
                semester_id=sem1,
                academic_year="2025-2026",
                term_number=1,
                semester_start=date(2025, 10, 1),
                course_id=uuid.uuid4(),
                course_code="C2",
                credits="3.0",
                letter_grade="B+",
                locked_at=ts,
            ),
            _make_record(
                semester_id=sem1,
                academic_year="2025-2026",
                term_number=1,
                semester_start=date(2025, 10, 1),
                course_id=uuid.uuid4(),
                course_code="C3",
                credits="1.5",
                letter_grade="B-",
                locked_at=ts,
            ),
            _make_record(
                semester_id=sem1,
                academic_year="2025-2026",
                term_number=1,
                semester_start=date(2025, 10, 1),
                course_id=uuid.uuid4(),
                course_code="C4",
                credits="3.0",
                letter_grade="W",
                locked_at=ts,
            ),
        ]
    )
    assert mixed.semesters[0].term_gpa == Decimal("3.25")
    assert mixed.cumulative_gpa == Decimal("3.25")
    assert mixed.total_attempted_credits == Decimal("6.0")
    assert mixed.total_earned_credits == Decimal("6.0")


def test_multi_retake_latest_attempt_and_retake_with_w_or_i() -> None:
    sem1, sem2, sem3 = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    phil_id, pali_id, it_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()

    records = [
        # PHIL: 3 attempts (F -> D -> A-); only A- counts in cumulative GPA
        _make_record(
            semester_id=sem1,
            academic_year="2024-2025",
            term_number=1,
            semester_start=date(2024, 10, 1),
            course_id=phil_id,
            course_code="PHIL-101",
            credits="3.0",
            letter_grade="F",
            locked_at=datetime(2025, 2, 1, 9, 0, tzinfo=timezone.utc),
        ),
        _make_record(
            semester_id=sem2,
            academic_year="2024-2025",
            term_number=2,
            semester_start=date(2025, 3, 1),
            course_id=phil_id,
            course_code="PHIL-101",
            credits="3.0",
            letter_grade="D",
            locked_at=datetime(2025, 7, 1, 9, 0, tzinfo=timezone.utc),
        ),
        _make_record(
            semester_id=sem3,
            academic_year="2025-2026",
            term_number=1,
            semester_start=date(2025, 10, 1),
            course_id=phil_id,
            course_code="PHIL-101",
            credits="3.0",
            letter_grade="A-",
            locked_at=datetime(2026, 2, 1, 9, 0, tzinfo=timezone.utc),
        ),
        # PALI: C+ in Term 1, then retake results in W in Term 2 -> prior C+ remains effective!
        _make_record(
            semester_id=sem1,
            academic_year="2024-2025",
            term_number=1,
            semester_start=date(2024, 10, 1),
            course_id=pali_id,
            course_code="PALI-101",
            credits="3.0",
            letter_grade="C+",
            locked_at=datetime(2025, 2, 1, 9, 0, tzinfo=timezone.utc),
        ),
        _make_record(
            semester_id=sem2,
            academic_year="2024-2025",
            term_number=2,
            semester_start=date(2025, 3, 1),
            course_id=pali_id,
            course_code="PALI-101",
            credits="3.0",
            letter_grade="W",
            locked_at=datetime(2025, 7, 1, 9, 0, tzinfo=timezone.utc),
        ),
        # IT: B in Term 2, retaken in Term 3 and got F -> latest GPA-bearing (F) counts, 0 earned!
        _make_record(
            semester_id=sem2,
            academic_year="2024-2025",
            term_number=2,
            semester_start=date(2025, 3, 1),
            course_id=it_id,
            course_code="IT-101",
            credits="3.0",
            letter_grade="B",
            locked_at=datetime(2025, 7, 1, 9, 0, tzinfo=timezone.utc),
        ),
        _make_record(
            semester_id=sem3,
            academic_year="2025-2026",
            term_number=1,
            semester_start=date(2025, 10, 1),
            course_id=it_id,
            course_code="IT-101",
            credits="3.0",
            letter_grade="F",
            locked_at=datetime(2026, 2, 1, 9, 0, tzinfo=timezone.utc),
        ),
    ]

    summary = calculate_academic_summary(records)

    # Term GPAs reflect each semester's own GPA-bearing courses:
    # Term 1: PHIL F (0.0) + PALI C+ (2.3) -> 1.15
    # Term 2: PHIL D (1.0) + IT B (3.0) (PALI W excluded) -> 2.00
    # Term 3: PHIL A- (3.7) + IT F (0.0) -> 1.85
    assert summary.semesters[0].term_gpa == Decimal("1.15")
    assert summary.semesters[1].term_gpa == Decimal("2.00")
    assert summary.semesters[2].term_gpa == Decimal("1.85")

    # Effective cumulative courses: PHIL A- (3.7), PALI C+ (2.3), IT F (0.0)
    # Cumulative GPA = (3.7 + 2.3 + 0.0) * 3 / 9 = 18.0 / 9 = 2.00
    assert summary.cumulative_gpa == Decimal("2.00")
    assert summary.total_attempted_credits == Decimal("9.0")
    # Only PHIL (A-) and PALI (C+) earn credits; IT's latest attempt is F
    assert summary.total_earned_credits == Decimal("6.0")

    # Verify replacement flags
    all_courses = [c for sem in summary.semesters for c in sem.courses]
    phil_attempts = [c for c in all_courses if c.course_code == "PHIL-101"]
    assert [c.is_replaced_by_retake for c in phil_attempts] == [True, True, False]
    assert [c.is_effective_for_gpa for c in phil_attempts] == [False, False, True]

    pali_attempts = [c for c in all_courses if c.course_code == "PALI-101"]
    assert [c.is_replaced_by_retake for c in pali_attempts] == [False, False]
    assert [c.is_effective_for_gpa for c in pali_attempts] == [True, False]

    it_attempts = [c for c in all_courses if c.course_code == "IT-101"]
    assert [c.is_replaced_by_retake for c in it_attempts] == [True, False]
    assert [c.is_effective_for_gpa for c in it_attempts] == [False, True]


def test_seeded_monk_student_academic_summary_excludes_draft_and_applies_retake(
    app: Flask,
) -> None:
    engine = get_db_engine(app)
    with Session(engine) as session:
        monk = session.scalar(select(Student).where(Student.student_code == "SBU-2025-0001"))
        assert monk is not None

        summary = compute_student_academic_summary(
            session,
            campus_id=monk.campus_id,
            student_id=monk.id,
        )

    assert len(summary.semesters) == 2
    # Term 1: PHIL-101 F (0.0, replaced), PALI-101 A- (3.7), KHL-101 W -> Term GPA 1.85
    t1 = summary.semesters[0]
    assert t1.academic_year == "2025-2026"
    assert t1.term_number == 1
    assert t1.term_gpa == Decimal("1.85")
    t1_phil = next(c for c in t1.courses if c.course_code == "PHIL-101")
    assert t1_phil.letter_grade == "F"
    assert t1_phil.is_replaced_by_retake is True
    assert t1_phil.is_effective_for_gpa is False

    # Term 2: PHIL-101 B+ (3.3); IT-101 DRAFT is NOT published so excluded!
    t2 = summary.semesters[1]
    assert t2.term_number == 2
    assert [c.course_code for c in t2.courses] == ["PHIL-101"]
    assert t2.term_gpa == Decimal("3.30")

    # Cumulative: PALI-101 A- (3.7) + PHIL-101 B+ (3.3) -> 3.50, 6.0 earned credits
    assert summary.cumulative_gpa == Decimal("3.50")
    assert summary.total_attempted_credits == Decimal("6.0")
    assert summary.total_earned_credits == Decimal("6.0")
