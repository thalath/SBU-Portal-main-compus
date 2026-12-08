"""Flask HTTP blueprints package."""

from app.blueprints.admin_users import admin_users_bp
from app.blueprints.auth import auth_bp
from app.blueprints.grading import grading_bp
from app.blueprints.health import health_bp
from app.blueprints.transcripts import transcripts_bp

__all__ = ["admin_users_bp", "auth_bp", "grading_bp", "health_bp", "transcripts_bp"]
