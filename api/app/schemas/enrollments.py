"""Pydantic v2 validation schemas and serializers for Enrollments & Section Rosters."""

from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.models.academic import Course, Faculty, Major, Section, Semester
from app.models.grading import Enrollment
from app.models.student import Student
from app.models.user import User

ONE_DECIMAL = Decimal("0.1")

VALID_ENROLLMENT_FILTER_STATUSES = frozenset(
    {"ENROLLED", "DROPPED", "WITHDRAWN", "COMPLETED"}
)


class CreateEnrollmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    section_id: UUID
    student_id: UUID
    override_capacity: bool = False


class UpdateEnrollmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["ENROLLED", "DROPPED", "WITHDRAWN"]


def enrollment_audit_snapshot(enrollment: Enrollment) -> dict[str, Any]:
    return {
        "section_id": str(enrollment.section_id),
        "student_id": str(enrollment.student_id),
        "status": enrollment.status,
        "enrolled_at": enrollment.enrolled_at.isoformat(),
        "dropped_at": enrollment.dropped_at.isoformat() if enrollment.dropped_at else None,
        "created_by": str(enrollment.created_by) if enrollment.created_by else None,
    }


def serialize_enrollment(
    enrollment: Enrollment,
    student: Student,
    section: Section,
    course: Course,
    semester: Semester,
) -> dict[str, Any]:
    return {
        "id": str(enrollment.id),
        "campus_id": str(enrollment.campus_id),
        "section_id": str(enrollment.section_id),
        "student_id": str(enrollment.student_id),
        "status": enrollment.status,
        "enrolled_at": enrollment.enrolled_at.isoformat(),
        "dropped_at": enrollment.dropped_at.isoformat() if enrollment.dropped_at else None,
        "created_by": str(enrollment.created_by) if enrollment.created_by else None,
        "student": {
            "id": str(student.id),
            "student_code": student.student_code,
            "full_name_kh": student.full_name_kh,
            "full_name_en": student.full_name_en,
            "student_type": student.student_type,
            "monastic_title_kh": student.monastic_title_kh,
            "monastic_title_en": student.monastic_title_en,
            "pagoda_name_kh": student.pagoda_name_kh,
            "pagoda_name_en": student.pagoda_name_en,
            "study_shift": student.study_shift,
            "enrollment_status": student.enrollment_status,
        },
        "section": {
            "id": str(section.id),
            "section_code": section.section_code,
            "shift": section.shift,
            "days_of_week": list(section.days_of_week),
            "start_time": section.start_time.strftime("%H:%M"),
            "end_time": section.end_time.strftime("%H:%M"),
            "room": section.room,
            "max_capacity": section.max_capacity,
            "grade_status": section.grade_status,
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
            },
        },
    }


def serialize_roster_section(
    section: Section,
    course: Course,
    semester: Semester,
    instructor: User | None,
    *,
    enrolled_count: int,
) -> dict[str, Any]:
    return {
        "id": str(section.id),
        "section_code": section.section_code,
        "shift": section.shift,
        "days_of_week": list(section.days_of_week),
        "start_time": section.start_time.strftime("%H:%M"),
        "end_time": section.end_time.strftime("%H:%M"),
        "room": section.room,
        "max_capacity": section.max_capacity,
        "grade_status": section.grade_status,
        "enrolled_count": enrolled_count,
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


def serialize_roster_entry(
    enrollment: Enrollment,
    student: Student,
    faculty: Faculty,
    major: Major,
) -> dict[str, Any]:
    return {
        "enrollment_id": str(enrollment.id),
        "status": enrollment.status,
        "enrolled_at": enrollment.enrolled_at.isoformat(),
        "dropped_at": enrollment.dropped_at.isoformat() if enrollment.dropped_at else None,
        "student": {
            "id": str(student.id),
            "student_code": student.student_code,
            "full_name_kh": student.full_name_kh,
            "full_name_en": student.full_name_en,
            "gender": student.gender,
            "phone": student.phone,
            "student_type": student.student_type,
            "monastic_title_kh": student.monastic_title_kh,
            "monastic_title_en": student.monastic_title_en,
            "pagoda_name_kh": student.pagoda_name_kh,
            "pagoda_name_en": student.pagoda_name_en,
            "pagoda_province": student.pagoda_province,
            "degree_level": student.degree_level,
            "generation": student.generation,
            "study_shift": student.study_shift,
            "foundation_year_status": student.foundation_year_status,
            "enrollment_status": student.enrollment_status,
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
        },
    }
