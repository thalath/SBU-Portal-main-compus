"""Bilingual PDF unofficial transcript download endpoints."""

from __future__ import annotations

import re
from uuid import UUID

from flask import Blueprint, Response, jsonify

from app import get_db_session
from app.security.rbac import get_current_campus_id, get_current_user, require_role
from app.services.grading_service import GradingError
from app.services.transcript_service import render_unofficial_transcript_pdf

transcripts_bp = Blueprint("transcripts", __name__, url_prefix="/api/v1")

_SAFE_CODE_RE = re.compile(r"[^A-Za-z0-9_-]+")


@transcripts_bp.errorhandler(GradingError)
def _handle_transcript_error(exc: GradingError) -> tuple[Response, int]:
    return jsonify({"error": exc.code, "message": exc.message}), exc.status_code


def _pdf_response(pdf_bytes: bytes, student_code: str) -> Response:
    safe_code = _SAFE_CODE_RE.sub("-", student_code).strip("-") or "student"
    filename = f"sbu-transcript-{safe_code}.pdf"
    return Response(
        pdf_bytes,
        status=200,
        mimetype="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@transcripts_bp.get("/student/me/transcript.pdf")
@require_role("STUDENT")
def download_my_transcript() -> Response:
    db = get_db_session()
    pdf_bytes, student_code = render_unofficial_transcript_pdf(
        db,
        campus_id=get_current_campus_id(),
        user_id=get_current_user().id,
    )
    return _pdf_response(pdf_bytes, student_code)


@transcripts_bp.get("/students/<student_id>/transcript.pdf")
@require_role("ADMIN")
def download_student_transcript(student_id: str) -> Response:
    try:
        parsed_id = UUID(student_id)
    except ValueError as exc:
        raise GradingError("student_not_found", "Student profile not found.", 404) from exc

    db = get_db_session()
    pdf_bytes, student_code = render_unofficial_transcript_pdf(
        db,
        campus_id=get_current_campus_id(),
        student_id=parsed_id,
    )
    return _pdf_response(pdf_bytes, student_code)
