"""Pydantic validation schemas and serializers for authentication endpoints."""

from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

from app.models.user import User

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def validate_email_value(value: str) -> str:
    cleaned = value.strip().lower()
    if not cleaned or len(cleaned) > 255 or not EMAIL_RE.match(cleaned):
        raise ValueError("Must be a valid email address.")
    return cleaned


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return validate_email_value(value)


class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)

    @model_validator(mode="after")
    def ensure_password_changed(self) -> ChangePasswordRequest:
        if self.new_password == self.current_password:
            raise ValueError("New password must differ from current password.")
        return self


class PreferencesUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    preferred_locale: Literal["en", "km"]


def format_validation_error(exc: ValidationError) -> dict[str, Any]:
    """Return a structured JSON body for Pydantic 422 validation errors."""
    details = [
        {
            "field": ".".join(str(part) for part in err.get("loc", ())),
            "message": err.get("msg", "Invalid value."),
        }
        for err in exc.errors()
    ]
    return {
        "error": "validation_error",
        "message": "Invalid request payload.",
        "details": details,
    }


def serialize_user(user: User) -> dict[str, Any]:
    """Serialize a User ORM record without exposing password_hash."""
    return {
        "id": str(user.id),
        "campus_id": str(user.campus_id),
        "email": user.email,
        "role": user.role,
        "full_name_kh": user.full_name_kh,
        "full_name_en": user.full_name_en,
        "preferred_locale": user.preferred_locale,
        "is_active": user.is_active,
        "must_change_password": user.must_change_password,
        "created_at": user.created_at.isoformat(),
        "updated_at": user.updated_at.isoformat(),
    }
