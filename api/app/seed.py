"""Idempotent database seed script for SBU Academic Portal."""

from __future__ import annotations

from datetime import date, datetime, time, timezone
from decimal import Decimal
import os

from sqlalchemy import create_engine, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.config import Config
from app.models.academic import Course, Faculty, Major, Section, Semester
from app.models.campus import Campus
from app.models.grading import Enrollment, Grade
from app.models.holiday import Holiday
from app.models.student import Student
from app.models.user import User
from app.security.tokens import hash_password

PHNOM_PENH_CAMPUS = {
    "code": "PP-MAIN",
    "name_kh": "ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ",
    "name_en": "Preah Sīhanouk Rāja Buddhist University — Phnom Penh Main Campus",
    "address_kh": "មហាវិថីព្រះស៊ីសុវត្ថិ សង្កាត់ជ័យជំនះ ខណ្ឌដូនពេញ រាជធានីភ្នំពេញ",
    "address_en": "Preah Sisowath Quay, Sangkat Chey Chumneas, Khan Daun Penh, Phnom Penh, Cambodia",
    "is_active": True,
}

DEFAULT_SEED_PASSWORD = os.environ.get("SEED_DEFAULT_PASSWORD", "SbuPortal2026!")

SEED_USERS = [
    {
        "email": "admin@sbu.edu.kh",
        "role": "ADMIN",
        "full_name_kh": "អ្នកគ្រប់គ្រងការិយាល័យសិក្សា",
        "full_name_en": "SBU Registrar Admin",
        "preferred_locale": "km",
    },
    {
        "email": "instructor@sbu.edu.kh",
        "role": "INSTRUCTOR",
        "full_name_kh": "សាស្ត្រាចារ្យ សុខា ចាន់",
        "full_name_en": "Prof. Sokha Chan",
        "preferred_locale": "km",
    },
    {
        "email": "student@sbu.edu.kh",
        "role": "STUDENT",
        "full_name_kh": "ភិក្ខុ សុវណ្ណ វឌ្ឍនា",
        "full_name_en": "Bhikkhu Sovann Vathana",
        "preferred_locale": "km",
    },
]

SBU_FACULTIES = [
    {
        "code": "FPR",
        "name_kh": "មហាវិទ្យាល័យ ទស្សនវិជ្ជា និងសាសនា",
        "name_en": "Faculty of Philosophy and Religions",
    },
    {
        "code": "FKL",
        "name_kh": "មហាវិទ្យាល័យ អក្សរសាស្ត្រខ្មែរ",
        "name_en": "Faculty of Khmer Literature",
    },
    {
        "code": "FEIT",
        "name_kh": "មហាវិទ្យាល័យ វិទ្យាសាស្ត្រអប់រំ និងព័ត៌មានវិទ្យា",
        "name_en": "Faculty of Education and Information Technology",
    },
    {
        "code": "FPSFL",
        "name_kh": "មហាវិទ្យាល័យ ភាសាបាលី-សំស្រ្កឹត និងភាសាបរទេស",
        "name_en": "Faculty of Pali-Sanskrit and Foreign Languages",
    },
]

SBU_MAJORS = [
    {
        "faculty_code": "FPR",
        "code": "BPHIL",
        "name_kh": "ទស្សនវិជ្ជាព្រះពុទ្ធសាសនា",
        "name_en": "Buddhist Philosophy",
    },
    {
        "faculty_code": "FKL",
        "code": "KHLIT",
        "name_kh": "អក្សរសាស្ត្រខ្មែរ",
        "name_en": "Khmer Literature",
    },
    {
        "faculty_code": "FEIT",
        "code": "IT",
        "name_kh": "ព័ត៌មានវិទ្យា",
        "name_en": "Information Technology",
    },
    {
        "faculty_code": "FPSFL",
        "code": "PALI",
        "name_kh": "ភាសាបាលី",
        "name_en": "Pali Studies",
    },
]

SBU_COURSES = [
    {
        "major_code": "BPHIL",
        "course_code": "PHIL-101",
        "title_kh": "សេចក្តីផ្តើមទស្សនវិជ្ជាព្រះពុទ្ធសាសនា",
        "title_en": "Introduction to Buddhist Philosophy",
        "credits": Decimal("3.0"),
    },
    {
        "major_code": "PALI",
        "course_code": "PALI-101",
        "title_kh": "វេយ្យាករណ៍ភាសាបាលីកម្រិតដំបូង",
        "title_en": "Elementary Pali Grammar",
        "credits": Decimal("3.0"),
    },
    {
        "major_code": "KHLIT",
        "course_code": "KHL-101",
        "title_kh": "អក្សរសិល្ប៍ខ្មែរបុរាណ",
        "title_en": "Classical Khmer Literature",
        "credits": Decimal("3.0"),
    },
    {
        "major_code": "IT",
        "course_code": "IT-101",
        "title_kh": "មូលដ្ឋានគ្រឹះព័ត៌មានវិទ្យា",
        "title_en": "Foundations of Computing",
        "credits": Decimal("3.0"),
    },
]

SBU_HOLIDAYS = [
    {
        "name_kh": "ទិវាចូលឆ្នាំសកល",
        "name_en": "International New Year",
        "start_date": date(2026, 1, 1),
        "end_date": date(2026, 1, 1),
        "category": "INTERNATIONAL",
    },
    {
        "name_kh": "ទិវាជ័យជម្នះលើរបបប្រល័យពូជសាសន៍",
        "name_en": "Victory over Genocide Day",
        "start_date": date(2026, 1, 7),
        "end_date": date(2026, 1, 7),
        "category": "NATIONAL",
    },
    {
        "name_kh": "ពិធីបុណ្យមាឃបូជា",
        "name_en": "Meak Bochea Day",
        "start_date": date(2026, 2, 2),
        "end_date": date(2026, 2, 2),
        "category": "BUDDHIST",
    },
    {
        "name_kh": "ពិធីបុណ្យចូលឆ្នាំថ្មីប្រពៃណីជាតិ",
        "name_en": "Khmer New Year",
        "start_date": date(2026, 4, 14),
        "end_date": date(2026, 4, 16),
        "category": "NATIONAL",
    },
    {
        "name_kh": "ទិវាពលកម្មអន្តរជាតិ",
        "name_en": "International Labor Day",
        "start_date": date(2026, 5, 1),
        "end_date": date(2026, 5, 1),
        "category": "INTERNATIONAL",
    },
    {
        "name_kh": "ពិធីបុណ្យវិសាខបូជា",
        "name_en": "Visak Bochea Day",
        "start_date": date(2026, 5, 1),
        "end_date": date(2026, 5, 1),
        "category": "BUDDHIST",
    },
    {
        "name_kh": "ពិធីបុណ្យភ្ជុំបិណ្ឌ",
        "name_en": "Pchum Ben",
        "start_date": date(2026, 10, 9),
        "end_date": date(2026, 10, 11),
        "category": "BUDDHIST",
    },
    {
        "name_kh": "ទិវាបុណ្យឯករាជ្យជាតិ",
        "name_en": "Independence Day",
        "start_date": date(2026, 11, 9),
        "end_date": date(2026, 11, 9),
        "category": "NATIONAL",
    },
    {
        "name_kh": "ព្រះរាជពិធីបុណ្យអុំទូក បណ្តែតប្រទីប និងសំពះព្រះខែ អកអំបុក",
        "name_en": "Water Festival",
        "start_date": date(2026, 11, 23),
        "end_date": date(2026, 11, 25),
        "category": "NATIONAL",
    },
]


def seed_campuses(session: Session) -> Campus:
    """Idempotently upsert the Phnom Penh Main Campus record and return it."""
    stmt = insert(Campus).values(**PHNOM_PENH_CAMPUS)
    stmt = stmt.on_conflict_do_update(
        index_elements=[Campus.code],
        set_={
            "name_kh": stmt.excluded.name_kh,
            "name_en": stmt.excluded.name_en,
            "address_kh": stmt.excluded.address_kh,
            "address_en": stmt.excluded.address_en,
            "is_active": stmt.excluded.is_active,
        },
    )
    session.execute(stmt)
    return session.scalar(select(Campus).where(Campus.code == PHNOM_PENH_CAMPUS["code"]))  # type: ignore[return-value]


def seed_users(session: Session, campus: Campus, *, password: str | None = None) -> dict[str, User]:
    """Idempotently create initial PP-MAIN ADMIN/INSTRUCTOR/STUDENT accounts without overwriting changes."""
    plain_password = password or os.environ.get("SEED_DEFAULT_PASSWORD", DEFAULT_SEED_PASSWORD)
    users_by_email: dict[str, User] = {}
    for account in SEED_USERS:
        existing = session.scalar(select(User).where(User.email == account["email"]))
        if existing is None:
            stmt = (
                insert(User)
                .values(
                    campus_id=campus.id,
                    email=account["email"],
                    password_hash=hash_password(plain_password),
                    role=account["role"],
                    full_name_kh=account["full_name_kh"],
                    full_name_en=account["full_name_en"],
                    preferred_locale=account["preferred_locale"],
                    is_active=True,
                    must_change_password=False,
                )
                .on_conflict_do_nothing(index_elements=[User.email])
            )
            session.execute(stmt)
            existing = session.scalar(select(User).where(User.email == account["email"]))
        if existing is not None:
            users_by_email[account["email"]] = existing
    return users_by_email


def seed_faculties_and_catalog(
    session: Session,
    campus: Campus,
) -> tuple[dict[str, Faculty], dict[str, Major], dict[str, Course]]:
    """Idempotently seed SBU's 4 Phnom Penh faculties, sample majors, and sample courses."""
    faculties: dict[str, Faculty] = {}
    for item in SBU_FACULTIES:
        stmt = (
            insert(Faculty)
            .values(
                campus_id=campus.id,
                code=item["code"],
                name_kh=item["name_kh"],
                name_en=item["name_en"],
                is_active=True,
            )
            .on_conflict_do_update(
                constraint="uq_faculties_campus_code",
                set_={
                    "name_kh": item["name_kh"],
                    "name_en": item["name_en"],
                    "is_active": True,
                },
            )
        )
        session.execute(stmt)
        faculties[item["code"]] = session.scalar(
            select(Faculty).where(
                Faculty.campus_id == campus.id,
                Faculty.code == item["code"],
            )
        )  # type: ignore[assignment]

    majors: dict[str, Major] = {}
    for item in SBU_MAJORS:
        faculty = faculties[item["faculty_code"]]
        stmt = (
            insert(Major)
            .values(
                campus_id=campus.id,
                faculty_id=faculty.id,
                code=item["code"],
                name_kh=item["name_kh"],
                name_en=item["name_en"],
                is_active=True,
            )
            .on_conflict_do_update(
                constraint="uq_majors_campus_code",
                set_={
                    "faculty_id": faculty.id,
                    "name_kh": item["name_kh"],
                    "name_en": item["name_en"],
                    "is_active": True,
                },
            )
        )
        session.execute(stmt)
        majors[item["code"]] = session.scalar(
            select(Major).where(
                Major.campus_id == campus.id,
                Major.code == item["code"],
            )
        )  # type: ignore[assignment]

    courses: dict[str, Course] = {}
    for item in SBU_COURSES:
        major = majors[item["major_code"]]
        stmt = (
            insert(Course)
            .values(
                campus_id=campus.id,
                major_id=major.id,
                course_code=item["course_code"],
                title_kh=item["title_kh"],
                title_en=item["title_en"],
                credits=item["credits"],
                is_active=True,
            )
            .on_conflict_do_update(
                constraint="uq_courses_campus_course_code",
                set_={
                    "major_id": major.id,
                    "title_kh": item["title_kh"],
                    "title_en": item["title_en"],
                    "credits": item["credits"],
                    "is_active": True,
                },
            )
        )
        session.execute(stmt)
        courses[item["course_code"]] = session.scalar(
            select(Course).where(
                Course.campus_id == campus.id,
                Course.course_code == item["course_code"],
            )
        )  # type: ignore[assignment]

    return faculties, majors, courses


def seed_grading_demo_data(
    session: Session,
    campus: Campus,
    users_by_email: dict[str, User],
    faculties: dict[str, Faculty],
    majors: dict[str, Major],
    courses: dict[str, Course],
) -> None:
    """Idempotently seed 2 semesters, Monk & Lay students, retake (F->B+), W grade, and a DRAFT section."""
    admin = users_by_email.get("admin@sbu.edu.kh")
    instructor = users_by_email.get("instructor@sbu.edu.kh")
    student_user = users_by_email.get("student@sbu.edu.kh")

    # 1. Semesters (Term 1 CLOSED, Term 2 ACTIVE with future submission deadline)
    semester_specs = [
        {
            "academic_year": "2025-2026",
            "term_number": 1,
            "start_date": date(2025, 10, 1),
            "end_date": date(2026, 2, 15),
            "grade_submission_deadline": datetime(2026, 2, 20, 10, 0, tzinfo=timezone.utc),
            "status": "CLOSED",
        },
        {
            "academic_year": "2025-2026",
            "term_number": 2,
            "start_date": date(2026, 3, 1),
            "end_date": date(2026, 12, 31),
            "grade_submission_deadline": datetime(2027, 1, 15, 10, 0, tzinfo=timezone.utc),
            "status": "ACTIVE",
        },
    ]
    semesters: dict[int, Semester] = {}
    for spec in semester_specs:
        session.execute(
            insert(Semester)
            .values(campus_id=campus.id, **spec)
            .on_conflict_do_nothing(constraint="uq_semesters_campus_year_term")
        )
        semesters[spec["term_number"]] = session.scalar(
            select(Semester).where(
                Semester.campus_id == campus.id,
                Semester.academic_year == spec["academic_year"],
                Semester.term_number == spec["term_number"],
            )
        )  # type: ignore[assignment]

    # 2. Students: 1 MONK_NOVICE (linked to student@sbu.edu.kh) + 1 LAY
    student_specs = [
        {
            "student_code": "SBU-2025-0001",
            "user_id": student_user.id if student_user else None,
            "full_name_kh": "ភិក្ខុ សុវណ្ណ វឌ្ឍនា",
            "full_name_en": "Bhikkhu Sovann Vathana",
            "gender": "MALE",
            "date_of_birth": date(2002, 4, 15),
            "phone": "012-345-678",
            "student_type": "MONK_NOVICE",
            "monastic_title_kh": "ព្រះភិក្ខុ",
            "monastic_title_en": "Bhikkhu",
            "pagoda_name_kh": "វត្តឧណ្ណាលោម",
            "pagoda_name_en": "Wat Ounalom",
            "pagoda_province": "Phnom Penh",
            "faculty_id": faculties["FPR"].id,
            "major_id": majors["BPHIL"].id,
            "degree_level": "BACHELOR",
            "generation": 20,
            "study_shift": "MORNING",
            "foundation_year_status": "COMPLETED",
            "enrollment_status": "ACTIVE",
            "admission_date": date(2025, 10, 1),
        },
        {
            "student_code": "SBU-2025-0002",
            "user_id": None,
            "full_name_kh": "សុខ ម៉ាលី",
            "full_name_en": "Sok Maly",
            "gender": "FEMALE",
            "date_of_birth": date(2004, 8, 22),
            "phone": "015-987-654",
            "student_type": "LAY",
            "address_kh": "សង្កាត់ផ្សារកណ្តាល ខណ្ឌដូនពេញ រាជធានីភ្នំពេញ",
            "address_en": "Sangkat Phsar Kandal, Khan Daun Penh, Phnom Penh",
            "emergency_contact_name": "Sok Dara",
            "emergency_contact_phone": "012-555-019",
            "faculty_id": faculties["FEIT"].id,
            "major_id": majors["IT"].id,
            "degree_level": "BACHELOR",
            "generation": 20,
            "study_shift": "AFTERNOON",
            "foundation_year_status": "IN_PROGRESS",
            "enrollment_status": "ACTIVE",
            "admission_date": date(2025, 10, 1),
        },
    ]
    students: dict[str, Student] = {}
    for spec in student_specs:
        session.execute(
            insert(Student)
            .values(campus_id=campus.id, **spec)
            .on_conflict_do_nothing(constraint="uq_students_campus_student_code")
        )
        students[spec["student_code"]] = session.scalar(
            select(Student).where(
                Student.campus_id == campus.id,
                Student.student_code == spec["student_code"],
            )
        )  # type: ignore[assignment]

    # 3. Sections (4 PUBLISHED_LOCKED historical + 1 DRAFT active section for Instructor demo)
    section_specs = [
        (
            "T1-PHIL-101",
            semesters[1],
            courses["PHIL-101"],
            "SEC-01",
            "MORNING",
            ["MON", "WED", "FRI"],
            time(7, 30),
            time(9, 0),
            "A-101",
            "PUBLISHED_LOCKED",
        ),
        (
            "T1-PALI-101",
            semesters[1],
            courses["PALI-101"],
            "SEC-01",
            "MORNING",
            ["TUE", "THU", "SAT"],
            time(7, 30),
            time(9, 0),
            "A-102",
            "PUBLISHED_LOCKED",
        ),
        (
            "T1-KHL-101",
            semesters[1],
            courses["KHL-101"],
            "SEC-01",
            "AFTERNOON",
            ["MON", "WED", "FRI"],
            time(13, 30),
            time(15, 0),
            "B-201",
            "PUBLISHED_LOCKED",
        ),
        (
            "T2-PHIL-101",
            semesters[2],
            courses["PHIL-101"],
            "SEC-01",
            "MORNING",
            ["MON", "WED", "FRI"],
            time(7, 30),
            time(9, 0),
            "A-101",
            "PUBLISHED_LOCKED",
        ),
        (
            "T2-IT-101",
            semesters[2],
            courses["IT-101"],
            "SEC-01",
            "MORNING",
            ["TUE", "THU", "SAT"],
            time(9, 15),
            time(10, 45),
            "LAB-1",
            "DRAFT",
        ),
    ]
    sections: dict[str, Section] = {}
    for key, sem, course, sec_code, shift, days, start_t, end_t, room, g_status in section_specs:
        session.execute(
            insert(Section)
            .values(
                campus_id=campus.id,
                semester_id=sem.id,
                course_id=course.id,
                instructor_id=instructor.id if instructor else None,
                section_code=sec_code,
                shift=shift,
                days_of_week=days,
                start_time=start_t,
                end_time=end_t,
                room=room,
                max_capacity=40,
                grade_status=g_status,
            )
            .on_conflict_do_nothing(constraint="uq_sections_semester_course_code")
        )
        sections[key] = session.scalar(
            select(Section).where(
                Section.semester_id == sem.id,
                Section.course_id == course.id,
                Section.section_code == sec_code,
            )
        )  # type: ignore[assignment]

    # 4. Enrollments & Published Grades (retake F -> B+ and W exclusion for SBU-2025-0001)
    t1_locked = datetime(2026, 2, 22, 9, 0, tzinfo=timezone.utc)
    t2_locked = datetime(2026, 7, 20, 9, 0, tzinfo=timezone.utc)
    monk = students["SBU-2025-0001"]
    lay = students["SBU-2025-0002"]

    enrollment_grade_specs = [
        # Term 1: Monk fails PHIL-101 (F), excels in PALI-101 (A-), withdraws from KHL-101 (W)
        (sections["T1-PHIL-101"], monk, "COMPLETED", "F", Decimal("0.0"), True, t1_locked),
        (sections["T1-PALI-101"], monk, "COMPLETED", "A-", Decimal("3.7"), True, t1_locked),
        (sections["T1-KHL-101"], monk, "WITHDRAWN", "W", None, True, t1_locked),
        # Term 1: Lay student earns A in PHIL-101
        (sections["T1-PHIL-101"], lay, "COMPLETED", "A", Decimal("4.0"), True, t1_locked),
        # Term 2: Monk retakes PHIL-101 and earns B+ (replaces Term 1 F in Cumulative GPA)
        (sections["T2-PHIL-101"], monk, "COMPLETED", "B+", Decimal("3.3"), True, t2_locked),
        # Term 2: Active DRAFT section (IT-101) — both students enrolled, no grades yet
        (sections["T2-IT-101"], monk, "ENROLLED", None, None, False, None),
        (sections["T2-IT-101"], lay, "ENROLLED", None, None, False, None),
    ]

    for sec, stu, enr_status, letter, points, is_pub, locked_ts in enrollment_grade_specs:
        session.execute(
            insert(Enrollment)
            .values(
                campus_id=campus.id,
                section_id=sec.id,
                student_id=stu.id,
                status=enr_status,
                created_by=admin.id if admin else None,
            )
            .on_conflict_do_nothing(constraint="uq_enrollments_section_student")
        )
        enrollment = session.scalar(
            select(Enrollment).where(
                Enrollment.section_id == sec.id,
                Enrollment.student_id == stu.id,
            )
        )
        if enrollment is not None and letter is not None:
            session.execute(
                insert(Grade)
                .values(
                    campus_id=campus.id,
                    enrollment_id=enrollment.id,
                    letter_grade=letter,
                    grade_points=points,
                    is_published=is_pub,
                    submitted_at=locked_ts,
                    locked_at=locked_ts,
                    updated_by=admin.id if admin else None,
                )
                .on_conflict_do_nothing(index_elements=[Grade.enrollment_id])
            )


def seed_holidays(session: Session, campus: Campus) -> list[Holiday]:
    """Idempotently seed Cambodian National, Buddhist, and International holidays."""
    seeded: list[Holiday] = []
    for spec in SBU_HOLIDAYS:
        existing = session.scalar(
            select(Holiday).where(
                Holiday.campus_id == campus.id,
                Holiday.name_en == spec["name_en"],
                Holiday.start_date == spec["start_date"],
            )
        )
        if existing is None:
            existing = Holiday(campus_id=campus.id, **spec)
            session.add(existing)
            session.flush()
        seeded.append(existing)
    return seeded


def run_seed(database_url: str | None = None) -> None:
    """Run all idempotent seed steps against the configured database."""
    config = Config.from_env()
    url = database_url or config.DATABASE_URL
    should_seed_demo = config.FLASK_ENV != "production" or (
        os.environ.get("SEED_DEFAULT_USERS", "false").strip().lower() in {"1", "true", "yes"}
    )

    engine = create_engine(url, pool_pre_ping=True)
    try:
        with Session(engine) as session, session.begin():
            campus = seed_campuses(session)
            faculties, majors, courses = seed_faculties_and_catalog(session, campus)
            seed_holidays(session, campus)
            if should_seed_demo:
                users_by_email = seed_users(session, campus)
                seed_grading_demo_data(session, campus, users_by_email, faculties, majors, courses)
    finally:
        engine.dispose()


if __name__ == "__main__":
    run_seed()
    print(
        "Seeded campus PP-MAIN, 4 SBU faculties, Cambodian holidays, users, and demo data successfully."
    )
