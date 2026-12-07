"""Shared pytest fixtures for SBU Academic Portal API integration tests."""

from __future__ import annotations

from collections.abc import Generator
from pathlib import Path
import sys

API_ROOT = Path(__file__).resolve().parents[1]
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

import pytest
from flask import Flask
from flask.testing import FlaskClient

from app import create_app, get_db_engine


@pytest.fixture()
def app() -> Generator[Flask, None, None]:
    flask_app = create_app({"TESTING": True})
    try:
        yield flask_app
    finally:
        get_db_engine(flask_app).dispose()


@pytest.fixture()
def client(app: Flask) -> FlaskClient:
    return app.test_client()
