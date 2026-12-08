"""Campus-scoped Holiday Calendar CRUD and date-range overlap queries."""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.holiday import Holiday
from app.schemas.holidays import (
    VALID_HOLIDAY_CATEGORIES,
    CreateHolidayRequest,
    UpdateHolidayRequest,
    serialize_holiday,
)


class HolidayError(Exception):
    """Domain error raised for Holiday Calendar operations."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def list_holidays(
    db: Session,
    *,
    campus_id: UUID,
    date_from: date | None = None,
    date_to: date | None = None,
    category: str | None = None,
) -> list[dict[str, Any]]:
    """Return campus holidays overlapping [date_from, date_to] and matching category."""
    if date_from is not None and date_to is not None and date_from > date_to:
        raise HolidayError(
            "invalid_date_range",
            "'from' date must be on or before 'to' date.",
            422,
        )

    stmt = select(Holiday).where(Holiday.campus_id == campus_id)

    if date_from is not None:
        stmt = stmt.where(Holiday.end_date >= date_from)
    if date_to is not None:
        stmt = stmt.where(Holiday.start_date <= date_to)
    if category is not None:
        normalized_cat = category.strip().upper()
        if normalized_cat not in VALID_HOLIDAY_CATEGORIES:
            raise HolidayError(
                "invalid_category",
                "category must be one of NATIONAL, BUDDHIST, or INTERNATIONAL.",
                422,
            )
        stmt = stmt.where(Holiday.category == normalized_cat)

    rows = db.scalars(
        stmt.order_by(Holiday.start_date.asc(), Holiday.end_date.asc(), Holiday.name_en.asc())
    ).all()
    return [serialize_holiday(row) for row in rows]


def create_holiday(
    db: Session,
    *,
    campus_id: UUID,
    payload: CreateHolidayRequest,
) -> dict[str, Any]:
    """Create a campus holiday."""
    holiday = Holiday(
        campus_id=campus_id,
        name_kh=payload.name_kh,
        name_en=payload.name_en,
        start_date=payload.start_date,
        end_date=payload.end_date,
        category=payload.category,
    )
    db.add(holiday)
    db.commit()
    db.refresh(holiday)
    return serialize_holiday(holiday)


def update_holiday(
    db: Session,
    *,
    campus_id: UUID,
    holiday_id: UUID,
    payload: UpdateHolidayRequest,
) -> dict[str, Any]:
    """Update an existing campus holiday after validating merged date range."""
    holiday = db.scalar(
        select(Holiday).where(
            Holiday.id == holiday_id,
            Holiday.campus_id == campus_id,
        )
    )
    if holiday is None:
        raise HolidayError("holiday_not_found", "Holiday not found.", 404)

    new_start = payload.start_date if payload.start_date is not None else holiday.start_date
    new_end = payload.end_date if payload.end_date is not None else holiday.end_date
    if new_end < new_start:
        raise HolidayError(
            "invalid_date_range",
            "end_date must be on or after start_date.",
            422,
        )

    if payload.name_kh is not None:
        holiday.name_kh = payload.name_kh
    if payload.name_en is not None:
        holiday.name_en = payload.name_en
    holiday.start_date = new_start
    holiday.end_date = new_end
    if payload.category is not None:
        holiday.category = payload.category

    db.commit()
    db.refresh(holiday)
    return serialize_holiday(holiday)


def delete_holiday(
    db: Session,
    *,
    campus_id: UUID,
    holiday_id: UUID,
) -> dict[str, Any]:
    """Delete an existing campus holiday."""
    holiday = db.scalar(
        select(Holiday).where(
            Holiday.id == holiday_id,
            Holiday.campus_id == campus_id,
        )
    )
    if holiday is None:
        raise HolidayError("holiday_not_found", "Holiday not found.", 404)

    deleted_id = str(holiday.id)
    db.delete(holiday)
    db.commit()
    return {"deleted": True, "id": deleted_id}
