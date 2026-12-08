"""Pydantic validation schemas for grading workflow and post-lock overrides."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

LetterGrade = Literal[
    "A",
    "A-",
    "B+",
    "B",
    "B-",
    "C+",
    "C",
    "C-",
    "D+",
    "D",
    "F",
    "W",
    "I",
]


class GradeEntryInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enrollment_id: UUID
    letter_grade: LetterGrade


class BulkDraftGradesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    grades: list[GradeEntryInput] = Field(..., min_length=1, max_length=500)

    @field_validator("grades")
    @classmethod
    def reject_duplicate_enrollments(cls, entries: list[GradeEntryInput]) -> list[GradeEntryInput]:
        seen: set[UUID] = set()
        for entry in entries:
            if entry.enrollment_id in seen:
                raise ValueError(f"Duplicate enrollment_id in payload: {entry.enrollment_id}")
            seen.add(entry.enrollment_id)
        return entries


class ReturnGradesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    comment: str | None = Field(default=None, max_length=500)

    @field_validator("comment")
    @classmethod
    def clean_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class GradeOverrideRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    letter_grade: LetterGrade
    reason: str = Field(..., min_length=5, max_length=500)

    @field_validator("reason")
    @classmethod
    def require_meaningful_reason(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Override reason must be at least 5 characters.")
        return cleaned
