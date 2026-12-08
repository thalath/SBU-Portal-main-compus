"""Campus Holiday Calendar HTTP API endpoints (/api/v1/holidays)."""

from __future__ import annotations

from datetime import date
from uuid import UUID

from flask import Blueprint, Response, jsonify, request
from pydantic import ValidationError

from app import get_db_session
from app.schemas.auth import format_validation_error
from app.schemas.holidays import CreateHolidayRequest, UpdateHolidayRequest
from app.security.rbac import get_current_campus_id, require_auth, require_role
from app.services import holiday_service
from app.services.holiday_service import HolidayError

holidays_bp = Blueprint("holidays", __name__, url_prefix="/api/v1/holidays")


@holidays_bp.errorhandler(HolidayError)
def _handle_holiday_error(exc: HolidayError) -> tuple[Response, int]:
    get_db_session().rollback()
    return jsonify({"error": exc.code, "message": exc.message}), exc.status_code


def _parse_holiday_uuid(raw_id: str) -> UUID:
    try:
        return UUID(raw_id)
    except ValueError as exc:
        raise HolidayError("holiday_not_found", "Holiday not found.", 404) from exc


def _parse_iso_query_date(param_name: str, raw_value: str | None) -> date | None:
    if raw_value is None or not raw_value.strip():
        return None
    try:
        return date.fromisoformat(raw_value.strip())
    except ValueError as exc:
        raise HolidayError(
            "invalid_date",
            f"Query parameter '{param_name}' must be an ISO date (YYYY-MM-DD).",
            422,
        ) from exc


@holidays_bp.get("")
@require_auth
def list_holidays() -> tuple[Response, int]:
    date_from = _parse_iso_query_date("from", request.args.get("from"))
    date_to = _parse_iso_query_date("to", request.args.get("to"))
    raw_category = request.args.get("category")
    category = raw_category.strip() if raw_category and raw_category.strip() else None

    items = holiday_service.list_holidays(
        get_db_session(),
        campus_id=get_current_campus_id(),
        date_from=date_from,
        date_to=date_to,
        category=category,
    )
    return jsonify({"items": items, "total": len(items)}), 200


@holidays_bp.post("")
@require_role("ADMIN")
def create_holiday() -> tuple[Response, int]:
    raw_body = request.get_json(silent=True)
    if not isinstance(raw_body, dict):
        return (
            jsonify(
                {
                    "error": "invalid_json",
                    "message": "Request body must be a JSON object.",
                }
            ),
            422,
        )
    try:
        payload = CreateHolidayRequest.model_validate(raw_body)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    holiday = holiday_service.create_holiday(
        get_db_session(),
        campus_id=get_current_campus_id(),
        payload=payload,
    )
    return jsonify({"holiday": holiday}), 201


@holidays_bp.patch("/<holiday_id>")
@require_role("ADMIN")
def update_holiday(holiday_id: str) -> tuple[Response, int]:
    parsed_id = _parse_holiday_uuid(holiday_id)
    raw_body = request.get_json(silent=True)
    if not isinstance(raw_body, dict):
        return (
            jsonify(
                {
                    "error": "invalid_json",
                    "message": "Request body must be a JSON object.",
                }
            ),
            422,
        )
    try:
        payload = UpdateHolidayRequest.model_validate(raw_body)
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    holiday = holiday_service.update_holiday(
        get_db_session(),
        campus_id=get_current_campus_id(),
        holiday_id=parsed_id,
        payload=payload,
    )
    return jsonify({"holiday": holiday}), 200


@holidays_bp.delete("/<holiday_id>")
@require_role("ADMIN")
def delete_holiday(holiday_id: str) -> tuple[Response, int]:
    parsed_id = _parse_holiday_uuid(holiday_id)
    result = holiday_service.delete_holiday(
        get_db_session(),
        campus_id=get_current_campus_id(),
        holiday_id=parsed_id,
    )
    return jsonify(result), 200
