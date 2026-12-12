"""Pydantic v2 validation schemas and serializers for Student profiles & directory."""

from __future__ import annotations

from datetime import date
import re
from typing import Any, Literal
import unicodedata
from uuid import UUID

from pydantic import BaseModel, ConfigDict, field_validator, model_validator

from app.models.academic import Faculty, Major
from app.models.student import Student
from app.models.user import User

STUDENT_CODE_RE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{0,31}$")

VALID_GENDERS = frozenset({"MALE", "FEMALE", "OTHER"})
VALID_STUDENT_TYPES = frozenset({"MONK_NOVICE", "LAY"})
VALID_DEGREE_LEVELS = frozenset({"ASSOCIATE", "BACHELOR", "MASTER", "PHD"})
VALID_STUDY_SHIFTS = frozenset({"MORNING", "AFTERNOON"})
VALID_FOUNDATION_STATUSES = frozenset({"IN_PROGRESS", "COMPLETED", "EXEMPT"})
VALID_ENROLLMENT_STATUSES = frozenset(
    {"ACTIVE", "ON_LEAVE", "GRADUATED", "SUSPENDED", "WITHDRAWN"}
)


def _clean_required_text(value: Any, *, max_length: int = 255) -> str:
    if not isinstance(value, str):
        raise ValueError("Value must be a string.")
    cleaned = unicodedata.normalize("NFC", value.strip())
    if not cleaned:
        raise ValueError("Value must not be blank.")
    if len(cleaned) > max_length:
        raise ValueError(f"Value must be at most {max_length} characters.")
    return cleaned


def _clean_optional_text(value: Any, *, max_length: int | None = 255) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("Value must be a string or null.")
    cleaned = unicodedata.normalize("NFC", value.strip())
    if not cleaned:
        return None
    if max_length is not None and len(cleaned) > max_length:
        raise ValueError(f"Value must be at most {max_length} characters.")
    return cleaned


def _normalize_student_code(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("student_code must be a string.")
    cleaned = unicodedata.normalize("NFC", value.strip()).upper()
    if not cleaned or not STUDENT_CODE_RE.match(cleaned):
        raise ValueError(
            "student_code must be 1-32 characters using A-Z, 0-9, hyphens, or underscores."
        )
    return cleaned


def _validate_generation(value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError("generation must be a positive integer.")
    if value <= 0:
        raise ValueError("generation must be greater than 0.")
    return value


def validate_monastic_requirements(
    *,
    student_type: str,
    monastic_title_kh: str | None,
    monastic_title_en: str | None,
    pagoda_name_kh: str | None,
    pagoda_name_en: str | None,
) -> None:
    """Ensure MONK_NOVICE profiles include monastic title and pagoda affiliation."""
    if student_type != "MONK_NOVICE":
        return
    if not (monastic_title_kh or monastic_title_en):
        raise ValueError(
            "MONK_NOVICE students require monastic_title_kh or monastic_title_en."
        )
    if not (pagoda_name_kh or pagoda_name_en):
        raise ValueError(
            "MONK_NOVICE students require pagoda_name_kh or pagoda_name_en."
        )


class CreateStudentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    student_code: str | None = None
    user_id: UUID | None = None
    full_name_kh: str
    full_name_en: str
    gender: Literal["MALE", "FEMALE", "OTHER"]
    date_of_birth: date | None = None
    phone: str | None = None

    student_type: Literal["MONK_NOVICE", "LAY"]
    monastic_title_kh: str | None = None
    monastic_title_en: str | None = None
    pagoda_name_kh: str | None = None
    pagoda_name_en: str | None = None
    pagoda_province: str | None = None
    address_kh: str | None = None
    address_en: str | None = None
    emergency_contact_name: str | None = None
    emergency_contact_phone: str | None = None

    faculty_id: UUID
    major_id: UUID
    degree_level: Literal["ASSOCIATE", "BACHELOR", "MASTER", "PHD"]
    generation: int
    study_shift: Literal["MORNING", "AFTERNOON"]
    foundation_year_status: Literal["IN_PROGRESS", "COMPLETED", "EXEMPT"] = "IN_PROGRESS"
    enrollment_status: Literal[
        "ACTIVE", "ON_LEAVE", "GRADUATED", "SUSPENDED", "WITHDRAWN"
    ] = "ACTIVE"
    admission_date: date | None = None

    @field_validator("student_code", mode="before")
    @classmethod
    def validate_student_code(cls, value: Any) -> str | None:
        if value is None:
            return None
        if not isinstance(value, str):
            raise ValueError("student_code must be a string or null.")
        if not value.strip():
            return None
        return _normalize_student_code(value)

    @field_validator("full_name_kh", "full_name_en", mode="before")
    @classmethod
    def validate_required_names(cls, value: Any) -> str:
        return _clean_required_text(value, max_length=255)

    @field_validator("phone", "emergency_contact_phone", mode="before")
    @classmethod
    def validate_phones(cls, value: Any) -> str | None:
        return _clean_optional_text(value, max_length=32)

    @field_validator("monastic_title_kh", "monastic_title_en", "pagoda_province", mode="before")
    @classmethod
    def validate_short_optional(cls, value: Any) -> str | None:
        return _clean_optional_text(value, max_length=128)

    @field_validator("pagoda_name_kh", "pagoda_name_en", "emergency_contact_name", mode="before")
    @classmethod
    def validate_medium_optional(cls, value: Any) -> str | None:
        return _clean_optional_text(value, max_length=255)

    @field_validator("address_kh", "address_en", mode="before")
    @classmethod
    def validate_addresses(cls, value: Any) -> str | None:
        return _clean_optional_text(value, max_length=None)

    @field_validator("generation", mode="before")
    @classmethod
    def validate_generation(cls, value: Any) -> int:
        return _validate_generation(value)

    @model_validator(mode="after")
    def validate_monastic_fields(self) -> CreateStudentRequest:
        validate_monastic_requirements(
            student_type=self.student_type,
            monastic_title_kh=self.monastic_title_kh,
            monastic_title_en=self.monastic_title_en,
            pagoda_name_kh=self.pagoda_name_kh,
            pagoda_name_en=self.pagoda_name_en,
        )
        return self


class UpdateStudentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    student_code: str | None = None
    user_id: UUID | None = None
    full_name_kh: str | None = None
    full_name_en: str | None = None
    gender: Literal["MALE", "FEMALE", "OTHER"] | None = None
    date_of_birth: date | None = None
    phone: str | None = None

    student_type: Literal["MONK_NOVICE", "LAY"] | None = None
    monastic_title_kh: str | None = None
    monastic_title_en: str | None = None
    pagoda_name_kh: str | None = None
    pagoda_name_en: str | None = None
    pagoda_province: str | None = None
    address_kh: str | None = None
    address_en: str | None = None
    emergency_contact_name: str | None = None
    emergency_contact_phone: str | None = None

    faculty_id: UUID | None = None
    major_id: UUID | None = None
    degree_level: Literal["ASSOCIATE", "BACHELOR", "MASTER", "PHD"] | None = None
    generation: int | None = None
    study_shift: Literal["MORNING", "AFTERNOON"] | None = None
    foundation_year_status: Literal["IN_PROGRESS", "COMPLETED", "EXEMPT"] | None = None
    enrollment_status: (
        Literal["ACTIVE", "ON_LEAVE", "GRADUATED", "SUSPENDED", "WITHDRAWN"] | None
    ) = None
    admission_date: date | None = None

    @field_validator("student_code", mode="before")
    @classmethod
    def validate_optional_student_code(cls, value: Any) -> str | None:
        if value is None:
            return None
        return _normalize_student_code(value)

    @field_validator("full_name_kh", "full_name_en", mode="before")
    @classmethod
    def validate_optional_required_names(cls, value: Any) -> str | None:
        if value is None:
            return None
        return _clean_required_text(value, max_length=255)

    @field_validator("phone", "emergency_contact_phone", mode="before")
    @classmethod
    def validate_phones(cls, value: Any) -> str | None:
        return _clean_optional_text(value, max_length=32)

    @field_validator("monastic_title_kh", "monastic_title_en", "pagoda_province", mode="before")
    @classmethod
    def validate_short_optional(cls, value: Any) -> str | None:
        return _clean_optional_text(value, max_length=128)

    @field_validator("pagoda_name_kh", "pagoda_name_en", "emergency_contact_name", mode="before")
    @classmethod
    def validate_medium_optional(cls, value: Any) -> str | None:
        return _clean_optional_text(value, max_length=255)

    @field_validator("address_kh", "address_en", mode="before")
    @classmethod
    def validate_addresses(cls, value: Any) -> str | None:
        return _clean_optional_text(value, max_length=None)

    @field_validator("generation", mode="before")
    @classmethod
    def validate_optional_generation(cls, value: Any) -> int | None:
        if value is None:
            return None
        return _validate_generation(value)

    @model_validator(mode="after")
    def validate_patch_fields(self) -> UpdateStudentRequest:
        if not self.model_fields_set:
            raise ValueError("At least one updatable field must be provided.")
        non_nullable = (
            "student_code",
            "full_name_kh",
            "full_name_en",
            "gender",
            "student_type",
            "faculty_id",
            "major_id",
            "degree_level",
            "generation",
            "study_shift",
            "foundation_year_status",
            "enrollment_status",
        )
        for field_name in non_nullable:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")
        return self


def student_audit_snapshot(student: Student) -> dict[str, Any]:
    """Capture a JSON-serializable snapshot of Student fields for audit_logs."""
    return {
        "user_id": str(student.user_id) if student.user_id else None,
        "student_code": student.student_code,
        "full_name_kh": student.full_name_kh,
        "full_name_en": student.full_name_en,
        "gender": student.gender,
        "date_of_birth": student.date_of_birth.isoformat() if student.date_of_birth else None,
        "phone": student.phone,
        "student_type": student.student_type,
        "monastic_title_kh": student.monastic_title_kh,
        "monastic_title_en": student.monastic_title_en,
        "pagoda_name_kh": student.pagoda_name_kh,
        "pagoda_name_en": student.pagoda_name_en,
        "pagoda_province": student.pagoda_province,
        "address_kh": student.address_kh,
        "address_en": student.address_en,
        "emergency_contact_name": student.emergency_contact_name,
        "emergency_contact_phone": student.emergency_contact_phone,
        "faculty_id": str(student.faculty_id),
        "major_id": str(student.major_id),
        "degree_level": student.degree_level,
        "generation": student.generation,
        "study_shift": student.study_shift,
        "foundation_year_status": student.foundation_year_status,
        "enrollment_status": student.enrollment_status,
        "admission_date": student.admission_date.isoformat() if student.admission_date else None,
    }


def serialize_student(
    student: Student,
    faculty: Faculty,
    major: Major,
    user: User | None,
) -> dict[str, Any]:
    return {
        "id": str(student.id),
        "campus_id": str(student.campus_id),
        "user_id": str(student.user_id) if student.user_id else None,
        "student_code": student.student_code,
        "full_name_kh": student.full_name_kh,
        "full_name_en": student.full_name_en,
        "gender": student.gender,
        "date_of_birth": student.date_of_birth.isoformat() if student.date_of_birth else None,
        "phone": student.phone,
        "student_type": student.student_type,
        "monastic_title_kh": student.monastic_title_kh,
        "monastic_title_en": student.monastic_title_en,
        "pagoda_name_kh": student.pagoda_name_kh,
        "pagoda_name_en": student.pagoda_name_en,
        "pagoda_province": student.pagoda_province,
        "address_kh": student.address_kh,
        "address_en": student.address_en,
        "emergency_contact_name": student.emergency_contact_name,
        "emergency_contact_phone": student.emergency_contact_phone,
        "faculty_id": str(student.faculty_id),
        "major_id": str(student.major_id),
        "degree_level": student.degree_level,
        "generation": student.generation,
        "study_shift": student.study_shift,
        "foundation_year_status": student.foundation_year_status,
        "enrollment_status": student.enrollment_status,
        "admission_date": student.admission_date.isoformat() if student.admission_date else None,
        "created_at": student.created_at.isoformat(),
        "updated_at": student.updated_at.isoformat(),
        "faculty": {
            "id": str(faculty.id),
            "code": faculty.code,
            "name_kh": faculty.name_kh,
            "name_en": faculty.name_en,
        },
        "major": {
            "id": str(major.id),
            "code": major.code,
            "name_kh": major.name_kh,
            "name_en": major.name_en,
        },
        "user": (
            {
                "id": str(user.id),
                "email": user.email,
                "is_active": user.is_active,
            }
            if user is not None
            else None
        ),
    }
