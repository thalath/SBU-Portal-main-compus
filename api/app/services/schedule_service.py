"""Holiday-aware Mon–Sat Morning/Afternoon schedule service for Instructors & Students."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.models.academic import Course, Section, Semester
from app.models.grading import Enrollment
from app.models.holiday import Holiday
from app.models.student import Student
from app.models.user import User
from app.schemas.holidays import serialize_holiday

PHNOM_PENH_TZ = timezone(timedelta(hours=7))
TEACHING_DAYS: tuple[str, ...] = ("MON", "TUE", "WED", "THU", "FRI", "SAT")


class ScheduleError(Exception):
    """Domain error raised for schedule operations."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def today_phnom_penh() -> date:
    """Return current local date in Asia/Phnom_Penh (UTC+7)."""
    return datetime.now(PHNOM_PENH_TZ).date()


def _serialize_semester_brief(semester: Semester) -> dict[str, Any]:
    return {
        "id": str(semester.id),
        "academic_year": semester.academic_year,
        "term_number": semester.term_number,
        "start_date": semester.start_date.isoformat(),
        "end_date": semester.end_date.isoformat(),
        "status": semester.status,
    }


def _resolve_semester(
    db: Session,
    *,
    campus_id: UUID,
    semester_id: UUID | None,
) -> tuple[Semester | None, list[Semester]]:
    all_semesters = list(
        db.scalars(
            select(Semester)
            .where(Semester.campus_id == campus_id)
            .order_by(Semester.start_date.desc(), Semester.term_number.desc())
        ).all()
    )

    if semester_id is not None:
        for sem in all_semesters:
            if sem.id == semester_id:
                return sem, all_semesters
        raise ScheduleError("semester_not_found", "Semester not found.", 404)

    if not all_semesters:
        return None, []

    for preferred_status in ("ACTIVE", "UPCOMING"):
        for sem in all_semesters:
            if sem.status == preferred_status:
                return sem, all_semesters

    return all_semesters[0], all_semesters


def _build_weekly_schedule_response(
    db: Session,
    *,
    campus_id: UUID,
    role: str,
    target_date: date,
    semester: Semester | None,
    available_semesters: list[Semester],
    section_rows: list[tuple[Section, Course, User | None, int]],
) -> dict[str, Any]:
    # Strictly Mon–Sat (never Sunday)
    week_start = target_date - timedelta(days=target_date.weekday())
    week_end = week_start + timedelta(days=5)

    week_holidays = list(
        db.scalars(
            select(Holiday)
            .where(
                Holiday.campus_id == campus_id,
                Holiday.start_date <= week_end,
                Holiday.end_date >= week_start,
            )
            .order_by(Holiday.start_date.asc(), Holiday.end_date.asc(), Holiday.name_en.asc())
        ).all()
    )

    upcoming_until = (
        max(semester.end_date, target_date + timedelta(days=90))
        if semester is not None
        else target_date + timedelta(days=90)
    )
    upcoming_holidays = list(
        db.scalars(
            select(Holiday)
            .where(
                Holiday.campus_id == campus_id,
                Holiday.end_date >= target_date,
                Holiday.start_date <= upcoming_until,
            )
            .order_by(Holiday.start_date.asc(), Holiday.end_date.asc(), Holiday.name_en.asc())
            .limit(12)
        ).all()
    )

    days_payload: list[dict[str, Any]] = []
    for offset, day_code in enumerate(TEACHING_DAYS):
        day_date = week_start + timedelta(days=offset)
        day_holidays = [
            serialize_holiday(h)
            for h in week_holidays
            if h.start_date <= day_date <= h.end_date
        ]
        is_paused = len(day_holidays) > 0

        slots: list[dict[str, Any]] = []
        for section, course, instructor_user, enrolled_count in section_rows:
            if day_code not in (section.days_of_week or []):
                continue
            slots.append(
                {
                    "section_id": str(section.id),
                    "course_code": course.course_code,
                    "title_kh": course.title_kh,
                    "title_en": course.title_en,
                    "credits": f"{course.credits:.1f}",
                    "section_code": section.section_code,
                    "shift": section.shift,
                    "days_of_week": list(section.days_of_week or []),
                    "start_time": section.start_time.strftime("%H:%M"),
                    "end_time": section.end_time.strftime("%H:%M"),
                    "room": section.room,
                    "grade_status": section.grade_status,
                    "instructor_name_kh": (
                        instructor_user.full_name_kh if instructor_user else None
                    ),
                    "instructor_name_en": (
                        instructor_user.full_name_en if instructor_user else None
                    ),
                    "enrolled_count": enrolled_count,
                    "is_paused_holiday": is_paused,
                    "holidays": day_holidays,
                }
            )

        slots.sort(
            key=lambda s: (
                0 if s["shift"] == "MORNING" else 1,
                s["start_time"],
                s["course_code"],
                s["section_code"],
            )
        )

        days_payload.append(
            {
                "day": day_code,
                "date": day_date.isoformat(),
                "is_paused_holiday": is_paused,
                "holidays": day_holidays,
                "slots": slots,
            }
        )

    return {
        "role": role,
        "target_date": target_date.isoformat(),
        "week_start": week_start.isoformat(),
        "week_end": week_end.isoformat(),
        "semester": _serialize_semester_brief(semester) if semester is not None else None,
        "available_semesters": [
            _serialize_semester_brief(sem) for sem in available_semesters
        ],
        "days": days_payload,
        "upcoming_holidays": [serialize_holiday(h) for h in upcoming_holidays],
    }


def _fetch_enrolled_counts(
    db: Session,
    *,
    campus_id: UUID,
    section_ids: list[UUID],
) -> dict[UUID, int]:
    if not section_ids:
        return {}
    rows = db.execute(
        select(
            Enrollment.section_id,
            func.count(
                case((Enrollment.status == "ENROLLED", 1))
            ),
        )
        .where(
            Enrollment.campus_id == campus_id,
            Enrollment.section_id.in_(section_ids),
        )
        .group_by(Enrollment.section_id)
    ).all()
    return {sec_id: int(count) for sec_id, count in rows}


def get_instructor_schedule(
    db: Session,
    *,
    campus_id: UUID,
    instructor: User,
    target_date: date | None = None,
    semester_id: UUID | None = None,
) -> dict[str, Any]:
    """Return Mon–Sat holiday-aware schedule for sections assigned to the instructor."""
    resolved_date = target_date or today_phnom_penh()
    semester, available_semesters = _resolve_semester(
        db, campus_id=campus_id, semester_id=semester_id
    )

    section_rows: list[tuple[Section, Course, User | None, int]] = []
    if semester is not None:
        raw_rows = db.execute(
            select(Section, Course)
            .join(Course, Course.id == Section.course_id)
            .where(
                Section.campus_id == campus_id,
                Section.semester_id == semester.id,
                Section.instructor_id == instructor.id,
            )
        ).all()
        counts = _fetch_enrolled_counts(
            db,
            campus_id=campus_id,
            section_ids=[sec.id for sec, _ in raw_rows],
        )
        section_rows = [
            (sec, course, instructor, counts.get(sec.id, 0))
            for sec, course in raw_rows
        ]

    return _build_weekly_schedule_response(
        db,
        campus_id=campus_id,
        role="INSTRUCTOR",
        target_date=resolved_date,
        semester=semester,
        available_semesters=available_semesters,
        section_rows=section_rows,
    )


def get_student_schedule(
    db: Session,
    *,
    campus_id: UUID,
    user: User,
    target_date: date | None = None,
    semester_id: UUID | None = None,
) -> dict[str, Any]:
    """Return Mon–Sat holiday-aware schedule for ENROLLED sections of the student."""
    student = db.scalar(
        select(Student).where(
            Student.campus_id == campus_id,
            Student.user_id == user.id,
        )
    )
    if student is None:
        raise ScheduleError(
            "student_profile_not_linked",
            "No student profile is linked to this account.",
            404,
        )

    resolved_date = target_date or today_phnom_penh()
    semester, available_semesters = _resolve_semester(
        db, campus_id=campus_id, semester_id=semester_id
    )

    section_rows: list[tuple[Section, Course, User | None, int]] = []
    if semester is not None:
        raw_rows = db.execute(
            select(Section, Course, User)
            .join(Enrollment, Enrollment.section_id == Section.id)
            .join(Course, Course.id == Section.course_id)
            .outerjoin(User, User.id == Section.instructor_id)
            .where(
                Enrollment.campus_id == campus_id,
                Enrollment.student_id == student.id,
                Enrollment.status == "ENROLLED",
                Section.campus_id == campus_id,
                Section.semester_id == semester.id,
            )
        ).all()
        counts = _fetch_enrolled_counts(
            db,
            campus_id=campus_id,
            section_ids=[sec.id for sec, _, _ in raw_rows],
        )
        section_rows = [
            (sec, course, inst_user, counts.get(sec.id, 0))
            for sec, course, inst_user in raw_rows
        ]

    return _build_weekly_schedule_response(
        db,
        campus_id=campus_id,
        role="STUDENT",
        target_date=resolved_date,
        semester=semester,
        available_semesters=available_semesters,
        section_rows=section_rows,
    )
