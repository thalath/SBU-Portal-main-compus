"""CSV Bulk Import dry-run validation engine (O(1) campus lookup preloads, bilingual errors)."""

from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
import re
from typing import Any
from uuid import UUID

from sqlalchemy import insert, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.academic import Course, Major, Section, Semester
from app.models.csv_import import CsvImportJob
from app.models.grading import Enrollment
from app.models.student import Student
from app.models.user import User
from app.schemas.imports import (
    IMPORT_JOB_TTL,
    VALID_COMMIT_MODES,
    VALID_IMPORT_TYPES,
    make_row_error,
    serialize_import_job_detail,
    serialize_import_job_summary,
)
from app.services import audit_service
from app.services.csv_utils import CsvParseError, decode_csv_bytes, encode_utf8_bom_csv

BULK_INSERT_CHUNK_SIZE = 1000

CODE_RE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{0,31}$")
ACADEMIC_YEAR_RE = re.compile(r"^(\d{4})-(\d{4})$")
ONE_DECIMAL = Decimal("0.1")
MIN_CREDITS = Decimal("0.0")
MAX_CREDITS = Decimal("12.0")

VALID_GENDERS = frozenset({"MALE", "FEMALE", "OTHER"})
VALID_STUDENT_TYPES = frozenset({"MONK_NOVICE", "LAY"})
VALID_DEGREE_LEVELS = frozenset({"ASSOCIATE", "BACHELOR", "MASTER", "PHD"})
VALID_STUDY_SHIFTS = frozenset({"MORNING", "AFTERNOON"})
VALID_FOUNDATION_STATUSES = frozenset({"IN_PROGRESS", "COMPLETED", "EXEMPT"})
VALID_ENROLLMENT_STATUSES = frozenset(
    {"ACTIVE", "ON_LEAVE", "GRADUATED", "SUSPENDED", "WITHDRAWN"}
)

STUDENTS_REQUIRED_HEADERS = frozenset(
    {
        "student_code",
        "full_name_kh",
        "full_name_en",
        "gender",
        "student_type",
        "major_code",
        "degree_level",
        "generation",
        "study_shift",
    }
)
COURSES_REQUIRED_HEADERS = frozenset(
    {"course_code", "major_code", "title_kh", "title_en", "credits"}
)
ENROLLMENTS_REQUIRED_HEADERS = frozenset(
    {"student_code", "academic_year", "term_number", "course_code", "section_code"}
)


class CsvImportError(Exception):
    """Domain error for CSV bulk import operations."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def _parse_iso_date(raw: str) -> date | None:
    if not raw:
        return None
    return date.fromisoformat(raw)


def _parse_bool_cell(raw: str, *, default: bool = True) -> bool | None:
    if not raw:
        return default
    lowered = raw.lower()
    if lowered in {"true", "1", "yes", "y"}:
        return True
    if lowered in {"false", "0", "no", "n"}:
        return False
    return None


def _parse_credits_cell(raw: str) -> Decimal | None:
    if not raw:
        return None
    try:
        dec = Decimal(raw)
    except InvalidOperation:
        return None
    if not dec.is_finite() or dec <= MIN_CREDITS or dec > MAX_CREDITS:
        return None
    quantized = dec.quantize(ONE_DECIMAL)
    if dec != quantized:
        return None
    return quantized


def _validate_students_rows(
    db: Session,
    *,
    campus_id: UUID,
    rows: list[tuple[int, dict[str, str]]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], int]:
    # O(1) campus preloads
    majors_by_code: dict[str, tuple[str, str]] = {
        code.upper(): (str(major_id), str(faculty_id))
        for major_id, faculty_id, code in db.execute(
            select(Major.id, Major.faculty_id, Major.code).where(
                Major.campus_id == campus_id
            )
        ).all()
    }
    existing_codes: set[str] = {
        code.upper()
        for code in db.scalars(
            select(Student.student_code).where(Student.campus_id == campus_id)
        ).all()
    }

    staged: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    error_row_count = 0
    seen_in_file: set[str] = set()

    for row_num, raw in rows:
        row_errors: list[dict[str, Any]] = []

        raw_code = raw.get("student_code", "").upper()
        if not raw_code or not CODE_RE.match(raw_code):
            row_errors.append(
                make_row_error(
                    row_num,
                    "student_code",
                    "student_code is required (1-32 chars: A-Z, 0-9, '-', '_').",
                    "អត្តលេខនិស្សិតមិនត្រឹមត្រូវ ឬទទេ (ប្រើ A-Z, 0-9, '-' ឬ '_')។",
                )
            )
        elif raw_code in existing_codes:
            row_errors.append(
                make_row_error(
                    row_num,
                    "student_code",
                    f"Student code '{raw_code}' already exists in database.",
                    f"អត្តលេខនិស្សិត '{raw_code}' មានរួចហើយនៅក្នុងមូលដ្ឋានទិន្នន័យ។",
                )
            )
        elif raw_code in seen_in_file:
            row_errors.append(
                make_row_error(
                    row_num,
                    "student_code",
                    f"Duplicate student_code '{raw_code}' in uploaded CSV.",
                    f"អត្តលេខនិស្សិត '{raw_code}' ស្ទួនគ្នានៅក្នុងឯកសារ CSV។",
                )
            )

        full_name_kh = raw.get("full_name_kh", "")
        if not full_name_kh or len(full_name_kh) > 255:
            row_errors.append(
                make_row_error(
                    row_num,
                    "full_name_kh",
                    "full_name_kh is required (max 255 chars).",
                    "សូមបញ្ចូលឈ្មោះពេញជាភាសាខ្មែរ (អតិបរមា ២៥៥ តួអក្សរ)។",
                )
            )

        full_name_en = raw.get("full_name_en", "")
        if not full_name_en or len(full_name_en) > 255:
            row_errors.append(
                make_row_error(
                    row_num,
                    "full_name_en",
                    "full_name_en is required (max 255 chars).",
                    "សូមបញ្ចូលឈ្មោះពេញជាភាសាអង់គ្លេស (អតិបរមា ២៥៥ តួអក្សរ)។",
                )
            )

        gender = raw.get("gender", "").upper()
        if gender not in VALID_GENDERS:
            row_errors.append(
                make_row_error(
                    row_num,
                    "gender",
                    "gender must be MALE, FEMALE, or OTHER.",
                    "ភេទត្រូវតែជា MALE, FEMALE ឬ OTHER។",
                )
            )

        dob_raw = raw.get("date_of_birth", "")
        dob_iso: str | None = None
        if dob_raw:
            try:
                parsed_dob = _parse_iso_date(dob_raw)
                dob_iso = parsed_dob.isoformat() if parsed_dob else None
            except ValueError:
                row_errors.append(
                    make_row_error(
                        row_num,
                        "date_of_birth",
                        "date_of_birth must be YYYY-MM-DD.",
                        "ថ្ងៃខែឆ្នាំកំណើតត្រូវមានទម្រង់ YYYY-MM-DD។",
                    )
                )

        student_type = raw.get("student_type", "").upper()
        monastic_title_kh = raw.get("monastic_title_kh", "") or None
        monastic_title_en = raw.get("monastic_title_en", "") or None
        pagoda_name_kh = raw.get("pagoda_name_kh", "") or None
        pagoda_name_en = raw.get("pagoda_name_en", "") or None
        pagoda_province = raw.get("pagoda_province", "") or None

        if student_type not in VALID_STUDENT_TYPES:
            row_errors.append(
                make_row_error(
                    row_num,
                    "student_type",
                    "student_type must be MONK_NOVICE or LAY.",
                    "ប្រភេទនិស្សិតត្រូវតែជា MONK_NOVICE ឬ LAY។",
                )
            )
        elif student_type == "MONK_NOVICE":
            if not (monastic_title_kh or monastic_title_en):
                row_errors.append(
                    make_row_error(
                        row_num,
                        "monastic_title_kh",
                        "MONK_NOVICE requires monastic_title_kh or monastic_title_en.",
                        "សមណនិស្សិតត្រូវតែមានគោរមងារ/ឋានៈសង្ឃជាភាសាខ្មែរ ឬអង់គ្លេស។",
                    )
                )
            if not (pagoda_name_kh or pagoda_name_en):
                row_errors.append(
                    make_row_error(
                        row_num,
                        "pagoda_name_kh",
                        "MONK_NOVICE requires pagoda_name_kh or pagoda_name_en.",
                        "សមណនិស្សិតត្រូវតែមានឈ្មោះវត្តអារាមជាភាសាខ្មែរ ឬអង់គ្លេស។",
                    )
                )

        major_code = raw.get("major_code", "").upper()
        major_lookup = majors_by_code.get(major_code)
        if not major_code or major_lookup is None:
            row_errors.append(
                make_row_error(
                    row_num,
                    "major_code",
                    f"Unknown major_code '{major_code}' in this campus.",
                    f"មិនមានកូដជំនាញ '{major_code}' នៅក្នុងសាខានេះទេ។",
                )
            )

        degree_level = raw.get("degree_level", "").upper()
        if degree_level not in VALID_DEGREE_LEVELS:
            row_errors.append(
                make_row_error(
                    row_num,
                    "degree_level",
                    "degree_level must be ASSOCIATE, BACHELOR, MASTER, or PHD.",
                    "កម្រិតសញ្ញាបត្រត្រូវតែជា ASSOCIATE, BACHELOR, MASTER ឬ PHD។",
                )
            )

        gen_raw = raw.get("generation", "")
        generation: int | None = None
        try:
            gen_val = int(gen_raw)
            if gen_val <= 0:
                raise ValueError
            generation = gen_val
        except ValueError:
            row_errors.append(
                make_row_error(
                    row_num,
                    "generation",
                    "generation must be a positive integer.",
                    "ជំនាន់ត្រូវតែជាចំនួនគត់វិជ្ជមាន។",
                )
            )

        study_shift = raw.get("study_shift", "").upper()
        if study_shift not in VALID_STUDY_SHIFTS:
            row_errors.append(
                make_row_error(
                    row_num,
                    "study_shift",
                    "study_shift must be MORNING or AFTERNOON.",
                    "វេនសិក្សាត្រូវតែជា MORNING ឬ AFTERNOON។",
                )
            )

        foundation_raw = raw.get("foundation_year_status", "").upper()
        foundation_status = foundation_raw or "IN_PROGRESS"
        if foundation_status not in VALID_FOUNDATION_STATUSES:
            row_errors.append(
                make_row_error(
                    row_num,
                    "foundation_year_status",
                    "foundation_year_status must be IN_PROGRESS, COMPLETED, or EXEMPT.",
                    "ស្ថានភាពឆ្នាំមូលដ្ឋានត្រូវតែជា IN_PROGRESS, COMPLETED ឬ EXEMPT។",
                )
            )

        enroll_raw = raw.get("enrollment_status", "").upper()
        enrollment_status = enroll_raw or "ACTIVE"
        if enrollment_status not in VALID_ENROLLMENT_STATUSES:
            row_errors.append(
                make_row_error(
                    row_num,
                    "enrollment_status",
                    "enrollment_status must be ACTIVE, ON_LEAVE, GRADUATED, SUSPENDED, or WITHDRAWN.",
                    "ស្ថានភាពសិក្សាត្រូវតែជា ACTIVE, ON_LEAVE, GRADUATED, SUSPENDED ឬ WITHDRAWN។",
                )
            )

        adm_raw = raw.get("admission_date", "")
        adm_iso: str | None = None
        if adm_raw:
            try:
                parsed_adm = _parse_iso_date(adm_raw)
                adm_iso = parsed_adm.isoformat() if parsed_adm else None
            except ValueError:
                row_errors.append(
                    make_row_error(
                        row_num,
                        "admission_date",
                        "admission_date must be YYYY-MM-DD.",
                        "ថ្ងៃចូលរៀនត្រូវមានទម្រង់ YYYY-MM-DD។",
                    )
                )

        if raw_code and CODE_RE.match(raw_code):
            seen_in_file.add(raw_code)

        if row_errors:
            error_row_count += 1
            errors.extend(row_errors)
            continue

        assert major_lookup is not None and generation is not None
        major_id, faculty_id = major_lookup
        staged.append(
            {
                "student_code": raw_code,
                "full_name_kh": full_name_kh,
                "full_name_en": full_name_en,
                "gender": gender,
                "date_of_birth": dob_iso,
                "phone": (raw.get("phone", "") or None),
                "student_type": student_type,
                "monastic_title_kh": monastic_title_kh,
                "monastic_title_en": monastic_title_en,
                "pagoda_name_kh": pagoda_name_kh,
                "pagoda_name_en": pagoda_name_en,
                "pagoda_province": pagoda_province,
                "address_kh": (raw.get("address_kh", "") or None),
                "address_en": (raw.get("address_en", "") or None),
                "emergency_contact_name": (raw.get("emergency_contact_name", "") or None),
                "emergency_contact_phone": (raw.get("emergency_contact_phone", "") or None),
                "faculty_id": faculty_id,
                "major_id": major_id,
                "degree_level": degree_level,
                "generation": generation,
                "study_shift": study_shift,
                "foundation_year_status": foundation_status,
                "enrollment_status": enrollment_status,
                "admission_date": adm_iso,
            }
        )

    return staged, errors, error_row_count


def _validate_courses_rows(
    db: Session,
    *,
    campus_id: UUID,
    rows: list[tuple[int, dict[str, str]]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], int]:
    majors_by_code: dict[str, str] = {
        code.upper(): str(major_id)
        for major_id, code in db.execute(
            select(Major.id, Major.code).where(Major.campus_id == campus_id)
        ).all()
    }
    existing_codes: set[str] = {
        code.upper()
        for code in db.scalars(
            select(Course.course_code).where(Course.campus_id == campus_id)
        ).all()
    }

    staged: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    error_row_count = 0
    seen_in_file: set[str] = set()

    for row_num, raw in rows:
        row_errors: list[dict[str, Any]] = []

        course_code = raw.get("course_code", "").upper()
        if not course_code or not CODE_RE.match(course_code):
            row_errors.append(
                make_row_error(
                    row_num,
                    "course_code",
                    "course_code is required (1-32 chars: A-Z, 0-9, '-', '_').",
                    "កូដមុខវិជ្ជាមិនត្រឹមត្រូវ ឬទទេ (ប្រើ A-Z, 0-9, '-' ឬ '_')។",
                )
            )
        elif course_code in existing_codes:
            row_errors.append(
                make_row_error(
                    row_num,
                    "course_code",
                    f"Course code '{course_code}' already exists in database.",
                    f"កូដមុខវិជ្ជា '{course_code}' មានរួចហើយនៅក្នុងមូលដ្ឋានទិន្នន័យ។",
                )
            )
        elif course_code in seen_in_file:
            row_errors.append(
                make_row_error(
                    row_num,
                    "course_code",
                    f"Duplicate course_code '{course_code}' in uploaded CSV.",
                    f"កូដមុខវិជ្ជា '{course_code}' ស្ទួនគ្នានៅក្នុងឯកសារ CSV។",
                )
            )

        major_code = raw.get("major_code", "").upper()
        major_id = majors_by_code.get(major_code)
        if not major_code or major_id is None:
            row_errors.append(
                make_row_error(
                    row_num,
                    "major_code",
                    f"Unknown major_code '{major_code}' in this campus.",
                    f"មិនមានកូដជំនាញ '{major_code}' នៅក្នុងសាខានេះទេ។",
                )
            )

        title_kh = raw.get("title_kh", "")
        if not title_kh or len(title_kh) > 255:
            row_errors.append(
                make_row_error(
                    row_num,
                    "title_kh",
                    "title_kh is required (max 255 chars).",
                    "សូមបញ្ចូលឈ្មោះមុខវិជ្ជាជាភាសាខ្មែរ។",
                )
            )

        title_en = raw.get("title_en", "")
        if not title_en or len(title_en) > 255:
            row_errors.append(
                make_row_error(
                    row_num,
                    "title_en",
                    "title_en is required (max 255 chars).",
                    "សូមបញ្ចូលឈ្មោះមុខវិជ្ជាជាភាសាអង់គ្លេស។",
                )
            )

        credits = _parse_credits_cell(raw.get("credits", ""))
        if credits is None:
            row_errors.append(
                make_row_error(
                    row_num,
                    "credits",
                    "credits must be a decimal > 0 and <= 12.0 (max 1 decimal place).",
                    "ក្រេឌីតត្រូវតែធំជាង 0 និងតូចជាងឬស្មើ 12.0 (យ៉ាងច្រើន ១ ខ្ទង់ក្រោយក្បៀស)។",
                )
            )

        is_active = _parse_bool_cell(raw.get("is_active", ""), default=True)
        if is_active is None:
            row_errors.append(
                make_row_error(
                    row_num,
                    "is_active",
                    "is_active must be true or false.",
                    "is_active ត្រូវតែជា true ឬ false។",
                )
            )

        if course_code and CODE_RE.match(course_code):
            seen_in_file.add(course_code)

        if row_errors:
            error_row_count += 1
            errors.extend(row_errors)
            continue

        assert major_id is not None and credits is not None and is_active is not None
        staged.append(
            {
                "major_id": major_id,
                "course_code": course_code,
                "title_kh": title_kh,
                "title_en": title_en,
                "credits": str(credits),
                "is_active": is_active,
            }
        )

    return staged, errors, error_row_count


def _validate_enrollments_rows(
    db: Session,
    *,
    campus_id: UUID,
    rows: list[tuple[int, dict[str, str]]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], int]:
    students_by_code: dict[str, str] = {
        code.upper(): str(student_id)
        for student_id, code in db.execute(
            select(Student.id, Student.student_code).where(
                Student.campus_id == campus_id
            )
        ).all()
    }

    sections_by_key: dict[tuple[str, int, str, str], tuple[str, str]] = {
        (academic_year, term_number, course_code.upper(), section_code.upper()): (
            str(section_id),
            sem_status,
        )
        for section_id, section_code, course_code, academic_year, term_number, sem_status in db.execute(
            select(
                Section.id,
                Section.section_code,
                Course.course_code,
                Semester.academic_year,
                Semester.term_number,
                Semester.status,
            )
            .join(Course, Course.id == Section.course_id)
            .join(Semester, Semester.id == Section.semester_id)
            .where(Section.campus_id == campus_id)
        ).all()
    }

    existing_pairs: set[tuple[str, str]] = {
        (str(sec_id), str(stu_id))
        for sec_id, stu_id in db.execute(
            select(Enrollment.section_id, Enrollment.student_id).where(
                Enrollment.campus_id == campus_id
            )
        ).all()
    }

    staged: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    error_row_count = 0
    seen_pairs: set[tuple[str, str]] = set()

    for row_num, raw in rows:
        row_errors: list[dict[str, Any]] = []

        student_code = raw.get("student_code", "").upper()
        student_id = students_by_code.get(student_code)
        if not student_code or student_id is None:
            row_errors.append(
                make_row_error(
                    row_num,
                    "student_code",
                    f"Unknown student_code '{student_code}' in this campus.",
                    f"មិនមានអត្តលេខនិស្សិត '{student_code}' នៅក្នុងសាខានេះទេ។",
                )
            )

        academic_year = raw.get("academic_year", "")
        if not academic_year or not ACADEMIC_YEAR_RE.match(academic_year):
            row_errors.append(
                make_row_error(
                    row_num,
                    "academic_year",
                    "academic_year must follow 'YYYY-YYYY' format.",
                    "ឆ្នាំសិក្សាត្រូវមានទម្រង់ YYYY-YYYY។",
                )
            )

        term_raw = raw.get("term_number", "")
        term_number: int | None = None
        try:
            t_val = int(term_raw)
            if t_val not in (1, 2):
                raise ValueError
            term_number = t_val
        except ValueError:
            row_errors.append(
                make_row_error(
                    row_num,
                    "term_number",
                    "term_number must be 1 or 2.",
                    "ឆមាសត្រូវតែជា 1 ឬ 2។",
                )
            )

        course_code = raw.get("course_code", "").upper()
        section_code = raw.get("section_code", "").upper()
        section_id: str | None = None

        if not course_code:
            row_errors.append(
                make_row_error(
                    row_num,
                    "course_code",
                    "course_code is required.",
                    "សូមបញ្ចូលកូដមុខវិជ្ជា។",
                )
            )
        if not section_code:
            row_errors.append(
                make_row_error(
                    row_num,
                    "section_code",
                    "section_code is required.",
                    "សូមបញ្ចូលកូដក្រុមសិក្សា។",
                )
            )

        if academic_year and term_number is not None and course_code and section_code:
            sec_lookup = sections_by_key.get(
                (academic_year, term_number, course_code, section_code)
            )
            if sec_lookup is None:
                row_errors.append(
                    make_row_error(
                        row_num,
                        "section_code",
                        f"Section '{course_code} {section_code}' not found for {academic_year} Term {term_number}.",
                        f"រកមិនឃើញក្រុមសិក្សា '{course_code} {section_code}' សម្រាប់ឆ្នាំ {academic_year} ឆមាស {term_number} ទេ។",
                    )
                )
            else:
                sec_id, sem_status = sec_lookup
                if sem_status == "CLOSED":
                    row_errors.append(
                        make_row_error(
                            row_num,
                            "academic_year",
                            f"Cannot enroll into CLOSED semester ({academic_year} Term {term_number}).",
                            f"មិនអាចចុះឈ្មោះចូលឆមាសដែលបានបិទបញ្ចប់ ({academic_year} ឆមាស {term_number}) បានទេ។",
                        )
                    )
                else:
                    section_id = sec_id

        if student_id is not None and section_id is not None:
            pair = (section_id, student_id)
            if pair in existing_pairs:
                row_errors.append(
                    make_row_error(
                        row_num,
                        "student_code",
                        f"Student '{student_code}' is already enrolled in {course_code} {section_code}.",
                        f"និស្សិត '{student_code}' បានចុះឈ្មោះក្នុង {course_code} {section_code} រួចហើយ។",
                    )
                )
            elif pair in seen_pairs:
                row_errors.append(
                    make_row_error(
                        row_num,
                        "student_code",
                        f"Duplicate enrollment for '{student_code}' in {course_code} {section_code} inside CSV.",
                        f"ការចុះឈ្មោះរបស់ '{student_code}' ក្នុង {course_code} {section_code} ស្ទួនគ្នាក្នុងឯកសារ CSV។",
                    )
                )
            else:
                seen_pairs.add(pair)

        if row_errors:
            error_row_count += 1
            errors.extend(row_errors)
            continue

        assert student_id is not None and section_id is not None
        staged.append(
            {
                "section_id": section_id,
                "student_id": student_id,
                "status": "ENROLLED",
            }
        )

    return staged, errors, error_row_count


def run_dry_run(
    db: Session,
    *,
    campus_id: UUID,
    actor: User,
    import_type: str,
    file_bytes: bytes,
) -> dict[str, Any]:
    """Parse, validate, and stage a CSV bulk import into csv_import_jobs (status=DRY_RUN)."""
    normalized_type = import_type.strip().upper()
    if normalized_type not in VALID_IMPORT_TYPES:
        raise CsvImportError(
            "invalid_import_type",
            "Import type must be one of STUDENTS, COURSES, or ENROLLMENTS.",
            404,
        )

    try:
        headers, rows = decode_csv_bytes(file_bytes)
    except CsvParseError as exc:
        raise CsvImportError(exc.code, exc.message, exc.status_code) from exc

    required_map = {
        "STUDENTS": STUDENTS_REQUIRED_HEADERS,
        "COURSES": COURSES_REQUIRED_HEADERS,
        "ENROLLMENTS": ENROLLMENTS_REQUIRED_HEADERS,
    }
    missing_cols = sorted(required_map[normalized_type] - set(headers))
    if missing_cols:
        raise CsvImportError(
            "missing_columns",
            f"CSV is missing required column(s): {', '.join(missing_cols)}.",
            422,
        )

    if normalized_type == "STUDENTS":
        staged, errors, error_row_count = _validate_students_rows(
            db, campus_id=campus_id, rows=rows
        )
    elif normalized_type == "COURSES":
        staged, errors, error_row_count = _validate_courses_rows(
            db, campus_id=campus_id, rows=rows
        )
    else:
        staged, errors, error_row_count = _validate_enrollments_rows(
            db, campus_id=campus_id, rows=rows
        )

    job = CsvImportJob(
        campus_id=campus_id,
        actor_user_id=actor.id,
        import_type=normalized_type,
        status="DRY_RUN",
        total_rows=len(rows),
        valid_rows=len(staged),
        error_rows=error_row_count,
        staged_payload=staged,
        errors_payload=errors,
    )
    db.add(job)
    db.commit()

    return serialize_import_job_detail(job)


def _is_job_expired(job: CsvImportJob, now: datetime) -> bool:
    return job.status == "DRY_RUN" and (now - job.created_at) > IMPORT_JOB_TTL


def list_import_jobs(
    db: Session,
    *,
    campus_id: UUID,
    limit: int = 25,
) -> list[dict[str, Any]]:
    """Return recent campus CSV import jobs (auto-marking expired DRY_RUN jobs)."""
    jobs = list(
        db.scalars(
            select(CsvImportJob)
            .where(CsvImportJob.campus_id == campus_id)
            .order_by(CsvImportJob.created_at.desc())
            .limit(limit)
        ).all()
    )
    now = datetime.now(timezone.utc)
    dirty = False
    for job in jobs:
        if _is_job_expired(job, now):
            job.status = "EXPIRED"
            dirty = True
    if dirty:
        db.commit()
    return [serialize_import_job_summary(job) for job in jobs]


def get_import_job(
    db: Session,
    *,
    campus_id: UUID,
    job_id: UUID,
) -> dict[str, Any]:
    """Return a single campus CSV import job including row-level errors."""
    job = db.scalar(
        select(CsvImportJob).where(
            CsvImportJob.id == job_id,
            CsvImportJob.campus_id == campus_id,
        )
    )
    if job is None:
        raise CsvImportError("import_job_not_found", "CSV import job not found.", 404)

    now = datetime.now(timezone.utc)
    if _is_job_expired(job, now):
        job.status = "EXPIRED"
        db.commit()

    return serialize_import_job_detail(job)


def render_job_errors_csv(
    db: Session,
    *,
    campus_id: UUID,
    job_id: UUID,
) -> tuple[str, bytes]:
    """Render UTF-8 BOM, formula-escaped error report CSV for an import job."""
    job = db.scalar(
        select(CsvImportJob).where(
            CsvImportJob.id == job_id,
            CsvImportJob.campus_id == campus_id,
        )
    )
    if job is None:
        raise CsvImportError("import_job_not_found", "CSV import job not found.", 404)

    headers = ["row_number", "field", "error_message_en", "error_message_kh"]
    rows = [
        [
            err.get("row_number", ""),
            err.get("field", ""),
            err.get("error_message_en", ""),
            err.get("error_message_kh", ""),
        ]
        for err in (job.errors_payload or [])
    ]
    return f"sbu-import-errors-{job.id}.csv", encode_utf8_bom_csv(headers, rows)


def _bulk_insert_staged_rows(
    db: Session,
    *,
    campus_id: UUID,
    actor_id: UUID,
    import_type: str,
    staged_rows: list[dict[str, Any]],
) -> int:
    if not staged_rows:
        return 0

    if import_type == "STUDENTS":
        payloads = [
            {
                "campus_id": campus_id,
                "user_id": None,
                "student_code": row["student_code"],
                "full_name_kh": row["full_name_kh"],
                "full_name_en": row["full_name_en"],
                "gender": row["gender"],
                "date_of_birth": (
                    date.fromisoformat(row["date_of_birth"])
                    if row.get("date_of_birth")
                    else None
                ),
                "phone": row.get("phone"),
                "student_type": row["student_type"],
                "monastic_title_kh": row.get("monastic_title_kh"),
                "monastic_title_en": row.get("monastic_title_en"),
                "pagoda_name_kh": row.get("pagoda_name_kh"),
                "pagoda_name_en": row.get("pagoda_name_en"),
                "pagoda_province": row.get("pagoda_province"),
                "address_kh": row.get("address_kh"),
                "address_en": row.get("address_en"),
                "emergency_contact_name": row.get("emergency_contact_name"),
                "emergency_contact_phone": row.get("emergency_contact_phone"),
                "faculty_id": UUID(row["faculty_id"]),
                "major_id": UUID(row["major_id"]),
                "degree_level": row["degree_level"],
                "generation": int(row["generation"]),
                "study_shift": row["study_shift"],
                "foundation_year_status": row["foundation_year_status"],
                "enrollment_status": row["enrollment_status"],
                "admission_date": (
                    date.fromisoformat(row["admission_date"])
                    if row.get("admission_date")
                    else None
                ),
            }
            for row in staged_rows
        ]
        target_model: Any = Student
    elif import_type == "COURSES":
        payloads = [
            {
                "campus_id": campus_id,
                "major_id": UUID(row["major_id"]),
                "course_code": row["course_code"],
                "title_kh": row["title_kh"],
                "title_en": row["title_en"],
                "credits": Decimal(str(row["credits"])),
                "is_active": bool(row.get("is_active", True)),
            }
            for row in staged_rows
        ]
        target_model = Course
    elif import_type == "ENROLLMENTS":
        payloads = [
            {
                "campus_id": campus_id,
                "section_id": UUID(row["section_id"]),
                "student_id": UUID(row["student_id"]),
                "status": row.get("status", "ENROLLED"),
                "created_by": actor_id,
            }
            for row in staged_rows
        ]
        target_model = Enrollment
    else:
        raise CsvImportError(
            "invalid_import_type",
            f"Unsupported import type: {import_type}",
            422,
        )

    for offset in range(0, len(payloads), BULK_INSERT_CHUNK_SIZE):
        chunk = payloads[offset : offset + BULK_INSERT_CHUNK_SIZE]
        db.execute(insert(target_model), chunk)

    return len(payloads)


def commit_import_job(
    db: Session,
    *,
    campus_id: UUID,
    actor: User,
    job_id: UUID,
    mode: str,
) -> dict[str, Any]:
    """Atomically bulk-insert staged rows for a DRY_RUN job and record a batched audit log."""
    normalized_mode = mode.strip().upper()
    if normalized_mode not in VALID_COMMIT_MODES:
        raise CsvImportError(
            "invalid_commit_mode",
            "mode must be ALL_OR_NOTHING or VALID_ONLY.",
            422,
        )

    job = db.scalar(
        select(CsvImportJob)
        .where(
            CsvImportJob.id == job_id,
            CsvImportJob.campus_id == campus_id,
        )
        .with_for_update()
    )
    if job is None:
        raise CsvImportError("import_job_not_found", "CSV import job not found.", 404)

    if job.status == "COMMITTED":
        raise CsvImportError(
            "job_already_committed",
            "This CSV import job has already been committed.",
            409,
        )

    now = datetime.now(timezone.utc)
    if job.status == "EXPIRED" or _is_job_expired(job, now):
        job.status = "EXPIRED"
        db.commit()
        raise CsvImportError(
            "job_expired",
            "This CSV import job has expired (24-hour staging limit). Please upload and validate again.",
            409,
        )

    if normalized_mode == "ALL_OR_NOTHING" and job.error_rows > 0:
        raise CsvImportError(
            "validation_errors_present",
            f"Cannot commit in ALL_OR_NOTHING mode while {job.error_rows} row(s) have validation errors.",
            409,
        )

    staged_rows = list(job.staged_payload or [])
    if not staged_rows:
        raise CsvImportError(
            "no_valid_rows",
            "There are no valid staged rows to commit.",
            422,
        )

    try:
        inserted_count = _bulk_insert_staged_rows(
            db,
            campus_id=campus_id,
            actor_id=actor.id,
            import_type=job.import_type,
            staged_rows=staged_rows,
        )
        job.status = "COMMITTED"
        job.committed_at = now
        db.flush()

        audit_service.record(
            db,
            campus_id=campus_id,
            actor_user_id=actor.id,
            actor_role=actor.role,
            action="CSV_IMPORT_COMMITTED",
            entity_type="csv_import_job",
            entity_id=job.id,
            before_data={"status": "DRY_RUN"},
            after_data={
                "job_id": str(job.id),
                "import_type": job.import_type,
                "mode": normalized_mode,
                "total_rows": job.total_rows,
                "inserted_count": inserted_count,
                "skipped_error_rows": job.error_rows,
            },
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise CsvImportError(
            "commit_conflict",
            "One or more staged rows conflict with existing database records. Please re-run dry-run validation.",
            409,
        ) from exc

    return {
        "job": serialize_import_job_summary(job),
        "mode": normalized_mode,
        "inserted_count": inserted_count,
        "skipped_error_rows": job.error_rows,
    }
