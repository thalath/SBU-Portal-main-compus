"""Structured JSON request and error logging for the SBU Academic Portal API."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import logging
import sys
import time
from typing import Any
from uuid import uuid4

from flask import Flask, Response, g, got_request_exception, request

from app.services.audit_service import get_client_ip

API_LOGGER_NAME = "sbu.api"
_REQUEST_FIELDS = (
    "request_id",
    "method",
    "path",
    "status",
    "duration_ms",
    "actor_role",
    "campus_id",
    "ip",
)


class JsonLogFormatter(logging.Formatter):
    """Render Python LogRecords as single-line UTF-8 JSON objects."""

    def format(self, record: logging.LogRecord) -> str:
        ts = (
            datetime.fromtimestamp(record.created, tz=timezone.utc)
            .isoformat(timespec="milliseconds")
            .replace("+00:00", "Z")
        )
        payload: dict[str, Any] = {
            "timestamp": ts,
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }

        for field in _REQUEST_FIELDS:
            if hasattr(record, field):
                payload[field] = getattr(record, field)

        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)

        return json.dumps(payload, ensure_ascii=False, default=str)


def _resolve_log_level(level_name: str) -> int:
    normalized = (level_name or "INFO").strip().upper()
    return getattr(logging, normalized, logging.INFO)


def _extract_actor_context() -> tuple[str | None, str | None]:
    user = getattr(g, "current_user", None)
    actor_role = getattr(user, "role", None)
    raw_campus_id = getattr(g, "campus_id", None)
    if raw_campus_id is None and user is not None:
        raw_campus_id = getattr(user, "campus_id", None)
    campus_id = str(raw_campus_id) if raw_campus_id is not None else None
    return actor_role, campus_id


def _ensure_json_logger(level_name: str) -> logging.Logger:
    logger = logging.getLogger(API_LOGGER_NAME)
    logger.setLevel(_resolve_log_level(level_name))
    logger.propagate = False

    has_json_stream = any(
        getattr(handler, "_sbu_json_handler", False) for handler in logger.handlers
    )
    if not has_json_stream:
        handler = logging.StreamHandler(stream=sys.stdout)
        handler.setFormatter(JsonLogFormatter())
        setattr(handler, "_sbu_json_handler", True)
        logger.addHandler(handler)

    return logger


def configure_logging(app: Flask) -> logging.Logger:
    """Attach structured JSON request and error logging hooks to the Flask app."""
    logger = _ensure_json_logger(str(app.config.get("LOG_LEVEL", "INFO")))

    @app.before_request
    def _start_request_timer() -> None:
        g.request_start_time = time.perf_counter()
        incoming_id = request.headers.get("X-Request-ID", "").strip()[:64]
        g.request_id = incoming_id or uuid4().hex

    @app.after_request
    def _log_request_completed(response: Response) -> Response:
        start = getattr(g, "request_start_time", None)
        duration_ms = (
            round((time.perf_counter() - start) * 1000.0, 2)
            if isinstance(start, (int, float))
            else 0.0
        )
        request_id = getattr(g, "request_id", None) or uuid4().hex
        response.headers.setdefault("X-Request-ID", request_id)

        actor_role, campus_id = _extract_actor_context()
        status_code = response.status_code
        if status_code >= 500:
            log_level = logging.ERROR
        elif status_code >= 400:
            log_level = logging.WARNING
        else:
            log_level = logging.INFO

        logger.log(
            log_level,
            "HTTP request completed",
            extra={
                "request_id": request_id,
                "method": request.method,
                "path": request.path,
                "status": status_code,
                "duration_ms": duration_ms,
                "actor_role": actor_role,
                "campus_id": campus_id,
                "ip": get_client_ip(),
            },
        )
        return response

    def _log_request_exception(
        sender: Flask,
        exception: BaseException,
        **_extra: Any,
    ) -> None:
        if sender is not app:
            return
        start = getattr(g, "request_start_time", None)
        duration_ms = (
            round((time.perf_counter() - start) * 1000.0, 2)
            if isinstance(start, (int, float))
            else 0.0
        )
        request_id = getattr(g, "request_id", None) or uuid4().hex
        actor_role, campus_id = _extract_actor_context()
        logger.error(
            "Unhandled request exception: %s",
            exception,
            exc_info=(type(exception), exception, exception.__traceback__),
            extra={
                "request_id": request_id,
                "method": request.method,
                "path": request.path,
                "status": 500,
                "duration_ms": duration_ms,
                "actor_role": actor_role,
                "campus_id": campus_id,
                "ip": get_client_ip(),
            },
        )

    got_request_exception.connect(_log_request_exception, app)
    app.extensions["api_logger"] = logger
    app.extensions["_log_exception_receiver"] = _log_request_exception
    return logger
