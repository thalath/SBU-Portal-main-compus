"""Unit and integration tests for login rate limiting, JSON request logging, and Gunicorn tuning."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

from app import create_app, get_db_engine
from app.logging_config import JsonLogFormatter
from app.security.rate_limit import (
    SlidingWindowRateLimiter,
    build_login_rate_limit_key,
)
from app.seed import DEFAULT_SEED_PASSWORD


class _FakeClock:
    """Deterministic monotonic clock for sliding-window unit and integration tests."""

    def __init__(self, start: float = 1_000.0) -> None:
        self.now = start

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def test_sliding_window_rate_limiter_enforces_limit_and_resets_after_window() -> None:
    clock = _FakeClock()
    limiter = SlidingWindowRateLimiter(
        max_attempts=3,
        window_seconds=60,
        clock=clock,
    )
    key = build_login_rate_limit_key("203.0.113.10", "Admin@SBU.edu.kh ")
    assert key == "203.0.113.10|admin@sbu.edu.kh"

    d1 = limiter.check_and_record(key)
    assert d1.allowed is True
    assert d1.remaining == 2
    assert d1.retry_after == 0

    clock.advance(10)
    d2 = limiter.check_and_record(key)
    assert d2.allowed is True
    assert d2.remaining == 1

    clock.advance(10)
    d3 = limiter.check_and_record(key)
    assert d3.allowed is True
    assert d3.remaining == 0

    # 4th attempt within 60s window must be blocked with accurate Retry-After (~40s remaining)
    d4 = limiter.check_and_record(key)
    assert d4.allowed is False
    assert d4.remaining == 0
    assert d4.retry_after == 40

    # Different IP or email is isolated and unaffected
    other_ip_key = build_login_rate_limit_key("203.0.113.99", "admin@sbu.edu.kh")
    assert limiter.check_and_record(other_ip_key).allowed is True

    # Advance past first attempt's 60s window (1000 + 60 = 1060; currently at 1020)
    clock.advance(41)
    d5 = limiter.check_and_record(key)
    assert d5.allowed is True
    assert d5.remaining == 0

    # Explicit reset clears bucket immediately
    limiter.reset(key)
    d6 = limiter.check_and_record(key)
    assert d6.allowed is True
    assert d6.remaining == 2


def test_login_endpoint_rate_limit_returns_429_and_recovers_after_window() -> None:
    clock = _FakeClock()
    flask_app = create_app(
        {
            "TESTING": True,
            "LOGIN_RATE_LIMIT_MAX_ATTEMPTS": 3,
            "LOGIN_RATE_LIMIT_WINDOW_SECONDS": 60,
        }
    )
    try:
        flask_app.extensions["login_rate_limiter"] = SlidingWindowRateLimiter(
            max_attempts=3,
            window_seconds=60,
            clock=clock,
        )
        client = flask_app.test_client()
        headers_ip_a = {"X-Forwarded-For": "198.51.100.25"}

        for _ in range(3):
            resp = client.post(
                "/api/v1/auth/login",
                json={"email": "Admin@sbu.edu.kh", "password": "wrong-password"},
                headers=headers_ip_a,
            )
            assert resp.status_code == 401

        # 4th attempt for same IP + normalized email (different casing) returns 429 + Retry-After
        blocked = client.post(
            "/api/v1/auth/login",
            json={"email": "admin@sbu.edu.kh", "password": DEFAULT_SEED_PASSWORD},
            headers=headers_ip_a,
        )
        assert blocked.status_code == 429
        assert "Retry-After" in blocked.headers
        retry_after = int(blocked.headers["Retry-After"])
        assert 1 <= retry_after <= 60
        body = blocked.get_json()
        assert body["error"] == "rate_limit_exceeded"
        assert body["retry_after"] == retry_after

        # Another IP attempting the same email is NOT rate-limited
        other_ip_resp = client.post(
            "/api/v1/auth/login",
            json={"email": "admin@sbu.edu.kh", "password": DEFAULT_SEED_PASSWORD},
            headers={"X-Forwarded-For": "198.51.100.77"},
        )
        assert other_ip_resp.status_code == 200
        assert client.post("/api/v1/auth/logout").status_code == 200

        # Same IP attempting a different email is NOT rate-limited
        other_email_resp = client.post(
            "/api/v1/auth/login",
            json={"email": "instructor@sbu.edu.kh", "password": DEFAULT_SEED_PASSWORD},
            headers=headers_ip_a,
        )
        assert other_email_resp.status_code == 200
        assert client.post("/api/v1/auth/logout").status_code == 200

        # Once the sliding window expires, the original IP + email can log in again
        clock.advance(61)
        recovered = client.post(
            "/api/v1/auth/login",
            json={"email": "admin@sbu.edu.kh", "password": DEFAULT_SEED_PASSWORD},
            headers=headers_ip_a,
        )
        assert recovered.status_code == 200
        assert client.post("/api/v1/auth/logout").status_code == 200
    finally:
        get_db_engine(flask_app).dispose()


def test_json_log_formatter_outputs_valid_utf8_json_with_required_fields() -> None:
    formatter = JsonLogFormatter()
    record = logging.LogRecord(
        name="sbu.api",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="HTTP request completed ពុទ្ធិកសាកលវិទ្យាល័យ",
        args=(),
        exc_info=None,
    )
    record.request_id = "req-12345"
    record.method = "GET"
    record.path = "/api/v1/health"
    record.status = 200
    record.duration_ms = 12.34
    record.actor_role = "ADMIN"
    record.campus_id = "campus-uuid-1"
    record.ip = "203.0.113.5"

    formatted = formatter.format(record)
    # Preserves native Khmer UTF-8 rather than ASCII-escaping it
    assert "ពុទ្ធិកសាកលវិទ្យាល័យ" in formatted

    parsed: dict[str, Any] = json.loads(formatted)
    assert parsed["level"] == "INFO"
    assert parsed["request_id"] == "req-12345"
    assert parsed["method"] == "GET"
    assert parsed["path"] == "/api/v1/health"
    assert parsed["status"] == 200
    assert parsed["duration_ms"] == 12.34
    assert parsed["actor_role"] == "ADMIN"
    assert parsed["campus_id"] == "campus-uuid-1"
    assert parsed["ip"] == "203.0.113.5"
    assert "timestamp" in parsed and parsed["timestamp"].endswith("Z")


class _ListJsonHandler(logging.Handler):
    """In-memory log handler capturing formatted JSON log lines."""

    def __init__(self) -> None:
        super().__init__()
        self.setFormatter(JsonLogFormatter())
        self.lines: list[dict[str, Any]] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.lines.append(json.loads(self.format(record)))


def test_structured_request_logging_captures_actor_campus_status_and_request_id() -> None:
    flask_app = create_app({"TESTING": True})
    api_logger = logging.getLogger("sbu.api")
    capture = _ListJsonHandler()
    api_logger.addHandler(capture)
    try:
        client = flask_app.test_client()

        # Login as admin
        login_resp = client.post(
            "/api/v1/auth/login",
            json={"email": "admin@sbu.edu.kh", "password": DEFAULT_SEED_PASSWORD},
            headers={"X-Forwarded-For": "203.0.113.42", "X-Request-ID": "sbu-req-login"},
        )
        assert login_resp.status_code == 200
        assert login_resp.headers.get("X-Request-ID") == "sbu-req-login"

        # Authenticated request populates actor_role and campus_id in structured JSON log
        me_resp = client.get(
            "/api/v1/auth/me",
            headers={"X-Forwarded-For": "203.0.113.42", "X-Request-ID": "sbu-req-me"},
        )
        assert me_resp.status_code == 200
        assert me_resp.headers.get("X-Request-ID") == "sbu-req-me"

        me_log = next(
            (entry for entry in capture.lines if entry.get("request_id") == "sbu-req-me"),
            None,
        )
        assert me_log is not None
        assert me_log["level"] == "INFO"
        assert me_log["method"] == "GET"
        assert me_log["path"] == "/api/v1/auth/me"
        assert me_log["status"] == 200
        assert isinstance(me_log["duration_ms"], (int, float))
        assert me_log["duration_ms"] >= 0
        assert me_log["actor_role"] == "ADMIN"
        assert me_log["campus_id"] is not None
        assert me_log["ip"] == "203.0.113.42"
        assert "timestamp" in me_log

        # 4xx response logs at WARNING level
        not_found = client.get(
            "/api/v1/does-not-exist",
            headers={"X-Request-ID": "sbu-req-404"},
        )
        assert not_found.status_code == 404
        nf_log = next(
            (entry for entry in capture.lines if entry.get("request_id") == "sbu-req-404"),
            None,
        )
        assert nf_log is not None
        assert nf_log["level"] == "WARNING"
        assert nf_log["status"] == 404

        assert client.post("/api/v1/auth/logout").status_code == 200
    finally:
        api_logger.removeHandler(capture)
        get_db_engine(flask_app).dispose()


def test_entrypoint_contains_tuned_production_gunicorn_flags() -> None:
    entrypoint_path = Path(__file__).resolve().parents[1] / "entrypoint.sh"
    content = entrypoint_path.read_text(encoding="utf-8")
    for required_flag in (
        "--workers",
        "--threads",
        "--timeout",
        "--graceful-timeout",
        "--access-logfile -",
        "--error-logfile -",
    ):
        assert required_flag in content, f"Missing Gunicorn flag in entrypoint.sh: {required_flag}"
