"""Bilingual Khmer/English PDF unofficial transcript rendering service via WeasyPrint."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from flask import render_template
from sqlalchemy import select
from sqlalchemy.orm import Session
import weasyprint

from app.models.academic import Faculty, Major
from app.models.campus import Campus
from app.models.student import Student
from app.services.gpa_service import compute_student_academic_summary
from app.services.grading_service import GradingError

PHNOM_PENH_TZ = timezone(timedelta(hours=7), name="ICT")


def build_transcript_context(
    session: Session,
    *,
    campus_id: UUID,
    student_id: UUID | None = None,
    user_id: UUID | None = None,
    generated_at: datetime | None = None,
) -> dict[str, Any]:
    """Load campus-scoped student, academic catalog, and strictly published GPA summary."""
    stmt = (
        select(Student, Faculty, Major, Campus)
        .join(Faculty, Faculty.id == Student.faculty_id)
        .join(Major, Major.id == Student.major_id)
        .join(Campus, Campus.id == Student.campus_id)
        .where(Student.campus_id == campus_id)
    )
    if student_id is not None:
        stmt = stmt.where(Student.id == student_id)
    elif user_id is not None:
        stmt = stmt.where(Student.user_id == user_id)
    else:
        raise GradingError("student_not_found", "Student profile not found.", 404)

    row = session.execute(stmt).first()
    if row is None:
        raise GradingError("student_not_found", "Student profile not found.", 404)

    student, faculty, major, campus = row[0], row[1], row[2], row[3]
    summary = compute_student_academic_summary(
        session,
        campus_id=campus_id,
        student_id=student.id,
    )

    now_utc = generated_at or datetime.now(timezone.utc)
    now_pp = now_utc.astimezone(PHNOM_PENH_TZ)

    return {
        "campus": campus,
        "student": student,
        "faculty": faculty,
        "major": major,
        "summary": summary.to_dict(),
        "student_code": student.student_code,
        "generated_at_pp": now_pp.strftime("%Y-%m-%d %H:%M UTC+7"),
    }


def render_unofficial_transcript_html(context: dict[str, Any]) -> str:
    """Render the auto-escaped bilingual Khmer/English Jinja2 transcript HTML."""
    return render_template("transcript.html", **context)


def render_unofficial_transcript_pdf(
    session: Session,
    *,
    campus_id: UUID,
    student_id: UUID | None = None,
    user_id: UUID | None = None,
    generated_at: datetime | None = None,
) -> tuple[bytes, str]:
    """Render a bilingual Khmer/English PDF unofficial transcript and return (pdf_bytes, student_code)."""
    context = build_transcript_context(
        session,
        campus_id=campus_id,
        student_id=student_id,
        user_id=user_id,
        generated_at=generated_at,
    )
    html = render_unofficial_transcript_html(context)
    pdf_bytes = weasyprint.HTML(string=html).write_pdf()
    return pdf_bytes, str(context["student_code"])
