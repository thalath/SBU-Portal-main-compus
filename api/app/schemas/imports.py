"""Pydantic v2 validation schemas and serializers for CSV Bulk Import jobs."""

from __future__ import annotations

from datetime import timedelta
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

from app.models.csv_import import CsvImportJob

VALID_IMPORT_TYPES = frozenset({"STUDENTS", "COURSES", "ENROLLMENTS"})
VALID_COMMIT_MODES = frozenset({"ALL_OR_NOTHING", "VALID_ONLY"})
IMPORT_JOB_TTL = timedelta(hours=24)


class CommitImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["ALL_OR_NOTHING", "VALID_ONLY"] = "ALL_OR_NOTHING"


def make_row_error(
    row_number: int,
    field: str,
    error_message_en: str,
    error_message_kh: str,
) -> dict[str, Any]:
    return {
        "row_number": row_number,
        "field": field,
        "error_message_en": error_message_en,
        "error_message_kh": error_message_kh,
    }


def serialize_import_job_summary(job: CsvImportJob) -> dict[str, Any]:
    expires_at = job.created_at + IMPORT_JOB_TTL
    return {
        "id": str(job.id),
        "campus_id": str(job.campus_id),
        "actor_user_id": str(job.actor_user_id) if job.actor_user_id else None,
        "import_type": job.import_type,
        "status": job.status,
        "total_rows": job.total_rows,
        "valid_rows": job.valid_rows,
        "error_rows": job.error_rows,
        "created_at": job.created_at.isoformat(),
        "committed_at": job.committed_at.isoformat() if job.committed_at else None,
        "expires_at": expires_at.isoformat(),
    }


def serialize_import_job_detail(job: CsvImportJob) -> dict[str, Any]:
    summary = serialize_import_job_summary(job)
    summary["errors"] = list(job.errors_payload or [])
    return summary
