"""Pydantic v2 validation schemas and serializers for Campus Holidays."""

from __future__ import annotations

from datetime import date
from typing import Any, Literal
import unicodedata

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.holiday import Holiday

VALID_HOLIDAY_CATEGORIES = frozenset({"NATIONAL", "BUDDHIST", "INTERNATIONAL"})
HolidayCategory = Literal["NATIONAL", "BUDDHIST", "INTERNATIONAL"]


def _clean_text(value: str) -> str:
    cleaned = unicodedata.normalize("NFC", value.strip())
    if not cleaned:
        raise ValueError("Field must not be blank.")
    return cleaned


class CreateHolidayRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name_kh: str = Field(..., min_length=1, max_length=255)
    name_en: str = Field(..., min_length=1, max_length=255)
    start_date: date
    end_date: date
    category: HolidayCategory

    @field_validator("name_kh", "name_en")
    @classmethod
    def _validate_names(cls, v: str) -> str:
        return _clean_text(v)

    @model_validator(mode="after")
    def _validate_date_range(self) -> CreateHolidayRequest:
        if self.end_date < self.start_date:
            raise ValueError("end_date must be on or after start_date.")
        return self


class UpdateHolidayRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name_kh: str | None = Field(default=None, min_length=1, max_length=255)
    name_en: str | None = Field(default=None, min_length=1, max_length=255)
    start_date: date | None = None
    end_date: date | None = None
    category: HolidayCategory | None = None

    @field_validator("name_kh", "name_en")
    @classmethod
    def _validate_optional_names(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _clean_text(v)

    @model_validator(mode="after")
    def _validate_partial_date_range(self) -> UpdateHolidayRequest:
        if (
            self.start_date is not None
            and self.end_date is not None
            and self.end_date < self.start_date
        ):
            raise ValueError("end_date must be on or after start_date.")
        return self


def serialize_holiday(holiday: Holiday) -> dict[str, Any]:
    return {
        "id": str(holiday.id),
        "campus_id": str(holiday.campus_id),
        "name_kh": holiday.name_kh,
        "name_en": holiday.name_en,
        "start_date": holiday.start_date.isoformat(),
        "end_date": holiday.end_date.isoformat(),
        "category": holiday.category,
        "created_at": holiday.created_at.isoformat(),
    }
