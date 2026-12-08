"""Flask HTTP blueprints package."""

from app.blueprints.academic import academic_bp
from app.blueprints.admin_users import admin_users_bp
from app.blueprints.auth import auth_bp
from app.blueprints.enrollments import enrollments_bp
from app.blueprints.grading import grading_bp
from app.blueprints.health import health_bp
from app.blueprints.students import students_bp
from app.blueprints.transcripts import transcripts_bp

__all__ = [
    "academic_bp",
    "admin_users_bp",
    "auth_bp",
    "enrollments_bp",
    "grading_bp",
    "health_bp",
    "students_bp",
    "transcripts_bp",
]
