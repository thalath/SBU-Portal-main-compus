"""UTF-8 BOM & formula-escaped CSV export service (Students, Rosters, Grade Sheets)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import re
import unicodedata
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models.academic import Course, Faculty, Major, Section, Semester
from app.models.grading import Enrollment, Grade
from app.models.student import Student
from app.models.user import User
from app.services.csv_utils import encode_utf8_bom_csv
from app.services.grading_service import ACTIVE_ROSTER_STATUSES

PHNOM_PENH_TZ = timezone(timedelta(hours=7))
SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


class ExportError(Exception):
    """Domain error raised for CSV export operations."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def _safe_filename_part(value: str) -> str:
    cleaned = SAFE_FILENAME_RE.sub("-", value.strip()).strip("-")
    return cleaned or "export"


def _load_section_for_export(
    db: Session,
    *,
    campus_id: UUID,
    actor: User,
    section_id: UUID,
) -> tuple[Section, Course, Semester]:
    row = db.execute(
        select(Section, Course, Semester)
        .join(Course, Course.id == Section.course_id)
        .join(Semester, Semester.id == Section.semester_id)
        .where(
            Section.id == section_id,
            Section.campus_id == campus_id,
        )
    ).first()
    if row is None:
        raise ExportError("section_not_found", "Section not found.", 404)

    section, course, semester = row[0], row[1], row[2]
    if actor.role == "ADMIN":
        return section, course, semester
    if actor.role == "INSTRUCTOR" and section.instructor_id == actor.id:
        return section, course, semester
    raise ExportError("forbidden", "You are not assigned to this section.", 403)


def export_students_csv(
    db: Session,
    *,
    campus_id: UUID,
    q: str | None = None,
    faculty_id: UUID | None = None,
    major_id: UUID | None = None,
    degree_level: str | None = None,
    generation: int | None = None,
    student_type: str | None = None,
    foundation_year_status: str | None = None,
    study_shift: str | None = None,
    enrollment_status: str | None = None,
) -> tuple[str, bytes]:
    """Export campus students matching directory filters to a UTF-8 BOM CSV."""
    stmt = (
        select(Student, Faculty, Major)
        .join(Faculty, Faculty.id == Student.faculty_id)
        .join(Major, Major.id == Student.major_id)
        .where(Student.campus_id == campus_id)
    )

    if q and q.strip():
        normalized_q = unicodedata.normalize("NFC", q.strip())
        pattern = f"%{normalized_q}%"
        stmt = stmt.where(
            or_(
                Student.student_code.ilike(pattern),
                Student.full_name_kh.ilike(pattern),
                Student.full_name_en.ilike(pattern),
            )
        )
    if faculty_id is not None:
        stmt = stmt.where(Student.faculty_id == faculty_id)
    if major_id is not None:
        stmt = stmt.where(Student.major_id == major_id)
    if degree_level is not None:
        stmt = stmt.where(Student.degree_level == degree_level)
    if generation is not None:
        stmt = stmt.where(Student.generation == generation)
    if student_type is not None:
        stmt = stmt.where(Student.student_type == student_type)
    if foundation_year_status is not None:
        stmt = stmt.where(Student.foundation_year_status == foundation_year_status)
    if study_shift is not None:
        stmt = stmt.where(Student.study_shift == study_shift)
    if enrollment_status is not None:
        stmt = stmt.where(Student.enrollment_status == enrollment_status)

    rows = db.execute(
        stmt.order_by(Student.student_code.asc())
    ).all()

    headers = [
        "student_code",
        "full_name_kh",
        "full_name_en",
        "gender",
        "date_of_birth",
        "phone",
        "student_type",
        "monastic_title_kh",
        "monastic_title_en",
        "pagoda_name_kh",
        "pagoda_name_en",
        "pagoda_province",
        "address_kh",
        "address_en",
        "emergency_contact_name",
        "emergency_contact_phone",
        "faculty_code",
        "faculty_name_kh",
        "faculty_name_en",
        "major_code",
        "major_name_kh",
        "major_name_en",
        "degree_level",
        "generation",
        "study_shift",
        "foundation_year_status",
        "enrollment_status",
        "admission_date",
    ]

    csv_rows = [
        [
            stu.student_code,
            stu.full_name_kh,
            stu.full_name_en,
            stu.gender,
            stu.date_of_birth.isoformat() if stu.date_of_birth else "",
            stu.phone or "",
            stu.student_type,
            stu.monastic_title_kh or "",
            stu.monastic_title_en or "",
            stu.pagoda_name_kh or "",
            stu.pagoda_name_en or "",
            stu.pagoda_province or "",
            stu.address_kh or "",
            stu.address_en or "",
            stu.emergency_contact_name or "",
            stu.emergency_contact_phone or "",
            fac.code,
            fac.name_kh,
            fac.name_en,
            maj.code,
            maj.name_kh,
            maj.name_en,
            stu.degree_level,
            stu.generation,
            stu.study_shift,
            stu.foundation_year_status,
            stu.enrollment_status,
            stu.admission_date.isoformat() if stu.admission_date else "",
        ]
        for stu, fac, maj in rows
    ]

    today_str = datetime.now(PHNOM_PENH_TZ).strftime("%Y-%m-%d")
    filename = f"sbu-students-{today_str}.csv"
    return filename, encode_utf8_bom_csv(headers, csv_rows)


def export_section_roster_csv(
    db: Session,
    *,
    campus_id: UUID,
    actor: User,
    section_id: UUID,
    include_dropped: bool = False,
) -> tuple[str, bytes]:
    """Export section roster (ADMIN or assigned INSTRUCTOR) to a UTF-8 BOM CSV."""
    section, course, semester = _load_section_for_export(
        db, campus_id=campus_id, actor=actor, section_id=section_id
    )

    stmt = (
        select(Enrollment, Student, Faculty, Major)
        .join(Student, Student.id == Enrollment.student_id)
        .join(Faculty, Faculty.id == Student.faculty_id)
        .join(Major, Major.id == Student.major_id)
        .where(
            Enrollment.campus_id == campus_id,
            Enrollment.section_id == section.id,
        )
    )
    if not include_dropped:
        stmt = stmt.where(Enrollment.status.in_(ACTIVE_ROSTER_STATUSES))

    rows = db.execute(stmt.order_by(Student.student_code.asc())).all()

    headers = [
        "academic_year",
        "term_number",
        "course_code",
        "section_code",
        "shift",
        "student_code",
        "full_name_kh",
        "full_name_en",
        "gender",
        "student_type",
        "monastic_title_kh",
        "pagoda_name_kh",
        "faculty_code",
        "major_code",
        "study_shift",
        "phone",
        "enrollment_status",
    ]

    csv_rows = [
        [
            semester.academic_year,
            semester.term_number,
            course.course_code,
            section.section_code,
            section.shift,
            stu.student_code,
            stu.full_name_kh,
            stu.full_name_en,
            stu.gender,
            stu.student_type,
            stu.monastic_title_kh or "",
            stu.pagoda_name_kh or "",
            fac.code,
            maj.code,
            stu.study_shift,
            stu.phone or "",
            enr.status,
        ]
        for enr, stu, fac, maj in rows
    ]

    filename = (
        f"sbu-roster-{_safe_filename_part(semester.academic_year)}-T{semester.term_number}"
        f"-{_safe_filename_part(course.course_code)}-{_safe_filename_part(section.section_code)}.csv"
    )
    return filename, encode_utf8_bom_csv(headers, csv_rows)


def export_section_grades_csv(
    db: Session,
    *,
    campus_id: UUID,
    actor: User,
    section_id: UUID,
) -> tuple[str, bytes]:
    """Export section grade sheet (ADMIN or assigned INSTRUCTOR) to a UTF-8 BOM CSV."""
    section, course, semester = _load_section_for_export(
        db, campus_id=campus_id, actor=actor, section_id=section_id
    )

    rows = db.execute(
        select(Enrollment, Student, Grade)
        .join(Student, Student.id == Enrollment.student_id)
        .outerjoin(Grade, Grade.enrollment_id == Enrollment.id)
        .where(
            Enrollment.campus_id == campus_id,
            Enrollment.section_id == section.id,
            Enrollment.status.in_(ACTIVE_ROSTER_STATUSES),
        )
        .order_by(Student.student_code.asc())
    ).all()

    headers = [
        "academic_year",
        "term_number",
        "course_code",
        "course_title_kh",
        "course_title_en",
        "credits",
        "section_code",
        "section_grade_status",
        "student_code",
        "full_name_kh",
        "full_name_en",
        "enrollment_status",
        "letter_grade",
        "grade_points",
        "is_published",
    ]

    csv_rows = [
        [
            semester.academic_year,
            semester.term_number,
            course.course_code,
            course.title_kh,
            course.title_en,
            f"{course.credits:.1f}",
            section.section_code,
            section.grade_status,
            stu.student_code,
            stu.full_name_kh,
            stu.full_name_en,
            enr.status,
            grade.letter_grade if grade is not None else "",
            f"{grade.grade_points:.1f}"
            if grade is not None and grade.grade_points is not None
            else "",
            "true" if grade is not None and grade.is_published else "false",
        ]
        for enr, stu, grade in rows
    ]

    filename = (
        f"sbu-grades-{_safe_filename_part(semester.academic_year)}-T{semester.term_number}"
        f"-{_safe_filename_part(course.course_code)}-{_safe_filename_part(section.section_code)}.csv"
    )
    return filename, encode_utf8_bom_csv(headers, csv_rows)
