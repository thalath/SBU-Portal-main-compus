"""Pydantic v2 validation schemas and serializers for Academic Catalog APIs."""

from __future__ import annotations

from datetime import date, datetime, time, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import re
from typing import Any, Literal
import unicodedata
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.academic import Course, Faculty, Major, Section, Semester
from app.models.user import User

CODE_RE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{0,31}$")
ACADEMIC_YEAR_RE = re.compile(r"^(\d{4})-(\d{4})$")
ONE_DECIMAL = Decimal("0.1")
MIN_CREDITS = Decimal("0.0")
MAX_CREDITS = Decimal("12.0")

VALID_SEMESTER_STATUSES = frozenset({"UPCOMING", "ACTIVE", "CLOSED"})
VALID_SHIFTS = frozenset({"MORNING", "AFTERNOON"})
VALID_TEACHING_DAYS: tuple[str, ...] = ("MON", "TUE", "WED", "THU", "FRI", "SAT")
_TEACHING_DAY_ORDER: dict[str, int] = {day: idx for idx, day in enumerate(VALID_TEACHING_DAYS)}


def _clean_text(value: Any, *, max_length: int = 255) -> str:
    if not isinstance(value, str):
        raise ValueError("Value must be a string.")
    cleaned = unicodedata.normalize("NFC", value.strip())
    if not cleaned:
        raise ValueError("Value must not be blank.")
    if len(cleaned) > max_length:
        raise ValueError(f"Value must be at most {max_length} characters.")
    return cleaned


def _normalize_code(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("Code must be a string.")
    cleaned = unicodedata.normalize("NFC", value.strip()).upper()
    if not cleaned or not CODE_RE.match(cleaned):
        raise ValueError(
            "Code must be 1-32 characters using A-Z, 0-9, hyphens, or underscores."
        )
    return cleaned


def _parse_credits(value: Any) -> Decimal:
    if isinstance(value, bool):
        raise ValueError("Credits must be a decimal number, not a boolean.")
    if isinstance(value, Decimal):
        dec = value
    elif isinstance(value, (int, float)):
        dec = Decimal(str(value))
    elif isinstance(value, str):
        raw = value.strip()
        if not raw:
            raise ValueError("Credits must not be blank.")
        try:
            dec = Decimal(raw)
        except InvalidOperation as exc:
            raise ValueError("Credits must be a valid decimal number.") from exc
    else:
        raise ValueError("Credits must be a valid decimal number.")

    if not dec.is_finite():
        raise ValueError("Credits must be a finite decimal number.")
    if dec <= MIN_CREDITS or dec > MAX_CREDITS:
        raise ValueError("Credits must be greater than 0 and at most 12.0.")
    quantized = dec.quantize(ONE_DECIMAL)
    if dec != quantized:
        raise ValueError("Credits may have at most 1 decimal place.")
    return quantized


class CreateFacultyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str
    name_kh: str
    name_en: str
    is_active: bool = True

    @field_validator("code", mode="before")
    @classmethod
    def validate_code(cls, value: Any) -> str:
        return _normalize_code(value)

    @field_validator("name_kh", "name_en", mode="before")
    @classmethod
    def validate_names(cls, value: Any) -> str:
        return _clean_text(value)


class UpdateFacultyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str | None = None
    name_kh: str | None = None
    name_en: str | None = None
    is_active: bool | None = None

    @field_validator("code", mode="before")
    @classmethod
    def validate_optional_code(cls, value: Any) -> str | None:
        if value is None:
            return None
        return _normalize_code(value)

    @field_validator("name_kh", "name_en", mode="before")
    @classmethod
    def validate_optional_names(cls, value: Any) -> str | None:
        if value is None:
            return None
        return _clean_text(value)

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> UpdateFacultyRequest:
        if all(
            getattr(self, field) is None
            for field in ("code", "name_kh", "name_en", "is_active")
        ):
            raise ValueError("At least one updatable field must be provided.")
        return self


class CreateMajorRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    faculty_id: UUID
    code: str
    name_kh: str
    name_en: str
    is_active: bool = True

    @field_validator("code", mode="before")
    @classmethod
    def validate_code(cls, value: Any) -> str:
        return _normalize_code(value)

    @field_validator("name_kh", "name_en", mode="before")
    @classmethod
    def validate_names(cls, value: Any) -> str:
        return _clean_text(value)


class UpdateMajorRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    faculty_id: UUID | None = None
    code: str | None = None
    name_kh: str | None = None
    name_en: str | None = None
    is_active: bool | None = None

    @field_validator("code", mode="before")
    @classmethod
    def validate_optional_code(cls, value: Any) -> str | None:
        if value is None:
            return None
        return _normalize_code(value)

    @field_validator("name_kh", "name_en", mode="before")
    @classmethod
    def validate_optional_names(cls, value: Any) -> str | None:
        if value is None:
            return None
        return _clean_text(value)

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> UpdateMajorRequest:
        if all(
            getattr(self, field) is None
            for field in ("faculty_id", "code", "name_kh", "name_en", "is_active")
        ):
            raise ValueError("At least one updatable field must be provided.")
        return self


class CreateCourseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    major_id: UUID
    course_code: str
    title_kh: str
    title_en: str
    credits: Decimal = Field(...)
    is_active: bool = True

    @field_validator("course_code", mode="before")
    @classmethod
    def validate_course_code(cls, value: Any) -> str:
        return _normalize_code(value)

    @field_validator("title_kh", "title_en", mode="before")
    @classmethod
    def validate_titles(cls, value: Any) -> str:
        return _clean_text(value)

    @field_validator("credits", mode="before")
    @classmethod
    def validate_credits(cls, value: Any) -> Decimal:
        return _parse_credits(value)


class UpdateCourseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    major_id: UUID | None = None
    course_code: str | None = None
    title_kh: str | None = None
    title_en: str | None = None
    credits: Decimal | None = None
    is_active: bool | None = None

    @field_validator("course_code", mode="before")
    @classmethod
    def validate_optional_course_code(cls, value: Any) -> str | None:
        if value is None:
            return None
        return _normalize_code(value)

    @field_validator("title_kh", "title_en", mode="before")
    @classmethod
    def validate_optional_titles(cls, value: Any) -> str | None:
        if value is None:
            return None
        return _clean_text(value)

    @field_validator("credits", mode="before")
    @classmethod
    def validate_optional_credits(cls, value: Any) -> Decimal | None:
        if value is None:
            return None
        return _parse_credits(value)

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> UpdateCourseRequest:
        if all(
            getattr(self, field) is None
            for field in (
                "major_id",
                "course_code",
                "title_kh",
                "title_en",
                "credits",
                "is_active",
            )
        ):
            raise ValueError("At least one updatable field must be provided.")
        return self


def serialize_faculty(faculty: Faculty) -> dict[str, Any]:
    return {
        "id": str(faculty.id),
        "campus_id": str(faculty.campus_id),
        "code": faculty.code,
        "name_kh": faculty.name_kh,
        "name_en": faculty.name_en,
        "is_active": faculty.is_active,
        "created_at": faculty.created_at.isoformat(),
    }


def serialize_major(major: Major, faculty: Faculty) -> dict[str, Any]:
    return {
        "id": str(major.id),
        "campus_id": str(major.campus_id),
        "faculty_id": str(major.faculty_id),
        "faculty_code": faculty.code,
        "faculty_name_kh": faculty.name_kh,
        "faculty_name_en": faculty.name_en,
        "code": major.code,
        "name_kh": major.name_kh,
        "name_en": major.name_en,
        "is_active": major.is_active,
        "created_at": major.created_at.isoformat(),
    }


def serialize_course(course: Course, major: Major, faculty: Faculty) -> dict[str, Any]:
    return {
        "id": str(course.id),
        "campus_id": str(course.campus_id),
        "major_id": str(course.major_id),
        "major_code": major.code,
        "major_name_kh": major.name_kh,
        "major_name_en": major.name_en,
        "faculty_id": str(faculty.id),
        "faculty_code": faculty.code,
        "faculty_name_kh": faculty.name_kh,
        "faculty_name_en": faculty.name_en,
        "course_code": course.course_code,
        "title_kh": course.title_kh,
        "title_en": course.title_en,
        "credits": str(Decimal(course.credits).quantize(ONE_DECIMAL, rounding=ROUND_HALF_UP)),
        "is_active": course.is_active,
        "created_at": course.created_at.isoformat(),
    }


def _validate_academic_year(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("academic_year must be a string such as '2026-2027'.")
    cleaned = value.strip()
    match = ACADEMIC_YEAR_RE.match(cleaned)
    if not match:
        raise ValueError("academic_year must follow 'YYYY-YYYY' format (e.g. '2026-2027').")
    start_yr, end_yr = int(match.group(1)), int(match.group(2))
    if end_yr != start_yr + 1:
        raise ValueError("academic_year end year must immediately follow start year.")
    return cleaned


def _validate_term_number(value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError("term_number must be integer 1 or 2.")
    if value not in (1, 2):
        raise ValueError("term_number must be 1 or 2.")
    return value


def _ensure_tz_aware_utc(value: datetime) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("grade_submission_deadline must include a timezone offset (e.g. Z or +07:00).")
    return value.astimezone(timezone.utc)


def _validate_days_of_week(value: Any) -> list[str]:
    if not isinstance(value, list) or not value:
        raise ValueError("days_of_week must be a non-empty list of teaching days (MON-SAT).")
    cleaned: list[str] = []
    seen: set[str] = set()
    for item in value:
        if not isinstance(item, str):
            raise ValueError("Each entry in days_of_week must be a string.")
        day = item.strip().upper()
        if day == "SUN":
            raise ValueError("Sunday (SUN) is not a teaching day; classes run MON-SAT only.")
        if day not in _TEACHING_DAY_ORDER:
            raise ValueError(f"Invalid teaching day '{item}'; allowed values are MON-SAT.")
        if day in seen:
            raise ValueError(f"Duplicate teaching day '{day}' in days_of_week.")
        seen.add(day)
        cleaned.append(day)
    return sorted(cleaned, key=lambda d: _TEACHING_DAY_ORDER[d])


def _validate_positive_int(value: Any, *, field_name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(f"{field_name} must be a positive integer.")
    if value <= 0:
        raise ValueError(f"{field_name} must be greater than 0.")
    return value


def _clean_optional_room(value: Any) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("room must be a string or null.")
    cleaned = unicodedata.normalize("NFC", value.strip())
    if not cleaned:
        return None
    if len(cleaned) > 64:
        raise ValueError("room must be at most 64 characters.")
    return cleaned


class CreateSemesterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    academic_year: str
    term_number: int
    start_date: date
    end_date: date
    grade_submission_deadline: datetime
    status: Literal["UPCOMING", "ACTIVE", "CLOSED"] = "UPCOMING"

    @field_validator("academic_year", mode="before")
    @classmethod
    def validate_academic_year(cls, value: Any) -> str:
        return _validate_academic_year(value)

    @field_validator("term_number", mode="before")
    @classmethod
    def validate_term_number(cls, value: Any) -> int:
        return _validate_term_number(value)

    @field_validator("grade_submission_deadline")
    @classmethod
    def validate_deadline_tz(cls, value: datetime) -> datetime:
        return _ensure_tz_aware_utc(value)

    @model_validator(mode="after")
    def validate_date_range(self) -> CreateSemesterRequest:
        if self.end_date < self.start_date:
            raise ValueError("end_date must be on or after start_date.")
        return self


class UpdateSemesterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    academic_year: str | None = None
    term_number: int | None = None
    start_date: date | None = None
    end_date: date | None = None
    grade_submission_deadline: datetime | None = None
    status: Literal["UPCOMING", "ACTIVE", "CLOSED"] | None = None

    @field_validator("academic_year", mode="before")
    @classmethod
    def validate_optional_academic_year(cls, value: Any) -> str | None:
        if value is None:
            return None
        return _validate_academic_year(value)

    @field_validator("term_number", mode="before")
    @classmethod
    def validate_optional_term_number(cls, value: Any) -> int | None:
        if value is None:
            return None
        return _validate_term_number(value)

    @field_validator("grade_submission_deadline")
    @classmethod
    def validate_optional_deadline_tz(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        return _ensure_tz_aware_utc(value)

    @model_validator(mode="after")
    def validate_patch_fields(self) -> UpdateSemesterRequest:
        if all(
            getattr(self, field) is None
            for field in (
                "academic_year",
                "term_number",
                "start_date",
                "end_date",
                "grade_submission_deadline",
                "status",
            )
        ):
            raise ValueError("At least one updatable field must be provided.")
        if self.start_date is not None and self.end_date is not None:
            if self.end_date < self.start_date:
                raise ValueError("end_date must be on or after start_date.")
        return self


class CreateSectionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    semester_id: UUID
    course_id: UUID
    instructor_id: UUID | None = None
    section_code: str
    shift: Literal["MORNING", "AFTERNOON"]
    days_of_week: list[str]
    start_time: time
    end_time: time
    room: str | None = None
    max_capacity: int

    @field_validator("section_code", mode="before")
    @classmethod
    def validate_section_code(cls, value: Any) -> str:
        return _normalize_code(value)

    @field_validator("days_of_week", mode="before")
    @classmethod
    def validate_days(cls, value: Any) -> list[str]:
        return _validate_days_of_week(value)

    @field_validator("room", mode="before")
    @classmethod
    def validate_room(cls, value: Any) -> str | None:
        return _clean_optional_room(value)

    @field_validator("max_capacity", mode="before")
    @classmethod
    def validate_capacity(cls, value: Any) -> int:
        return _validate_positive_int(value, field_name="max_capacity")

    @model_validator(mode="after")
    def validate_time_range(self) -> CreateSectionRequest:
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be strictly after start_time.")
        return self


class UpdateSectionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    semester_id: UUID | None = None
    course_id: UUID | None = None
    instructor_id: UUID | None = None
    section_code: str | None = None
    shift: Literal["MORNING", "AFTERNOON"] | None = None
    days_of_week: list[str] | None = None
    start_time: time | None = None
    end_time: time | None = None
    room: str | None = None
    max_capacity: int | None = None

    @field_validator("section_code", mode="before")
    @classmethod
    def validate_optional_section_code(cls, value: Any) -> str | None:
        if value is None:
            return None
        return _normalize_code(value)

    @field_validator("days_of_week", mode="before")
    @classmethod
    def validate_optional_days(cls, value: Any) -> list[str] | None:
        if value is None:
            return None
        return _validate_days_of_week(value)

    @field_validator("room", mode="before")
    @classmethod
    def validate_optional_room(cls, value: Any) -> str | None:
        return _clean_optional_room(value)

    @field_validator("max_capacity", mode="before")
    @classmethod
    def validate_optional_capacity(cls, value: Any) -> int | None:
        if value is None:
            return None
        return _validate_positive_int(value, field_name="max_capacity")

    @model_validator(mode="after")
    def validate_patch_fields(self) -> UpdateSectionRequest:
        if not self.model_fields_set:
            raise ValueError("At least one updatable field must be provided.")
        non_nullable = (
            "semester_id",
            "course_id",
            "section_code",
            "shift",
            "days_of_week",
            "start_time",
            "end_time",
            "max_capacity",
        )
        for field_name in non_nullable:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")
        if self.start_time is not None and self.end_time is not None:
            if self.end_time <= self.start_time:
                raise ValueError("end_time must be strictly after start_time.")
        return self


def serialize_semester(semester: Semester) -> dict[str, Any]:
    return {
        "id": str(semester.id),
        "campus_id": str(semester.campus_id),
        "academic_year": semester.academic_year,
        "term_number": semester.term_number,
        "start_date": semester.start_date.isoformat(),
        "end_date": semester.end_date.isoformat(),
        "grade_submission_deadline": semester.grade_submission_deadline.isoformat(),
        "status": semester.status,
        "created_at": semester.created_at.isoformat(),
    }


def serialize_section(
    section: Section,
    course: Course,
    semester: Semester,
    instructor: User | None,
    *,
    enrolled_count: int = 0,
) -> dict[str, Any]:
    return {
        "id": str(section.id),
        "campus_id": str(section.campus_id),
        "semester_id": str(section.semester_id),
        "course_id": str(section.course_id),
        "instructor_id": str(section.instructor_id) if section.instructor_id else None,
        "section_code": section.section_code,
        "shift": section.shift,
        "days_of_week": list(section.days_of_week),
        "start_time": section.start_time.strftime("%H:%M"),
        "end_time": section.end_time.strftime("%H:%M"),
        "room": section.room,
        "max_capacity": section.max_capacity,
        "grade_status": section.grade_status,
        "enrolled_count": enrolled_count,
        "created_at": section.created_at.isoformat(),
        "course": {
            "id": str(course.id),
            "course_code": course.course_code,
            "title_kh": course.title_kh,
            "title_en": course.title_en,
            "credits": str(Decimal(course.credits).quantize(ONE_DECIMAL, rounding=ROUND_HALF_UP)),
        },
        "semester": {
            "id": str(semester.id),
            "academic_year": semester.academic_year,
            "term_number": semester.term_number,
            "status": semester.status,
            "grade_submission_deadline": semester.grade_submission_deadline.isoformat(),
        },
        "instructor": (
            {
                "id": str(instructor.id),
                "full_name_kh": instructor.full_name_kh,
                "full_name_en": instructor.full_name_en,
                "email": instructor.email,
            }
            if instructor is not None
            else None
        ),
    }
