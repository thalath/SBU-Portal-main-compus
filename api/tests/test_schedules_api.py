"""Integration, RBAC, and holiday-overlap tests for Instructor & Student schedules."""

from __future__ import annotations

from datetime import date, time
import uuid

from flask import Flask
from flask.testing import FlaskClient
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import get_db_engine
from app.models.academic import Course, Section, Semester
from app.models.campus import Campus
from app.models.grading import Enrollment
from app.models.holiday import Holiday
from app.models.student import Student
from app.models.user import User
from app.seed import DEFAULT_SEED_PASSWORD


def _login(client: FlaskClient, email: str) -> None:
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": DEFAULT_SEED_PASSWORD},
    )
    assert res.status_code == 200, res.get_json()


def test_schedules_rbac_and_query_validation(app: Flask) -> None:
    unauth = app.test_client()
    assert unauth.get("/api/v1/instructor/me/schedule").status_code == 401
    assert unauth.get("/api/v1/student/me/schedule").status_code == 401

    admin = app.test_client()
    _login(admin, "admin@sbu.edu.kh")
    assert admin.get("/api/v1/instructor/me/schedule").status_code == 403
    assert admin.get("/api/v1/student/me/schedule").status_code == 403

    instructor = app.test_client()
    _login(instructor, "instructor@sbu.edu.kh")
    assert instructor.get("/api/v1/student/me/schedule").status_code == 403
    assert (
        instructor.get("/api/v1/instructor/me/schedule?date=not-a-date").status_code
        == 422
    )
    assert (
        instructor.get("/api/v1/instructor/me/schedule?semester_id=bad").status_code
        == 422
    )
    assert (
        instructor.get(
            f"/api/v1/instructor/me/schedule?semester_id={uuid.uuid4()}"
        ).status_code
        == 404
    )

    student = app.test_client()
    _login(student, "student@sbu.edu.kh")
    assert student.get("/api/v1/instructor/me/schedule").status_code == 403
    assert student.get("/api/v1/student/me/schedule?date=2026-99-99").status_code == 422


def test_holiday_overlap_and_mon_sat_schedule_rules(app: Flask) -> None:
    instructor = app.test_client()
    _login(instructor, "instructor@sbu.edu.kh")

    student = app.test_client()
    _login(student, "student@sbu.edu.kh")

    # 1. Khmer New Year week: 2026-04-13 (Mon) .. 2026-04-18 (Sat)
    # Seeded Khmer New Year spans Tue 2026-04-14 .. Thu 2026-04-16
    inst_res = instructor.get("/api/v1/instructor/me/schedule?date=2026-04-15")
    assert inst_res.status_code == 200, inst_res.get_json()
    inst_data = inst_res.get_json()

    assert inst_data["week_start"] == "2026-04-13"
    assert inst_data["week_end"] == "2026-04-18"
    assert [d["day"] for d in inst_data["days"]] == [
        "MON",
        "TUE",
        "WED",
        "THU",
        "FRI",
        "SAT",
    ]

    days_by_code = {d["day"]: d for d in inst_data["days"]}
    assert days_by_code["MON"]["is_paused_holiday"] is False
    assert days_by_code["TUE"]["is_paused_holiday"] is True
    assert days_by_code["WED"]["is_paused_holiday"] is True
    assert days_by_code["THU"]["is_paused_holiday"] is True
    assert days_by_code["FRI"]["is_paused_holiday"] is False
    assert days_by_code["SAT"]["is_paused_holiday"] is False

    # Instructor's T2-IT-101 meets TUE/THU/SAT; paused on TUE & THU, active on SAT
    tue_it = [s for s in days_by_code["TUE"]["slots"] if s["course_code"] == "IT-101"]
    sat_it = [s for s in days_by_code["SAT"]["slots"] if s["course_code"] == "IT-101"]
    assert len(tue_it) == 1
    assert tue_it[0]["is_paused_holiday"] is True
    assert any(h["name_en"] == "Khmer New Year" for h in tue_it[0]["holidays"])
    assert len(sat_it) == 1
    assert sat_it[0]["is_paused_holiday"] is False

    # Student's schedule for the same week: enrolled in T2-IT-101 (TUE/THU/SAT)
    stu_res = student.get("/api/v1/student/me/schedule?date=2026-04-15")
    assert stu_res.status_code == 200, stu_res.get_json()
    stu_data = stu_res.get_json()
    assert [d["day"] for d in stu_data["days"]] == [
        "MON",
        "TUE",
        "WED",
        "THU",
        "FRI",
        "SAT",
    ]
    stu_days = {d["day"]: d for d in stu_data["days"]}
    stu_tue_it = [s for s in stu_days["TUE"]["slots"] if s["course_code"] == "IT-101"]
    assert len(stu_tue_it) == 1
    assert stu_tue_it[0]["is_paused_holiday"] is True
    assert stu_tue_it[0]["shift"] in {"MORNING", "AFTERNOON"}
    # Student's COMPLETED T2-PHIL-101 is not ENROLLED, so excluded from active schedule
    assert all(s["course_code"] != "PHIL-101" for s in stu_days["MON"]["slots"])

    # 2. Visak Bochea week: 2026-04-27 (Mon) .. 2026-05-02 (Sat); Visak Bochea is Fri 2026-05-01
    visak_res = instructor.get("/api/v1/instructor/me/schedule?date=2026-05-01")
    assert visak_res.status_code == 200
    visak_days = {d["day"]: d for d in visak_res.get_json()["days"]}
    assert visak_days["FRI"]["is_paused_holiday"] is True
    assert any(
        h["name_en"] == "Visak Bochea Day" for h in visak_days["FRI"]["holidays"]
    )
    fri_phil = [s for s in visak_days["FRI"]["slots"] if s["course_code"] == "PHIL-101"]
    mon_phil = [s for s in visak_days["MON"]["slots"] if s["course_code"] == "PHIL-101"]
    assert len(fri_phil) == 1 and fri_phil[0]["is_paused_holiday"] is True
    assert len(mon_phil) == 1 and mon_phil[0]["is_paused_holiday"] is False


def test_student_schedule_excludes_dropped_and_reflects_custom_holiday(app: Flask) -> None:
    engine = get_db_engine(app)
    created_section_id: uuid.UUID | None = None
    created_enrollment_id: uuid.UUID | None = None
    created_holiday_id: uuid.UUID | None = None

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
                    Course.course_code == "PALI-101",
                )
            )
            instructor_user = session.scalar(
                select(User).where(User.email == "instructor@sbu.edu.kh")
            )
            student_user = session.scalar(
                select(User).where(User.email == "student@sbu.edu.kh")
            )
            student_row = session.scalar(
                select(Student).where(Student.user_id == student_user.id)
            )
            assert (
                campus
                and active_sem
                and course
                and instructor_user
                and student_row
            )

            sec = Section(
                campus_id=campus.id,
                semester_id=active_sem.id,
                course_id=course.id,
                instructor_id=instructor_user.id,
                section_code="SEC-DROP",
                shift="AFTERNOON",
                days_of_week=["MON", "WED"],
                start_time=time(14, 0),
                end_time=time(15, 30),
                room="C-303",
                max_capacity=30,
                grade_status="DRAFT",
            )
            session.add(sec)
            session.flush()
            created_section_id = sec.id

            enr = Enrollment(
                campus_id=campus.id,
                section_id=sec.id,
                student_id=student_row.id,
                status="DROPPED",
            )
            session.add(enr)
            session.flush()
            created_enrollment_id = enr.id

            custom_holiday = Holiday(
                campus_id=campus.id,
                name_kh="ថ្ងៃឈប់សម្រាកពិសេសសាកល្បង",
                name_en="Special Campus Observance",
                start_date=date(2026, 6, 16),  # Tuesday
                end_date=date(2026, 6, 16),
                category="BUDDHIST",
            )
            session.add(custom_holiday)
            session.flush()
            created_holiday_id = custom_holiday.id
            session.commit()

        student = app.test_client()
        _login(student, "student@sbu.edu.kh")
        res = student.get("/api/v1/student/me/schedule?date=2026-06-16")
        assert res.status_code == 200
        days = {d["day"]: d for d in res.get_json()["days"]}

        # DROPPED section is excluded
        assert all(
            s["section_code"] != "SEC-DROP" for s in days["MON"]["slots"]
        )
        # Custom holiday pauses Tuesday's IT-101 class
        assert days["TUE"]["is_paused_holiday"] is True
        tue_it = [s for s in days["TUE"]["slots"] if s["course_code"] == "IT-101"]
        assert len(tue_it) == 1 and tue_it[0]["is_paused_holiday"] is True
    finally:
        with Session(engine) as session:
            if created_enrollment_id is not None:
                session.execute(
                    delete(Enrollment).where(Enrollment.id == created_enrollment_id)
                )
            if created_section_id is not None:
                session.execute(
                    delete(Section).where(Section.id == created_section_id)
                )
            if created_holiday_id is not None:
                session.execute(
                    delete(Holiday).where(Holiday.id == created_holiday_id)
                )
            session.commit()
