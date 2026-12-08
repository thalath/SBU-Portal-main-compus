"""Pydantic validation schemas for ADMIN user management endpoints."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.auth import validate_email_value


def _clean_non_empty_text(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Value must not be blank.")
    return cleaned


class CreateUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(..., min_length=3, max_length=255)
    role: Literal["ADMIN", "INSTRUCTOR", "STUDENT"]
    full_name_kh: str = Field(..., min_length=1, max_length=255)
    full_name_en: str = Field(..., min_length=1, max_length=255)
    temporary_password: str = Field(..., min_length=8, max_length=128)
    preferred_locale: Literal["en", "km"] = "km"

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return validate_email_value(value)

    @field_validator("full_name_kh", "full_name_en")
    @classmethod
    def strip_names(cls, value: str) -> str:
        return _clean_non_empty_text(value)


class UpdateUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["ADMIN", "INSTRUCTOR", "STUDENT"] | None = None
    full_name_kh: str | None = Field(default=None, min_length=1, max_length=255)
    full_name_en: str | None = Field(default=None, min_length=1, max_length=255)
    preferred_locale: Literal["en", "km"] | None = None
    is_active: bool | None = None
    temporary_password: str | None = Field(default=None, min_length=8, max_length=128)

    @field_validator("full_name_kh", "full_name_en")
    @classmethod
    def strip_optional_names(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _clean_non_empty_text(value)

    @model_validator(mode="after")
    def require_at_least_one_field(self) -> UpdateUserRequest:
        if all(
            getattr(self, field) is None
            for field in (
                "role",
                "full_name_kh",
                "full_name_en",
                "preferred_locale",
                "is_active",
                "temporary_password",
            )
        ):
            raise ValueError("At least one updatable field must be provided.")
        return self
