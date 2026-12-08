"""4.0 GPA & Retake Engine using exact Decimal arithmetic (ROUND_HALF_UP)."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.academic import Course, Section, Semester
from app.models.grading import Enrollment, Grade

GRADE_POINTS: dict[str, Decimal] = {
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

NON_GPA_GRADES: frozenset[str] = frozenset({"W", "I"})
VALID_LETTER_GRADES: frozenset[str] = frozenset(GRADE_POINTS.keys()) | NON_GPA_GRADES

ZERO_CREDITS = Decimal("0.0")
TWO_DECIMALS = Decimal("0.01")
ONE_DECIMAL = Decimal("0.1")
_EPOCH_FALLBACK = datetime(1970, 1, 1, tzinfo=timezone.utc)


def round_gpa(value: Decimal) -> Decimal:
    """Round a Decimal GPA or quality-point value half-up to 2 decimal places."""
    return value.quantize(TWO_DECIMALS, rounding=ROUND_HALF_UP)


def format_decimal(value: Decimal | None, places: Decimal = TWO_DECIMALS) -> str | None:
    """Format a Decimal cleanly to fixed precision string for JSON/transcript output."""
    if value is None:
        return None
    return str(value.quantize(places, rounding=ROUND_HALF_UP))


def grade_points_for_letter(letter_grade: str) -> Decimal | None:
    """Return exact Decimal grade points for A-F, or None for W/I."""
    if letter_grade in GRADE_POINTS:
        return GRADE_POINTS[letter_grade]
    if letter_grade in NON_GPA_GRADES:
        return None
    raise ValueError(f"Unsupported letter grade: {letter_grade!r}")


@dataclass(frozen=True)
class PublishedGradeRecord:
    """Input row representing one published enrollment grade for a student."""

    enrollment_id: UUID
    grade_id: UUID
    semester_id: UUID
    academic_year: str
    term_number: int
    semester_start_date: date
    course_id: UUID
    course_code: str
    course_title_kh: str
    course_title_en: str
    section_code: str
    credits: Decimal
    letter_grade: str
    locked_at: datetime | None


@dataclass(frozen=True)
class CourseGradeResult:
    """Resolved course attempt with GPA quality points and retake flags."""

    enrollment_id: UUID
    grade_id: UUID
    course_id: UUID
    course_code: str
    course_title_kh: str
    course_title_en: str
    section_code: str
    credits: Decimal
    letter_grade: str
    grade_points: Decimal | None
    quality_points: Decimal | None
    is_effective_for_gpa: bool
    is_replaced_by_retake: bool
    locked_at: datetime | None

    def to_dict(self) -> dict[str, Any]:
        return {
            "enrollment_id": str(self.enrollment_id),
            "grade_id": str(self.grade_id),
            "course_id": str(self.course_id),
            "course_code": self.course_code,
            "course_title_kh": self.course_title_kh,
            "course_title_en": self.course_title_en,
            "section_code": self.section_code,
            "credits": format_decimal(self.credits, ONE_DECIMAL),
            "letter_grade": self.letter_grade,
            "grade_points": format_decimal(self.grade_points, ONE_DECIMAL),
            "quality_points": format_decimal(self.quality_points, TWO_DECIMALS),
            "is_effective_for_gpa": self.is_effective_for_gpa,
            "is_replaced_by_retake": self.is_replaced_by_retake,
            "locked_at": self.locked_at.isoformat() if self.locked_at else None,
        }


@dataclass(frozen=True)
class SemesterSummary:
    """Chronological semester breakdown with Term GPA and credits."""

    semester_id: UUID
    academic_year: str
    term_number: int
    start_date: date
    courses: list[CourseGradeResult]
    term_attempted_credits: Decimal
    term_earned_credits: Decimal
    term_gpa: Decimal | None

    def to_dict(self) -> dict[str, Any]:
        return {
            "semester_id": str(self.semester_id),
            "academic_year": self.academic_year,
            "term_number": self.term_number,
            "term_attempted_credits": format_decimal(self.term_attempted_credits, ONE_DECIMAL),
            "term_earned_credits": format_decimal(self.term_earned_credits, ONE_DECIMAL),
            "term_gpa": format_decimal(self.term_gpa, TWO_DECIMALS),
            "courses": [c.to_dict() for c in self.courses],
        }


@dataclass(frozen=True)
class AcademicSummary:
    """Full published academic summary including Term GPAs and Cumulative GPA."""

    semesters: list[SemesterSummary]
    total_attempted_credits: Decimal
    total_earned_credits: Decimal
    cumulative_gpa: Decimal | None

    def to_dict(self) -> dict[str, Any]:
        return {
            "cumulative_gpa": format_decimal(self.cumulative_gpa, TWO_DECIMALS),
            "total_attempted_credits": format_decimal(self.total_attempted_credits, ONE_DECIMAL),
            "total_earned_credits": format_decimal(self.total_earned_credits, ONE_DECIMAL),
            "semesters": [s.to_dict() for s in self.semesters],
        }


def _chronological_key(rec: PublishedGradeRecord) -> tuple[date, int, datetime, str, str]:
    return (
        rec.semester_start_date,
        rec.term_number,
        rec.locked_at or _EPOCH_FALLBACK,
        rec.course_code,
        str(rec.enrollment_id),
    )


def calculate_academic_summary(records: Sequence[PublishedGradeRecord]) -> AcademicSummary:
    """Compute Term GPAs, Cumulative GPA, and retake replacement flags using exact Decimals."""
    ordered = sorted(records, key=_chronological_key)

    # Identify chronologically latest GPA-bearing attempt per course_id.
    latest_gpa_enrollment_by_course: dict[UUID, UUID] = {}
    for rec in ordered:
        if rec.letter_grade in GRADE_POINTS:
            latest_gpa_enrollment_by_course[rec.course_id] = rec.enrollment_id

    semester_order: list[UUID] = []
    semester_meta: dict[UUID, tuple[str, int, date]] = {}
    semester_courses: dict[UUID, list[CourseGradeResult]] = defaultdict(list)

    cum_credits = ZERO_CREDITS
    cum_quality_points = Decimal("0.00")
    cum_earned_credits = ZERO_CREDITS

    for rec in ordered:
        if rec.semester_id not in semester_meta:
            semester_order.append(rec.semester_id)
            semester_meta[rec.semester_id] = (
                rec.academic_year,
                rec.term_number,
                rec.semester_start_date,
            )

        credits = Decimal(rec.credits)
        points = grade_points_for_letter(rec.letter_grade)
        is_gpa_bearing = points is not None
        quality_points = round_gpa(credits * points) if points is not None else None

        if is_gpa_bearing:
            is_effective = latest_gpa_enrollment_by_course.get(rec.course_id) == rec.enrollment_id
            is_replaced = not is_effective
        else:
            is_effective = False
            is_replaced = False

        result = CourseGradeResult(
            enrollment_id=rec.enrollment_id,
            grade_id=rec.grade_id,
            course_id=rec.course_id,
            course_code=rec.course_code,
            course_title_kh=rec.course_title_kh,
            course_title_en=rec.course_title_en,
            section_code=rec.section_code,
            credits=credits,
            letter_grade=rec.letter_grade,
            grade_points=points,
            quality_points=quality_points,
            is_effective_for_gpa=is_effective,
            is_replaced_by_retake=is_replaced,
            locked_at=rec.locked_at,
        )
        semester_courses[rec.semester_id].append(result)

        if is_effective and points is not None:
            cum_credits += credits
            cum_quality_points += credits * points
            if rec.letter_grade != "F":
                cum_earned_credits += credits

    semesters: list[SemesterSummary] = []
    for sem_id in semester_order:
        academic_year, term_number, start_dt = semester_meta[sem_id]
        courses = semester_courses[sem_id]

        term_credits = ZERO_CREDITS
        term_qp = Decimal("0.00")
        term_earned = ZERO_CREDITS

        for course in courses:
            if course.grade_points is not None:
                term_credits += course.credits
                term_qp += course.credits * course.grade_points
                if course.letter_grade != "F":
                    term_earned += course.credits

        term_gpa = round_gpa(term_qp / term_credits) if term_credits > ZERO_CREDITS else None
        semesters.append(
            SemesterSummary(
                semester_id=sem_id,
                academic_year=academic_year,
                term_number=term_number,
                start_date=start_dt,
                courses=courses,
                term_attempted_credits=term_credits.quantize(ONE_DECIMAL),
                term_earned_credits=term_earned.quantize(ONE_DECIMAL),
                term_gpa=term_gpa,
            )
        )

    cumulative_gpa = round_gpa(cum_quality_points / cum_credits) if cum_credits > ZERO_CREDITS else None
    return AcademicSummary(
        semesters=semesters,
        total_attempted_credits=cum_credits.quantize(ONE_DECIMAL),
        total_earned_credits=cum_earned_credits.quantize(ONE_DECIMAL),
        cumulative_gpa=cumulative_gpa,
    )


def compute_student_academic_summary(
    session: Session,
    *,
    campus_id: UUID,
    student_id: UUID,
) -> AcademicSummary:
    """Load strictly published grades for a campus-scoped student and calculate their GPA summary."""
    rows = session.execute(
        select(
            Enrollment.id,
            Grade.id,
            Semester.id,
            Semester.academic_year,
            Semester.term_number,
            Semester.start_date,
            Course.id,
            Course.course_code,
            Course.title_kh,
            Course.title_en,
            Section.section_code,
            Course.credits,
            Grade.letter_grade,
            Grade.locked_at,
        )
        .join(Grade, Grade.enrollment_id == Enrollment.id)
        .join(Section, Section.id == Enrollment.section_id)
        .join(Course, Course.id == Section.course_id)
        .join(Semester, Semester.id == Section.semester_id)
        .where(
            Enrollment.campus_id == campus_id,
            Enrollment.student_id == student_id,
            Grade.campus_id == campus_id,
            Grade.is_published.is_(True),
        )
    ).all()

    records = [
        PublishedGradeRecord(
            enrollment_id=row[0],
            grade_id=row[1],
            semester_id=row[2],
            academic_year=row[3],
            term_number=row[4],
            semester_start_date=row[5],
            course_id=row[6],
            course_code=row[7],
            course_title_kh=row[8],
            course_title_en=row[9],
            section_code=row[10],
            credits=Decimal(row[11]),
            letter_grade=row[12],
            locked_at=row[13],
        )
        for row in rows
    ]
    return calculate_academic_summary(records)
