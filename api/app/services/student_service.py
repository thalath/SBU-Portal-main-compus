"""Domain service for SBU Student directory, Monastic/Lay profiles & audit logging."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import math
import re
from typing import Any
import unicodedata
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.academic import Faculty, Major
from app.models.student import Student, StudentIdSequence
from app.models.user import User
from app.schemas.students import (
    CreateStudentRequest,
    UpdateStudentRequest,
    serialize_student,
    student_audit_snapshot,
    validate_monastic_requirements,
)
from app.services import audit_service


PHNOM_PENH_TZ = timezone(timedelta(hours=7))

DEGREE_LEVEL_PREFIX: dict[str, str] = {
    "ASSOCIATE": "A",
    "BACHELOR": "B",
    "MASTER": "M",
    "PHD": "D",
}


class StudentError(Exception):
    """Domain error carrying an HTTP status code and machine-readable code."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def _resolve_faculty_and_major(
    db: Session,
    *,
    campus_id: UUID,
    faculty_id: UUID,
    major_id: UUID,
) -> tuple[Faculty, Major]:
    faculty = db.scalar(
        select(Faculty).where(
            Faculty.id == faculty_id,
            Faculty.campus_id == campus_id,
        )
    )
    if faculty is None:
        raise StudentError("faculty_not_found", "Faculty not found in this campus.", 404)

    major = db.scalar(
        select(Major).where(
            Major.id == major_id,
            Major.campus_id == campus_id,
        )
    )
    if major is None:
        raise StudentError("major_not_found", "Major not found in this campus.", 404)

    if major.faculty_id != faculty.id:
        raise StudentError(
            "faculty_major_mismatch",
            "Selected major does not belong to the selected faculty.",
            422,
        )
    return faculty, major


def _resolve_student_user(
    db: Session,
    *,
    campus_id: UUID,
    user_id: UUID | None,
    exclude_student_id: UUID | None = None,
) -> User | None:
    if user_id is None:
        return None
    user = db.scalar(
        select(User).where(
            User.id == user_id,
            User.campus_id == campus_id,
            User.role == "STUDENT",
        )
    )
    if user is None:
        raise StudentError(
            "invalid_student_user",
            "user_id must reference a STUDENT account in this campus.",
            422,
        )

    stmt = select(Student.id).where(Student.user_id == user.id)
    if exclude_student_id is not None:
        stmt = stmt.where(Student.id != exclude_student_id)
    existing_link = db.scalar(stmt)
    if existing_link is not None:
        raise StudentError(
            "user_already_linked",
            "This user account is already linked to another student profile.",
            409,
        )
    return user


def list_students(
    db: Session,
    *,
    campus_id: UUID,
    page: int = 1,
    page_size: int = 25,
    q: str | None = None,
    faculty_id: UUID | None = None,
    major_id: UUID | None = None,
    degree_level: str | None = None,
    generation: int | None = None,
    student_type: str | None = None,
    foundation_year_status: str | None = None,
    study_shift: str | None = None,
    enrollment_status: str | None = None,
) -> dict[str, Any]:
    filters: list[Any] = [Student.campus_id == campus_id]

    if q:
        normalized_q = unicodedata.normalize("NFC", q.strip())
        if normalized_q:
            pattern = f"%{normalized_q}%"
            filters.append(
                or_(
                    Student.student_code.ilike(pattern),
                    Student.full_name_kh.ilike(pattern),
                    Student.full_name_en.ilike(pattern),
                )
            )

    if faculty_id is not None:
        filters.append(Student.faculty_id == faculty_id)
    if major_id is not None:
        filters.append(Student.major_id == major_id)
    if degree_level is not None:
        filters.append(Student.degree_level == degree_level)
    if generation is not None:
        filters.append(Student.generation == generation)
    if student_type is not None:
        filters.append(Student.student_type == student_type)
    if foundation_year_status is not None:
        filters.append(Student.foundation_year_status == foundation_year_status)
    if study_shift is not None:
        filters.append(Student.study_shift == study_shift)
    if enrollment_status is not None:
        filters.append(Student.enrollment_status == enrollment_status)

    total = int(
        db.scalar(select(func.count(Student.id)).where(*filters)) or 0
    )
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    rows = db.execute(
        select(Student, Faculty, Major, User)
        .join(Faculty, Faculty.id == Student.faculty_id)
        .join(Major, Major.id == Student.major_id)
        .outerjoin(User, User.id == Student.user_id)
        .where(*filters)
        .order_by(Student.created_at.desc(), Student.student_code.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return {
        "items": [
            serialize_student(student, faculty, major, user)
            for student, faculty, major, user in rows
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


def get_student_by_id(
    db: Session,
    *,
    campus_id: UUID,
    student_id: UUID,
) -> dict[str, Any]:
    row = db.execute(
        select(Student, Faculty, Major, User)
        .join(Faculty, Faculty.id == Student.faculty_id)
        .join(Major, Major.id == Student.major_id)
        .outerjoin(User, User.id == Student.user_id)
        .where(
            Student.id == student_id,
            Student.campus_id == campus_id,
        )
    ).first()
    if row is None:
        raise StudentError("student_not_found", "Student profile not found.", 404)
    student, faculty, major, user = row
    return serialize_student(student, faculty, major, user)


def get_student_by_user_id(
    db: Session,
    *,
    campus_id: UUID,
    user_id: UUID,
) -> dict[str, Any]:
    row = db.execute(
        select(Student, Faculty, Major, User)
        .join(Faculty, Faculty.id == Student.faculty_id)
        .join(Major, Major.id == Student.major_id)
        .outerjoin(User, User.id == Student.user_id)
        .where(
            Student.user_id == user_id,
            Student.campus_id == campus_id,
        )
    ).first()
    if row is None:
        raise StudentError(
            "student_profile_not_found",
            "No student profile is linked to this account.",
            404,
        )
    student, faculty, major, user = row
    return serialize_student(student, faculty, major, user)


def generate_next_student_code(
    db: Session,
    *,
    campus_id: UUID,
    degree_level: str,
    admission_date: date | None = None,
) -> str:
    """Atomically allocate the next <DegreePrefix><Year><0001> Student ID for a campus."""
    prefix = DEGREE_LEVEL_PREFIX.get(degree_level)
    if prefix is None:
        raise StudentError("invalid_degree_level", f"Unsupported degree_level '{degree_level}'.", 422)

    registration_year = (
        admission_date.year
        if admission_date is not None
        else datetime.now(PHNOM_PENH_TZ).year
    )
    if registration_year < 1900 or registration_year > 9999:
        raise StudentError(
            "invalid_admission_year",
            "Registration year must be between 1900 and 9999.",
            422,
        )

    year_prefix = f"{prefix}{registration_year:04d}"
    suffix_re = re.compile(rf"^{re.escape(year_prefix)}(\d{{4,}})$")

    while True:
        upsert_stmt = (
            pg_insert(StudentIdSequence)
            .values(
                campus_id=campus_id,
                degree_level=degree_level,
                registration_year=registration_year,
                last_number=1,
            )
            .on_conflict_do_update(
                index_elements=[
                    StudentIdSequence.campus_id,
                    StudentIdSequence.degree_level,
                    StudentIdSequence.registration_year,
                ],
                set_={
                    "last_number": StudentIdSequence.last_number + 1,
                    "updated_at": func.now(),
                },
            )
            .returning(StudentIdSequence.last_number)
        )
        seq_number = int(db.scalar(upsert_stmt) or 1)
        candidate = f"{year_prefix}{seq_number:04d}"

        existing = db.scalar(
            select(Student.id).where(
                Student.campus_id == campus_id,
                Student.student_code == candidate,
            )
        )
        if existing is None:
            return candidate

        # Fast-forward past any pre-existing manual or CSV-imported codes with the same prefix+year
        existing_codes = db.scalars(
            select(Student.student_code).where(
                Student.campus_id == campus_id,
                Student.student_code.like(f"{year_prefix}%"),
            )
        ).all()
        max_existing = seq_number
        for code in existing_codes:
            match = suffix_re.match(code)
            if match:
                max_existing = max(max_existing, int(match.group(1)))

        if max_existing > seq_number:
            sync_stmt = (
                pg_insert(StudentIdSequence)
                .values(
                    campus_id=campus_id,
                    degree_level=degree_level,
                    registration_year=registration_year,
                    last_number=max_existing,
                )
                .on_conflict_do_update(
                    index_elements=[
                        StudentIdSequence.campus_id,
                        StudentIdSequence.degree_level,
                        StudentIdSequence.registration_year,
                    ],
                    set_={
                        "last_number": func.greatest(
                            StudentIdSequence.last_number,
                            max_existing,
                        ),
                        "updated_at": func.now(),
                    },
                )
            )
            db.execute(sync_stmt)


def create_student(
    db: Session,
    *,
    campus_id: UUID,
    actor: User,
    body: CreateStudentRequest,
) -> dict[str, Any]:
    faculty, major = _resolve_faculty_and_major(
        db,
        campus_id=campus_id,
        faculty_id=body.faculty_id,
        major_id=body.major_id,
    )
    linked_user = _resolve_student_user(
        db,
        campus_id=campus_id,
        user_id=body.user_id,
    )

    if body.student_code is not None:
        resolved_code = body.student_code
        duplicate_code = db.scalar(
            select(Student.id).where(
                Student.campus_id == campus_id,
                Student.student_code == resolved_code,
            )
        )
        if duplicate_code is not None:
            raise StudentError(
                "student_code_exists",
                f"Student code '{resolved_code}' already exists in this campus.",
                409,
            )
    else:
        resolved_code = generate_next_student_code(
            db,
            campus_id=campus_id,
            degree_level=body.degree_level,
            admission_date=body.admission_date,
        )

    student = Student(
        campus_id=campus_id,
        user_id=linked_user.id if linked_user is not None else None,
        student_code=resolved_code,
        full_name_kh=body.full_name_kh,
        full_name_en=body.full_name_en,
        gender=body.gender,
        date_of_birth=body.date_of_birth,
        phone=body.phone,
        student_type=body.student_type,
        monastic_title_kh=body.monastic_title_kh,
        monastic_title_en=body.monastic_title_en,
        pagoda_name_kh=body.pagoda_name_kh,
        pagoda_name_en=body.pagoda_name_en,
        pagoda_province=body.pagoda_province,
        address_kh=body.address_kh,
        address_en=body.address_en,
        emergency_contact_name=body.emergency_contact_name,
        emergency_contact_phone=body.emergency_contact_phone,
        faculty_id=faculty.id,
        major_id=major.id,
        degree_level=body.degree_level,
        generation=body.generation,
        study_shift=body.study_shift,
        foundation_year_status=body.foundation_year_status,
        enrollment_status=body.enrollment_status,
        admission_date=body.admission_date,
    )
    db.add(student)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise StudentError(
            "student_conflict",
            "Student code or linked user account already exists.",
            409,
        ) from exc

    audit_service.record(
        db,
        campus_id=campus_id,
        actor_user_id=actor.id,
        actor_role=actor.role,
        action="STUDENT_CREATED",
        entity_type="student",
        entity_id=student.id,
        before_data=None,
        after_data=student_audit_snapshot(student),
    )
    db.commit()

    return serialize_student(student, faculty, major, linked_user)


def update_student(
    db: Session,
    *,
    campus_id: UUID,
    actor: User,
    student_id: UUID,
    body: UpdateStudentRequest,
) -> dict[str, Any]:
    row = db.execute(
        select(Student, Faculty, Major, User)
        .join(Faculty, Faculty.id == Student.faculty_id)
        .join(Major, Major.id == Student.major_id)
        .outerjoin(User, User.id == Student.user_id)
        .where(
            Student.id == student_id,
            Student.campus_id == campus_id,
        )
    ).first()
    if row is None:
        raise StudentError("student_not_found", "Student profile not found.", 404)

    student, faculty, major, linked_user = row
    before_data = student_audit_snapshot(student)
    fields = body.model_fields_set

    new_faculty_id = body.faculty_id if "faculty_id" in fields and body.faculty_id is not None else student.faculty_id
    new_major_id = body.major_id if "major_id" in fields and body.major_id is not None else student.major_id
    if new_faculty_id != student.faculty_id or new_major_id != student.major_id:
        faculty, major = _resolve_faculty_and_major(
            db,
            campus_id=campus_id,
            faculty_id=new_faculty_id,
            major_id=new_major_id,
        )

    if "user_id" in fields:
        linked_user = _resolve_student_user(
            db,
            campus_id=campus_id,
            user_id=body.user_id,
            exclude_student_id=student.id,
        )

    if "student_code" in fields and body.student_code is not None and body.student_code != student.student_code:
        duplicate_code = db.scalar(
            select(Student.id).where(
                Student.campus_id == campus_id,
                Student.student_code == body.student_code,
                Student.id != student.id,
            )
        )
        if duplicate_code is not None:
            raise StudentError(
                "student_code_exists",
                f"Student code '{body.student_code}' already exists in this campus.",
                409,
            )

    # Validate merged monastic requirements before persisting
    effective_student_type = body.student_type if "student_type" in fields and body.student_type is not None else student.student_type
    effective_monastic_title_kh = body.monastic_title_kh if "monastic_title_kh" in fields else student.monastic_title_kh
    effective_monastic_title_en = body.monastic_title_en if "monastic_title_en" in fields else student.monastic_title_en
    effective_pagoda_name_kh = body.pagoda_name_kh if "pagoda_name_kh" in fields else student.pagoda_name_kh
    effective_pagoda_name_en = body.pagoda_name_en if "pagoda_name_en" in fields else student.pagoda_name_en

    try:
        validate_monastic_requirements(
            student_type=effective_student_type,
            monastic_title_kh=effective_monastic_title_kh,
            monastic_title_en=effective_monastic_title_en,
            pagoda_name_kh=effective_pagoda_name_kh,
            pagoda_name_en=effective_pagoda_name_en,
        )
    except ValueError as exc:
        raise StudentError("validation_error", str(exc), 422) from exc

    # Apply field mutations
    if "student_code" in fields and body.student_code is not None:
        student.student_code = body.student_code
    if "user_id" in fields:
        student.user_id = linked_user.id if linked_user is not None else None
    if "full_name_kh" in fields and body.full_name_kh is not None:
        student.full_name_kh = body.full_name_kh
    if "full_name_en" in fields and body.full_name_en is not None:
        student.full_name_en = body.full_name_en
    if "gender" in fields and body.gender is not None:
        student.gender = body.gender
    if "date_of_birth" in fields:
        student.date_of_birth = body.date_of_birth
    if "phone" in fields:
        student.phone = body.phone

    student.student_type = effective_student_type
    student.monastic_title_kh = effective_monastic_title_kh
    student.monastic_title_en = effective_monastic_title_en
    student.pagoda_name_kh = effective_pagoda_name_kh
    student.pagoda_name_en = effective_pagoda_name_en
    if "pagoda_province" in fields:
        student.pagoda_province = body.pagoda_province
    if "address_kh" in fields:
        student.address_kh = body.address_kh
    if "address_en" in fields:
        student.address_en = body.address_en
    if "emergency_contact_name" in fields:
        student.emergency_contact_name = body.emergency_contact_name
    if "emergency_contact_phone" in fields:
        student.emergency_contact_phone = body.emergency_contact_phone

    student.faculty_id = faculty.id
    student.major_id = major.id
    if "degree_level" in fields and body.degree_level is not None:
        student.degree_level = body.degree_level
    if "generation" in fields and body.generation is not None:
        student.generation = body.generation
    if "study_shift" in fields and body.study_shift is not None:
        student.study_shift = body.study_shift
    if "foundation_year_status" in fields and body.foundation_year_status is not None:
        student.foundation_year_status = body.foundation_year_status
    if "enrollment_status" in fields and body.enrollment_status is not None:
        student.enrollment_status = body.enrollment_status
    if "admission_date" in fields:
        student.admission_date = body.admission_date

    student.updated_at = datetime.now(timezone.utc)

    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise StudentError(
            "student_conflict",
            "Student code or linked user account already exists.",
            409,
        ) from exc

    audit_service.record(
        db,
        campus_id=campus_id,
        actor_user_id=actor.id,
        actor_role=actor.role,
        action="STUDENT_UPDATED",
        entity_type="student",
        entity_id=student.id,
        before_data=before_data,
        after_data=student_audit_snapshot(student),
    )
    db.commit()

    return serialize_student(student, faculty, major, linked_user)
