"""Holiday-aware Mon–Sat schedule API endpoints for Instructors and Students."""

from __future__ import annotations

from datetime import date
from uuid import UUID

from flask import Blueprint, Response, jsonify, request

from app import get_db_session
from app.security.rbac import get_current_campus_id, get_current_user, require_role
from app.services import schedule_service
from app.services.schedule_service import ScheduleError

schedules_bp = Blueprint("schedules", __name__, url_prefix="/api/v1")


@schedules_bp.errorhandler(ScheduleError)
def _handle_schedule_error(exc: ScheduleError) -> tuple[Response, int]:
    get_db_session().rollback()
    return jsonify({"error": exc.code, "message": exc.message}), exc.status_code


def _parse_schedule_query_params() -> tuple[date | None, UUID | None]:
    raw_date = request.args.get("date")
    parsed_date: date | None = None
    if raw_date is not None and raw_date.strip():
        try:
            parsed_date = date.fromisoformat(raw_date.strip())
        except ValueError as exc:
            raise ScheduleError(
                "invalid_date",
                "Query parameter 'date' must be an ISO date (YYYY-MM-DD).",
                422,
            ) from exc

    raw_semester = request.args.get("semester_id")
    parsed_semester: UUID | None = None
    if raw_semester is not None and raw_semester.strip():
        try:
            parsed_semester = UUID(raw_semester.strip())
        except ValueError as exc:
            raise ScheduleError(
                "invalid_semester_id",
                "Query parameter 'semester_id' must be a valid UUID.",
                422,
            ) from exc

    return parsed_date, parsed_semester


@schedules_bp.get("/instructor/me/schedule")
@require_role("INSTRUCTOR")
def instructor_schedule() -> tuple[Response, int]:
    target_date, semester_id = _parse_schedule_query_params()
    payload = schedule_service.get_instructor_schedule(
        get_db_session(),
        campus_id=get_current_campus_id(),
        instructor=get_current_user(),
        target_date=target_date,
        semester_id=semester_id,
    )
    return jsonify(payload), 200


@schedules_bp.get("/student/me/schedule")
@require_role("STUDENT")
def student_schedule() -> tuple[Response, int]:
    target_date, semester_id = _parse_schedule_query_params()
    payload = schedule_service.get_student_schedule(
        get_db_session(),
        campus_id=get_current_campus_id(),
        user=get_current_user(),
        target_date=target_date,
        semester_id=semester_id,
    )
    return jsonify(payload), 200
