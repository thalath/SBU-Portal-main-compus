"""Domain services package."""

from app.services import (
    academic_service,
    audit_service,
    enrollment_service,
    gpa_service,
    grading_service,
    student_service,
    transcript_service,
)

__all__ = [
    "academic_service",
    "audit_service",
    "enrollment_service",
    "gpa_service",
    "grading_service",
    "student_service",
    "transcript_service",
]
