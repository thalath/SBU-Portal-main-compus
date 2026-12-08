"""Flask application factory and SQLAlchemy 2.x setup."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from flask import Flask, current_app, g
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import Config


class Base(DeclarativeBase):
    """Shared SQLAlchemy 2.x declarative base for all ORM models."""


def get_db_engine(app: Flask | None = None) -> Engine:
    """Return the SQLAlchemy Engine bound to the given (or current) Flask app."""
    target_app = app or current_app
    return target_app.extensions["db_engine"]


def get_db_session() -> Session:
    """Return a request-scoped SQLAlchemy Session, creating it on first use."""
    if "db_session" not in g:
        session_factory: sessionmaker[Session] = current_app.extensions["db_session_factory"]
        g.db_session = session_factory()
    return g.db_session


def create_app(test_config: Mapping[str, Any] | None = None) -> Flask:
    """Create and configure the SBU Academic Portal Flask application."""
    app = Flask(__name__)

    config = Config.from_env()
    app.config.from_mapping(
        DATABASE_URL=config.DATABASE_URL,
        FLASK_ENV=config.FLASK_ENV,
        PORT=config.PORT,
        JWT_SECRET_KEY=config.JWT_SECRET_KEY,
        COOKIE_SECURE=config.COOKIE_SECURE,
        ACCESS_TOKEN_TTL_MINUTES=config.ACCESS_TOKEN_TTL_MINUTES,
        REFRESH_TOKEN_TTL_DAYS=config.REFRESH_TOKEN_TTL_DAYS,
        LOGIN_RATE_LIMIT_ENABLED=config.LOGIN_RATE_LIMIT_ENABLED,
        LOGIN_RATE_LIMIT_MAX_ATTEMPTS=config.LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
        LOGIN_RATE_LIMIT_WINDOW_SECONDS=config.LOGIN_RATE_LIMIT_WINDOW_SECONDS,
        LOG_LEVEL=config.LOG_LEVEL,
        SQLALCHEMY_ECHO=config.SQLALCHEMY_ECHO,
        TESTING=config.TESTING,
    )
    if test_config is not None:
        app.config.from_mapping(test_config)

    # Preserve native Khmer UTF-8 characters in JSON responses.
    app.json.ensure_ascii = False

    from app.logging_config import configure_logging
    from app.security.rate_limit import SlidingWindowRateLimiter

    configure_logging(app)
    app.extensions["login_rate_limiter"] = SlidingWindowRateLimiter(
        max_attempts=int(app.config["LOGIN_RATE_LIMIT_MAX_ATTEMPTS"]),
        window_seconds=int(app.config["LOGIN_RATE_LIMIT_WINDOW_SECONDS"]),
    )

    engine = create_engine(
        app.config["DATABASE_URL"],
        pool_pre_ping=True,
        echo=bool(app.config.get("SQLALCHEMY_ECHO", False)),
    )
    session_factory = sessionmaker(
        bind=engine,
        autoflush=False,
        expire_on_commit=False,
    )

    app.extensions["db_engine"] = engine
    app.extensions["db_session_factory"] = session_factory

    @app.teardown_appcontext
    def close_db_session(_exc: BaseException | None) -> None:
        session: Session | None = g.pop("db_session", None)
        if session is not None:
            session.close()

    from app.blueprints.academic import academic_bp
    from app.blueprints.admin_users import admin_users_bp
    from app.blueprints.audit_logs import audit_logs_bp
    from app.blueprints.auth import auth_bp
    from app.blueprints.enrollments import enrollments_bp
    from app.blueprints.exports import exports_bp
    from app.blueprints.grading import grading_bp
    from app.blueprints.health import health_bp
    from app.blueprints.holidays import holidays_bp
    from app.blueprints.imports import imports_bp
    from app.blueprints.schedules import schedules_bp
    from app.blueprints.students import students_bp
    from app.blueprints.transcripts import transcripts_bp

    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(admin_users_bp)
    app.register_blueprint(audit_logs_bp)
    app.register_blueprint(academic_bp)
    app.register_blueprint(students_bp)
    app.register_blueprint(enrollments_bp)
    app.register_blueprint(holidays_bp)
    app.register_blueprint(schedules_bp)
    app.register_blueprint(exports_bp)
    app.register_blueprint(imports_bp)
    app.register_blueprint(grading_bp)
    app.register_blueprint(transcripts_bp)

    return app
