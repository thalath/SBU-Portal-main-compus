"""Gunicorn WSGI entrypoint for the SBU Academic Portal API."""

from app import create_app

app = create_app()
