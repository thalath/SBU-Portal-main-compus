"""ADMIN-only CSV bulk import HTTP API endpoints (/api/v1/imports/*)."""

from __future__ import annotations

from uuid import UUID

from flask import Blueprint, Response, jsonify, request
from pydantic import ValidationError

from app import get_db_session
from app.schemas.auth import format_validation_error
from app.schemas.imports import CommitImportRequest
from app.security.rbac import get_current_campus_id, get_current_user, require_role
from app.services import import_service
from app.services.csv_utils import CsvParseError, build_import_template
from app.services.import_service import CsvImportError

imports_bp = Blueprint("imports", __name__, url_prefix="/api/v1/imports")


@imports_bp.errorhandler(CsvImportError)
def _handle_csv_import_error(exc: CsvImportError) -> tuple[Response, int]:
    get_db_session().rollback()
    return jsonify({"error": exc.code, "message": exc.message}), exc.status_code


@imports_bp.errorhandler(CsvParseError)
def _handle_csv_parse_error(exc: CsvParseError) -> tuple[Response, int]:
    get_db_session().rollback()
    return jsonify({"error": exc.code, "message": exc.message}), exc.status_code


def _parse_job_uuid(raw_id: str) -> UUID:
    try:
        return UUID(raw_id)
    except ValueError as exc:
        raise CsvImportError("import_job_not_found", "CSV import job not found.", 404) from exc


@imports_bp.get("/templates/<import_type>")
@require_role("ADMIN")
def download_template(import_type: str) -> Response:
    filename, csv_bytes = build_import_template(import_type)
    return Response(
        csv_bytes,
        status=200,
        mimetype="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@imports_bp.post("/<import_type>/dry-run")
@require_role("ADMIN")
def dry_run_import(import_type: str) -> tuple[Response, int]:
    uploaded = request.files.get("file")
    if uploaded is None:
        return (
            jsonify(
                {
                    "error": "missing_file",
                    "message": "Multipart form field 'file' with a CSV upload is required.",
                }
            ),
            422,
        )

    file_bytes = uploaded.read()
    job = import_service.run_dry_run(
        get_db_session(),
        campus_id=get_current_campus_id(),
        actor=get_current_user(),
        import_type=import_type,
        file_bytes=file_bytes,
    )
    return jsonify({"job": job}), 201


@imports_bp.get("/jobs")
@require_role("ADMIN")
def list_jobs() -> tuple[Response, int]:
    raw_limit = request.args.get("limit", "").strip()
    limit = 25
    if raw_limit:
        try:
            limit = int(raw_limit)
            if limit <= 0 or limit > 100:
                raise ValueError
        except ValueError:
            return (
                jsonify(
                    {
                        "error": "invalid_limit",
                        "message": "limit must be an integer between 1 and 100.",
                    }
                ),
                422,
            )

    items = import_service.list_import_jobs(
        get_db_session(),
        campus_id=get_current_campus_id(),
        limit=limit,
    )
    return jsonify({"items": items, "total": len(items)}), 200


@imports_bp.get("/<job_id>")
@require_role("ADMIN")
def get_job(job_id: str) -> tuple[Response, int]:
    parsed_id = _parse_job_uuid(job_id)
    job = import_service.get_import_job(
        get_db_session(),
        campus_id=get_current_campus_id(),
        job_id=parsed_id,
    )
    return jsonify({"job": job}), 200


@imports_bp.get("/<job_id>/errors.csv")
@require_role("ADMIN")
def download_errors_csv(job_id: str) -> Response:
    parsed_id = _parse_job_uuid(job_id)
    filename, csv_bytes = import_service.render_job_errors_csv(
        get_db_session(),
        campus_id=get_current_campus_id(),
        job_id=parsed_id,
    )
    return Response(
        csv_bytes,
        status=200,
        mimetype="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@imports_bp.post("/<job_id>/commit")
@require_role("ADMIN")
def commit_job(job_id: str) -> tuple[Response, int]:
    parsed_id = _parse_job_uuid(job_id)
    raw_body = request.get_json(silent=True)
    try:
        body = CommitImportRequest.model_validate(
            raw_body if isinstance(raw_body, dict) else {}
        )
    except ValidationError as exc:
        return jsonify(format_validation_error(exc)), 422

    result = import_service.commit_import_job(
        get_db_session(),
        campus_id=get_current_campus_id(),
        actor=get_current_user(),
        job_id=parsed_id,
        mode=body.mode,
    )
    return jsonify(result), 200
