"""Integration & WeasyPrint smoke tests for bilingual Khmer/English PDF unofficial transcripts."""

from __future__ import annotations

import time
import uuid

from flask import Flask
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.academic import Course, Section, Semester
from app.models.grading import Enrollment, Grade
from app.models.student import Student
from app.seed import DEFAULT_SEED_PASSWORD
from app.services.transcript_service import (
    build_transcript_context,
    render_unofficial_transcript_html,
)


def _login_client(app: Flask, email: str, password: str = DEFAULT_SEED_PASSWORD):
    client = app.test_client()
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    return client


def test_transcript_pdf_rbac_and_weasyprint_smoke_under_3_seconds(app: Flask) -> None:
    engine = get_db_engine(app)
    with Session(engine) as session:
        monk = session.scalar(select(Student).where(Student.student_code == "SBU-2025-0001"))
        lay = session.scalar(select(Student).where(Student.student_code == "SBU-2025-0002"))
        assert monk is not None and lay is not None
        monk_id = str(monk.id)
        lay_id = str(lay.id)

    # 1. Unauthenticated -> 401
    anon = app.test_client()
    assert anon.get("/api/v1/student/me/transcript.pdf").status_code == 401
    assert anon.get(f"/api/v1/students/{monk_id}/transcript.pdf").status_code == 401

    # 2. INSTRUCTOR -> 403 on both transcript endpoints
    instructor_client = _login_client(app, "instructor@sbu.edu.kh")
    try:
        assert instructor_client.get("/api/v1/student/me/transcript.pdf").status_code == 403
        assert instructor_client.get(f"/api/v1/students/{monk_id}/transcript.pdf").status_code == 403
    finally:
        instructor_client.post("/api/v1/auth/logout")

    # 3. STUDENT -> 200 on own transcript (< 3s, valid %PDF-), 403 on admin student route
    student_client = _login_client(app, "student@sbu.edu.kh")
    try:
        assert student_client.get(f"/api/v1/students/{lay_id}/transcript.pdf").status_code == 403

        started = time.perf_counter()
        resp = student_client.get("/api/v1/student/me/transcript.pdf")
        elapsed = time.perf_counter() - started

        assert resp.status_code == 200
        assert resp.mimetype == "application/pdf"
        disposition = resp.headers.get("Content-Disposition", "")
        assert "sbu-transcript-SBU-2025-0001.pdf" in disposition
        assert resp.data.startswith(b"%PDF-")
        assert len(resp.data) > 5_000
        assert elapsed < 3.0, f"PDF render exceeded 3s budget: {elapsed:.2f}s"
    finally:
        student_client.post("/api/v1/auth/logout")

    # 4. ADMIN -> 200 for any campus student (Lay student), 404 for unknown UUID
    admin_client = _login_client(app, "admin@sbu.edu.kh")
    try:
        lay_resp = admin_client.get(f"/api/v1/students/{lay_id}/transcript.pdf")
        assert lay_resp.status_code == 200
        assert lay_resp.mimetype == "application/pdf"
        assert "sbu-transcript-SBU-2025-0002.pdf" in lay_resp.headers.get(
            "Content-Disposition", ""
        )
        assert lay_resp.data.startswith(b"%PDF-")

        missing_resp = admin_client.get(f"/api/v1/students/{uuid.uuid4()}/transcript.pdf")
        assert missing_resp.status_code == 404
    finally:
        admin_client.post("/api/v1/auth/logout")


def test_transcript_html_bilingual_content_and_post_lock_override_reflection(app: Flask) -> None:
    engine = get_db_engine(app)
    with Session(engine) as session:
        monk = session.scalar(select(Student).where(Student.student_code == "SBU-2025-0001"))
        lay = session.scalar(select(Student).where(Student.student_code == "SBU-2025-0002"))
        assert monk is not None and lay is not None

        monk_ctx = build_transcript_context(
            session,
            campus_id=monk.campus_id,
            student_id=monk.id,
        )
        lay_ctx = build_transcript_context(
            session,
            campus_id=lay.campus_id,
            student_id=lay.id,
        )

        # Find Monk's Term 2 PHIL-101 published grade (B+) for override reflection check
        phil_t2_grade = session.scalar(
            select(Grade)
            .join(Enrollment, Enrollment.id == Grade.enrollment_id)
            .join(Section, Section.id == Enrollment.section_id)
            .join(Course, Course.id == Section.course_id)
            .join(Semester, Semester.id == Section.semester_id)
            .where(
                Enrollment.student_id == monk.id,
                Course.course_code == "PHIL-101",
                Semester.term_number == 2,
            )
        )
        assert phil_t2_grade is not None
        phil_t2_grade_id = str(phil_t2_grade.id)
        monk_id = monk.id
        monk_campus_id = monk.campus_id

    with app.app_context():
        monk_html = render_unofficial_transcript_html(monk_ctx)
        lay_html = render_unofficial_transcript_html(lay_ctx)

    # Bilingual institutional header, watermark, UTC+7 timestamp
    assert "ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ" in monk_html
    assert "Preah Sīhanouk Rāja Buddhist University" in monk_html
    assert "UNOFFICIAL TRANSCRIPT" in monk_html
    assert "ព្រឹត្តិបត្រពិន្ទុក្រៅផ្លូវការ" in monk_html
    assert "UTC+7" in monk_html

    # Monastic attributes appear for MONK_NOVICE and are omitted for LAY
    assert "ព្រះភិក្ខុ" in monk_html
    assert "វត្តឧណ្ណាលោម" in monk_html
    assert "Wat Ounalom" in monk_html
    assert "Wat Ounalom" not in lay_html

    # Retake tag & baseline Cumulative GPA (3.50), unpublished IT-101 excluded
    assert "Retake / Replaced" in monk_html
    assert "3.50" in monk_html
    assert "IT-101" not in monk_html

    # Post-lock override updates transcript GPA immediately (B+ 3.3 -> A 4.0 => Cum GPA 3.85)
    admin_client = _login_client(app, "admin@sbu.edu.kh")
    try:
        override_resp = admin_client.post(
            f"/api/v1/grades/{phil_t2_grade_id}/override",
            json={
                "letter_grade": "A",
                "reason": "Transcript verification override test",
            },
        )
        assert override_resp.status_code == 200

        with Session(engine) as session:
            updated_ctx = build_transcript_context(
                session,
                campus_id=monk_campus_id,
                student_id=monk_id,
            )
        with app.app_context():
            updated_html = render_unofficial_transcript_html(updated_ctx)

        assert "3.85" in updated_html
    finally:
        # Restore original seeded grade B+ via audited override so seed baseline stays 3.50
        admin_client.post(
            f"/api/v1/grades/{phil_t2_grade_id}/override",
            json={
                "letter_grade": "B+",
                "reason": "Restore seeded grade after transcript test",
            },
        )
        admin_client.post("/api/v1/auth/logout")
