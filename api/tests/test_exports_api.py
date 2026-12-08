"""Integration, UTF-8 BOM, formula-escaping, and RBAC tests for /api/v1/exports/*."""

from __future__ import annotations

import csv
from datetime import time
import io
import uuid

from flask import Flask
from flask.testing import FlaskClient
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.academic import Course, Faculty, Major, Section, Semester
from app.models.campus import Campus
from app.models.student import Student
from app.models.user import User
from app.seed import DEFAULT_SEED_PASSWORD
from app.services.csv_utils import UTF8_BOM


def _login(client: FlaskClient, email: str) -> None:
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": DEFAULT_SEED_PASSWORD},
    )
    assert res.status_code == 200, res.get_json()


def _parse_bom_csv(raw_bytes: bytes) -> tuple[list[str], list[dict[str, str]]]:
    assert raw_bytes.startswith(UTF8_BOM), "Exported CSV must begin with UTF-8 BOM."
    decoded = raw_bytes.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(decoded))
    assert reader.fieldnames is not None
    return list(reader.fieldnames), list(reader)


def test_exports_rbac_and_unassigned_instructor_protection(app: Flask) -> None:
    engine = get_db_engine(app)
    extra_section_id: uuid.UUID | None = None

    try:
        with Session(engine) as session:
            campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            active_sem = session.scalar(
                select(Semester).where(
                    Semester.campus_id == campus.id,
                    Semester.status == "ACTIVE",
                )
            )
            course = session.scalar(
                select(Course).where(
                    Course.campus_id == campus.id,
                    Course.course_code == "IT-101",
                )
            )
            assigned_section = session.scalar(
                select(Section).where(
                    Section.campus_id == campus.id,
                    Section.semester_id == active_sem.id,
                    Section.course_id == course.id,
                    Section.section_code == "SEC-01",
                )
            )
            assert campus and active_sem and course and assigned_section
            assigned_section_id = str(assigned_section.id)

            # Create an unassigned section (instructor_id=None)
            unassigned = Section(
                campus_id=campus.id,
                semester_id=active_sem.id,
                course_id=course.id,
                instructor_id=None,
                section_code="SEC-UNASS",
                shift="AFTERNOON",
                days_of_week=["MON", "WED"],
                start_time=time(13, 30),
                end_time=time(15, 0),
                room="B-105",
                max_capacity=30,
                grade_status="DRAFT",
            )
            session.add(unassigned)
            session.flush()
            extra_section_id = unassigned.id
            unassigned_id = str(unassigned.id)
            session.commit()

        # Unauthenticated -> 401
        unauth = app.test_client()
        assert unauth.get("/api/v1/exports/students.csv").status_code == 401
        assert (
            unauth.get(
                f"/api/v1/exports/sections/{assigned_section_id}/roster.csv"
            ).status_code
            == 401
        )
        assert (
            unauth.get(
                f"/api/v1/exports/sections/{assigned_section_id}/grades.csv"
            ).status_code
            == 401
        )

        # Student -> 403 on all exports
        student = app.test_client()
        _login(student, "student@sbu.edu.kh")
        assert student.get("/api/v1/exports/students.csv").status_code == 403
        assert (
            student.get(
                f"/api/v1/exports/sections/{assigned_section_id}/roster.csv"
            ).status_code
            == 403
        )
        assert (
            student.get(
                f"/api/v1/exports/sections/{assigned_section_id}/grades.csv"
            ).status_code
            == 403
        )

        # Instructor -> 403 on students.csv and unassigned section; 200 on assigned section
        instructor = app.test_client()
        _login(instructor, "instructor@sbu.edu.kh")
        assert instructor.get("/api/v1/exports/students.csv").status_code == 403
        assert (
            instructor.get(
                f"/api/v1/exports/sections/{unassigned_id}/roster.csv"
            ).status_code
            == 403
        )
        assert (
            instructor.get(
                f"/api/v1/exports/sections/{unassigned_id}/grades.csv"
            ).status_code
            == 403
        )

        roster_res = instructor.get(
            f"/api/v1/exports/sections/{assigned_section_id}/roster.csv"
        )
        assert roster_res.status_code == 200
        assert "text/csv" in roster_res.content_type
        _, roster_rows = _parse_bom_csv(roster_res.data)
        assert len(roster_rows) >= 2
        assert any(r["full_name_kh"] == "ភិក្ខុ សុវណ្ណ វឌ្ឍនា" for r in roster_rows)

        grades_res = instructor.get(
            f"/api/v1/exports/sections/{assigned_section_id}/grades.csv"
        )
        assert grades_res.status_code == 200
        _, grade_rows = _parse_bom_csv(grades_res.data)
        assert len(grade_rows) >= 2
        assert any(r["student_code"] == "SBU-2025-0001" for r in grade_rows)
    finally:
        if extra_section_id is not None:
            with Session(engine) as session:
                session.execute(
                    delete(Section).where(Section.id == extra_section_id)
                )
                session.commit()


def test_students_csv_export_filters_khmer_and_formula_escaping(app: Flask) -> None:
    engine = get_db_engine(app)
    created_student_id: uuid.UUID | None = None

    try:
        with Session(engine) as session:
            campus = session.scalar(select(Campus).where(Campus.code == "PP-MAIN"))
            faculty = session.scalar(
                select(Faculty).where(
                    Faculty.campus_id == campus.id,
                    Faculty.code == "FEIT",
                )
            )
            major = session.scalar(
                select(Major).where(
                    Major.campus_id == campus.id,
                    Major.code == "IT",
                )
            )
            assert campus and faculty and major

            # Insert a student with formula-injection payloads in text fields
            stu = Student(
                campus_id=campus.id,
                student_code="SBU-EXP-999",
                full_name_kh="=HYPERLINK(\"http://evil.test\",\"ភិក្ខុ សាកល្បង\")",
                full_name_en="+CMD|' /C calc'!A0",
                gender="MALE",
                phone="-012345678",
                student_type="LAY",
                address_en="@SUM(A1:A5)",
                faculty_id=faculty.id,
                major_id=major.id,
                degree_level="BACHELOR",
                generation=21,
                study_shift="AFTERNOON",
                foundation_year_status="IN_PROGRESS",
                enrollment_status="ACTIVE",
            )
            session.add(stu)
            session.flush()
            created_student_id = stu.id
            session.commit()

        admin = app.test_client()
        _login(admin, "admin@sbu.edu.kh")

        # Filtered export matching only our test student
        res = admin.get(
            "/api/v1/exports/students.csv?q=SBU-EXP-999&student_type=LAY&study_shift=AFTERNOON"
        )
        assert res.status_code == 200
        assert "attachment;" in res.headers.get("Content-Disposition", "")
        headers, rows = _parse_bom_csv(res.data)
        assert "student_code" in headers
        assert "full_name_kh" in headers
        assert len(rows) == 1

        row = rows[0]
        assert row["student_code"] == "SBU-EXP-999"
        # Formula prefixes must be escaped with leading single quote
        assert row["full_name_kh"].startswith("'=")
        assert "ភិក្ខុ សាកល្បង" in row["full_name_kh"]
        assert row["full_name_en"].startswith("'+")
        assert row["phone"].startswith("'-")
        assert row["address_en"].startswith("'@")

        # Invalid filter enum -> 422
        assert (
            admin.get("/api/v1/exports/students.csv?study_shift=NIGHT").status_code
            == 422
        )

        # Admin can also export published section grades CSV
        with Session(engine) as session:
            pub_sec = session.scalar(
                select(Section).where(Section.grade_status == "PUBLISHED_LOCKED")
            )
            assert pub_sec is not None
            pub_sec_id = str(pub_sec.id)

        pub_res = admin.get(f"/api/v1/exports/sections/{pub_sec_id}/grades.csv")
        assert pub_res.status_code == 200
        _, pub_rows = _parse_bom_csv(pub_res.data)
        assert len(pub_rows) >= 1
        assert pub_rows[0]["section_grade_status"] == "PUBLISHED_LOCKED"
        assert pub_rows[0]["is_published"] == "true"
    finally:
        if created_student_id is not None:
            with Session(engine) as session:
                session.execute(
                    delete(Student).where(Student.id == created_student_id)
                )
                session.commit()
