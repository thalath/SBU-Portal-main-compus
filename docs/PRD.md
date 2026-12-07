# Product Requirements Document (PRD): SBU Academic Portal

**Institution:** Preah Sīhanouk Rāja Buddhist University (*ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ*)  
**Campus (v1):** Phnom Penh Main Campus — Preah Sisowath Quay, Sangkat Chey Chumneas, Khan Daun Penh, Phnom Penh, Cambodia  
**Document Version:** 1.0 (MVP)  
**Status:** Approved for Implementation  
**Target Team & Timeline:** 1–2 Developers · 4–8 Week MVP  
**Target Tech Stack:** Next.js (Frontend) · Python Flask (Backend) · PostgreSQL 18 (Database) · Docker Containers

---

## 1. Executive Summary & Core Problem

### 1.1 Background
Preah Sīhanouk Rāja Buddhist University (SBU) is Cambodia's premier Buddhist higher education institution, serving both monastic students (*ព្រះសង្ឃ / សាមណេរ*) and lay students (*និស្សិតគ្រហស្ថ*) across Associate, Bachelor's (including Foundation Year), Master's, and PhD programs.

### 1.2 Core Problem
Academic operations currently rely on scattered spreadsheets and paper records across the registrar's office and faculties. This causes:
- **Fragmented student records:** Duplicate or out-of-sync student profiles, inconsistent Khmer/English name spellings, and manual tracking of monastic/pagoda details and Foundation Year status.
- **Error-prone enrollment & grading:** Manual roster assembly, slow semester-end grade compilation, manual 4.0 GPA recalculation (especially on retaken courses), and high effort to produce transcripts.
- **No accountability trail:** Spreadsheets lack enforceable role permissions, formal grade-locking workflows, or immutable change histories.

### 1.3 Product Vision (v1)
Build the **SBU Academic Portal** — a responsive, bilingual (**Khmer & English**) web application that serves as the single source of truth for SBU's Phnom Penh Main Campus (<5,000 students). Version 1 replaces core spreadsheets with centralized student records, SBU's faculty/course/shift/holiday structure, registrar-managed enrollments (with CSV bulk migration), a locked grading and 4.0 GPA workflow, printable Khmer/English PDF unofficial transcripts, CSV exports, and an automated audit log.

### 1.4 Measurable v1 Success Criteria
| Metric | Target |
| :--- | :--- |
| Legacy data migration | 100% of active Phnom Penh campus students, courses, and current-semester enrollments imported via CSV with zero unresolved validation errors |
| Transcript turnaround | Unofficial bilingual PDF transcript generated on demand in **< 5 seconds** (down from manual lookup/formatting) |
| Digital grade submission | 100% of active sections graded, submitted, and locked inside the portal by semester close |
| Data integrity & access control | 0 unauthorized cross-role record reads/writes; 100% of student, enrollment, and grade mutations recorded in the audit log |
| Bilingual readiness | 100% of v1 UI screens usable in both English and Khmer via instant language toggle |

---

## 2. Target Users, Roles & Permissions (RBAC)

Authentication uses **email & password** with strict **Role-Based Access Control (RBAC)**. Every user holds one primary role in v1 (single-campus Phnom Penh scope; `campus_id` enforced in backend queries).

### 2.1 User Personas

1. **Admin / Registrar (`ADMIN`)**
   - Registrar office staff and academic administrators managing daily university operations.
   - Needs fast keyboard/table workflows, bulk CSV import/export, grade lock/override control, and full audit visibility.
2. **Instructor (`INSTRUCTOR`)**
   - Monastic and lay faculty teaching Morning and/or Afternoon sections (Monday–Saturday).
   - Needs a clean view of assigned sections, holiday-adjusted schedules, student rosters, CSV exports, and simple grade entry/submission before deadlines.
3. **Student (`STUDENT`)**
   - Monastic (*ព្រះសង្ឃ / សាមណេរ*) and lay (*និស្សិតគ្រហស្ថ*) students accessing the portal mostly from smartphones and campus/personal computers.
   - Needs mobile-friendly access to personal profile, enrolled Mon–Sat schedule (with holiday notices), published grades, Term/Cumulative GPA, and printable PDF unofficial transcripts.

### 2.2 RBAC Permissions Matrix

| Capability / Resource | Admin / Registrar | Instructor | Student |
| :--- | :---: | :---: | :---: |
| Switch UI language (Khmer ↔ English) | Yes | Yes | Yes |
| Manage users & assign roles | CRUD | Self profile (limited) | Self profile (read-only) |
| Faculties, Majors, Courses, Semesters, Sections | CRUD | Read (assigned / catalog) | Read (enrolled / catalog) |
| National & International Holiday Calendar | CRUD | Read | Read |
| Student Academic Profiles | CRUD + Search | Read (roster summary for assigned sections only) | Read (own profile only) |
| Course Enrollments | CRUD + Bulk CSV Import | Read (assigned sections only) | Read (own enrollments only) |
| Draft Grade Entry & Submission | Read / Assist | Create & Edit (`DRAFT`) + Submit before deadline | No access while unpublished |
| Publish & Lock Grades | Yes | No | Read published grades only |
| Post-Lock Grade Override (with mandatory reason) | Yes (audited) | No | No |
| Unofficial PDF Transcript | Generate for any student | No | Generate own transcript |
| CSV Exports (Students, Rosters, Grade Sheets) | All | Own section rosters & grade sheets | No |
| Automated Audit Log | Read & Filter (immutable) | No | No |

---

## 3. SBU-Specific Domain Model

### 3.1 Campus Readiness (Phnom Penh v1 → Provincial Branches v2)
- Version 1 launches exclusively for the **Phnom Penh Main Campus**.
- All core institutional tables (`faculties`, `users`, `students`, `semesters`, `sections`, `holidays`, `audit_logs`) include a non-null `campus_id` foreign key seeded with `Phnom Penh Main Campus`. This enables future onboarding of SBU provincial branches (e.g., Battambang, Siem Reap, Kampong Cham) in v2 without breaking migrations.

### 3.2 Academic Hierarchy
`Campus` → `Faculty` → `Major / Department` → `Course` → `Semester` → `Course Section`

**Pre-seeded SBU Faculties (editable by Admin):**
1. **Faculty of Philosophy and Religions** (*មហាវិទ្យាល័យ ទស្សនវិជ្ជា និងសាសនា*) — e.g., Buddhist Philosophy, Law, Sociology, Religious Studies
2. **Faculty of Khmer Literature** (*មហាវិទ្យាល័យ អក្សរសាស្ត្រខ្មែរ*) — e.g., Khmer Literature
3. **Faculty of Education and Information Technology** (*មហាវិទ្យាល័យ វិទ្យាសាស្ត្រអប់រំ និងព័ត៌មានវិទ្យា*) — e.g., General Management, Educational Administration, Information Technology
4. **Faculty of Pali-Sanskrit and Foreign Languages** (*មហាវិទ្យាល័យ ភាសាបាលី-សំស្រ្កឹត និងភាសាបរទេស*) — e.g., Pali, Sanskrit, English

### 3.3 Student Profile Specification
Each student record stores:
- **Identifiers:** Internal UUID, unique `student_code` (e.g., `SBU-2026-0001`), linked login `user_id`
- **Bilingual Identity:** `full_name_kh` (Khmer script, required), `full_name_en` (Latin script, required), date of birth, gender, phone, email
- **Academic Placement:** `faculty_id`, `major_id`, `degree_level` (`ASSOCIATE`, `BACHELOR`, `MASTER`, `PHD`), `generation` (integer cohort / *ជំនាន់*, e.g., `20`), `study_shift` (`MORNING` | `AFTERNOON`), `foundation_year_status` (`IN_PROGRESS`, `COMPLETED`, `EXEMPT`), `enrollment_status` (`ACTIVE`, `ON_LEAVE`, `GRADUATED`, `SUSPENDED`, `WITHDRAWN`), `admission_date`
- **Monastic vs. Lay Student Attributes:**
  - `student_type`: `MONK_NOVICE` (*ព្រះសង្ឃ / សាមណេរ*) or `LAY` (*និស្សិតគ្រហស្ថ*)
  - When `student_type = MONK_NOVICE`: `monastic_title_kh` / `monastic_title_en` (e.g., *ព្រះភិក្ខុ / Bhikkhu*, *សាមណេរ / Samanera*), `pagoda_name_kh`, `pagoda_name_en`, `pagoda_province`
  - When `student_type = LAY`: residential `address_kh` / `address_en`, emergency contact name & phone

### 3.4 Study Shifts, Weekly Schedule & Holiday Calendar
- **Study Shifts:** Strictly **`MORNING`** and **`AFTERNOON`** (no evening or weekend-only shifts in v1).
- **Teaching Days:** Strictly **Monday through Saturday** (`MON`, `TUE`, `WED`, `THU`, `FRI`, `SAT`). Sundays are non-teaching days.
- **Holiday Calendar (Class Suspension):**
  - Admins maintain a yearly calendar of **National, Buddhist, and International holidays/celebrations** (e.g., Khmer New Year, Visak Bochea, Meak Bochea, Pchum Ben, Water Festival, Independence Day, Royal Ploughing Ceremony, International New Year, International Women's Day).
  - Each holiday stores `name_kh`, `name_en`, `start_date`, `end_date`, and `category` (`NATIONAL`, `BUDDHIST`, `INTERNATIONAL`).
  - All weekly/calendar schedule views for Admins, Instructors, and Students automatically highlight holiday dates and mark classes as **Paused / No Class** on those dates.

---

## 4. Functional Requirements (Must-Have v1)

### FR-01: Authentication & Session Security
- Email and password login for Admins, Instructors, and Students.
- Password hashing using **Argon2id** (or bcrypt with cost >= 12).
- Admin-initiated account creation & password reset link/temporary password flow (with forced password change on first login).
- Account deactivation (`is_active = false`) immediately revokes active sessions without deleting historical academic records.
- **Acceptance Criteria:** Unauthenticated requests to `/api/v1/*` (except login/health) return `401`. Unauthorized cross-role or cross-student requests return `403`.

### FR-02: Bilingual UI (Khmer & English i18n)
- Persistent header toggle switching the entire UI cleanly between **English (`en`)** and **Khmer (`km`)**.
- User language preference saved in profile/cookie so returning users stay in their chosen language.
- All user-facing validation errors, navigation menus, table headers, status badges, and PDF labels exist in both translation dictionaries (`en.json`, `km.json`).
- Database entities with human-readable titles (Faculties, Majors, Courses, Students, Holidays) store paired `_kh` and `_en` fields and render the active locale (falling back cleanly to the other language if optional text is empty).
- Typography uses proper Khmer web fonts (e.g., **Kantumruy Pro** or **Noto Sans Khmer**) with adjusted line-height (`>= 1.6`) to prevent subscript/vowel clipping.

### FR-03: Student Directory & Academic Profile Management
- Admin CRUD for student records with validation on required Khmer/English names, unique `student_code`, valid Faculty → Major linkage, and conditional monastic/pagoda fields.
- Search & multi-facet filtering by: `student_code`, Khmer or English name (partial match), Faculty, Major, Degree Level, Generation (*ជំនាន់*), Student Type (Monk/Novice vs. Lay), Foundation Year status, Study Shift, and Enrollment Status.
- Paginated table view (default 25/50/100 rows) supporting up to 5,000+ students smoothly.

### FR-04: Academic Catalog, Semesters, Sections & Holiday Calendar
- Admin CRUD for Faculties, Majors (belonging to a Faculty), and Courses (unique `course_code`, `title_kh`, `title_en`, `credits` decimal/integer e.g. `1.5`, `3.0`, owning Major/Faculty).
- Admin CRUD for Semesters (`academic_year` e.g. `2026-2027`, `term_number` `1` or `2`, `start_date`, `end_date`, `grade_submission_deadline`, `status`: `UPCOMING` | `ACTIVE` | `CLOSED`).
- Admin CRUD for Course Sections inside a Semester: linked `course_id`, `section_code`, assigned `instructor_id`, `shift` (`MORNING` | `AFTERNOON`), `days_of_week` (subset of `MON`–`SAT`), `start_time`, `end_time`, `room`, and `max_capacity`.
- Backend enforces that `days_of_week` never contains Sunday and `shift` is strictly `MORNING` or `AFTERNOON`.
- Admin CRUD for the Holiday Calendar with date-range validation; Instructor and Student schedule views automatically overlay active holidays.

### FR-05: Registrar-Managed Course Enrollments
- Admins enroll students individually into active semester sections, drop (`DROPPED`), or withdraw (`WITHDRAWN`) students.
- Backend prevents duplicate active enrollment of the same student in the same section, checks section `max_capacity` (with explicit admin override warning if over-enrolling), and prevents enrollments into `CLOSED` semesters.
- Students and Instructors view up-to-date schedules and rosters reflecting enrolled sections only.

### FR-06: CSV Bulk Import (Students, Courses, Enrollments)
To migrate away from existing university spreadsheets reliably:
- Downloadable UTF-8 (with BOM) CSV templates for **Students**, **Courses**, and **Enrollments** (including bilingual column documentation).
- Two-step import workflow:
  1. **Upload & Validate (Dry Run):** Parses CSV (explicitly supporting UTF-8 and UTF-8-BOM files saved by Excel containing Khmer script), validates every row (required columns, enum values, foreign keys like `major_code`/`course_code`/`student_code`, duplicate detection), and displays a summary: *Total Rows*, *Valid Rows*, *Error Rows*, plus a downloadable row-level Error Report CSV (`row_number`, `field`, `error_message`).
  2. **Confirm & Commit:** Admin commits valid rows (either *All-or-Nothing* atomic mode or *Import Valid Rows Only* mode). All created/updated records write a batched entry to the audit log.
- Performance target: validate and import 5,000 rows in **< 15 seconds**.

### FR-07: Grading Workflow & 4.0 GPA Engine

#### 4.0 Letter-Grade Scale
| Letter Grade | Grade Points | Included in GPA? | Earns Credits? |
| :---: | :---: | :---: | :---: |
| `A` | 4.0 | Yes | Yes |
| `A-` | 3.7 | Yes | Yes |
| `B+` | 3.3 | Yes | Yes |
| `B` | 3.0 | Yes | Yes |
| `B-` | 2.7 | Yes | Yes |
| `C+` | 2.3 | Yes | Yes |
| `C` | 2.0 | Yes | Yes |
| `C-` | 1.7 | Yes | Yes |
| `D+` | 1.3 | Yes | Yes |
| `D` | 1.0 | Yes | Yes |
| `F` | 0.0 | Yes | No |
| `W` (Withdrawn) | N/A | **No** | No |
| `I` (Incomplete) | N/A | **No** | No |

#### GPA & Retake Calculation Rules
- **Term GPA:**
  $$\text{Term GPA} = \frac{\sum (\text{Course Credits} \times \text{Grade Points})}{\sum \text{GPA-Attempted Credits in Semester}}$$
  Rounded to **2 decimal places** (standard half-up rounding). Excludes `W` and `I`.
- **Cumulative GPA & Retake Policy:**
  - Calculated across all **published** enrollments for the student, excluding `W` and `I`.
  - **Latest Attempt Counts:** If a student retakes the same `course_id` in a later semester and receives a GPA-bearing letter grade (`A`–`F`), **only the chronologically latest GPA-bearing attempt** is included in Cumulative GPA and total earned credits.
  - Earlier attempts remain permanently visible on the student's academic history and transcript marked as `(Retake / Replaced)` so full history is never lost. If a retake results in `W` or `I`, the prior completed grade remains active.

#### Grade Submission, Locking & Override State Machine
```mermaid
stateDiagram-v2
    [*] --> DRAFT : Section active
    DRAFT --> SUBMITTED : Instructor submits before deadline
    SUBMITTED --> DRAFT : Registrar returns for correction
    SUBMITTED --> PUBLISHED_LOCKED : Registrar publishes and locks
    PUBLISHED_LOCKED --> PUBLISHED_LOCKED : Registrar audited override (reason required)
```
- **`DRAFT`:** Instructor enters/edits grades for enrolled students in their assigned section. Students **cannot** see draft grades.
- **`SUBMITTED`:** Instructor clicks *Submit Final Grades* before `semester.grade_submission_deadline`. Section grades become read-only for the instructor. (If deadline passes before submission, Registrar can unlock/extend or enter grades directly.)
- **`PUBLISHED_LOCKED`:** Registrar reviews submitted section grades and clicks *Publish & Lock*. Grades immediately become visible to students and count toward Term/Cumulative GPA and transcripts.
- **Post-Lock Override:** Only an Admin/Registrar can modify a locked grade (e.g., resolving an `I` Incomplete or correcting a grading appeal). The UI requires a non-empty `override_reason`, writes an immutable `GRADE_OVERRIDE` audit entry (old grade → new grade + reason + actor), and automatically recalculates GPA.

### FR-08: Printable Bilingual PDF Unofficial Transcripts
- Students can download their own unofficial transcript; Admins can generate one for any student.
- Only **published/locked** grades appear on the transcript (in-progress/draft courses appear in a separate "Currently Enrolled" section or are omitted from GPA totals).
- **Layout & Content:**
  - Bilingual institutional header: **ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ / Preah Sīhanouk Rāja Buddhist University (Phnom Penh)**
  - Clear banner/watermark: **UNOFFICIAL TRANSCRIPT / ព្រឹត្តិបត្រពិន្ទុក្រៅផ្លូវការ**
  - Bilingual student block: Khmer & English name, Student ID, monastic title & pagoda (if Monk/Novice), Faculty, Major, Degree Level, Generation (*ជំនាន់*), Foundation Year status
  - Chronological semester-by-semester course table: Course Code, Bilingual Title, Credits, Letter Grade, Quality Points, Retake marker
  - Per-semester summary (Term Credits, Term GPA) and cumulative summary (Total Attempted Credits, Total Earned Credits, Cumulative GPA), plus generation date/time (Phnom Penh time, `UTC+7`)
- **Khmer Unicode PDF Requirement:** Rendered server-side via **WeasyPrint** (HTML/CSS → PDF backed by Pango/HarfBuzz) with bundled Khmer fonts (e.g., *Noto Serif Khmer* / *Battambang* / *Khmer OS Muol Light*) inside the Flask Docker image so Khmer consonant subscripts (*ជើងអក្សរ*) and stacked vowels shape accurately without broken glyphs.

### FR-09: CSV Exports
- **Admin Exports:** Filtered Student Directory, Section Rosters, Section Grade Sheets, Semester Grade Summary.
- **Instructor Exports:** Assigned Section Rosters and Grade Sheets.
- All CSV exports include **UTF-8 BOM (`\xef\xbb\xbf`)** so Microsoft Excel on Windows opens Khmer characters cleanly without mojibake, and sanitize cells starting with `=`, `+`, `-`, or `@` to prevent CSV formula injection.

### FR-10: Automated Audit Log
- Every create, update, delete, bulk import, grade submission, grade publish/lock, and grade override on **Students**, **Enrollments**, and **Grades** automatically writes an append-only row to `audit_logs`.
- Captured fields: `id`, `campus_id`, `actor_user_id`, `actor_role`, `action` (e.g., `STUDENT_UPDATED`, `ENROLLMENT_CREATED`, `GRADE_SUBMITTED`, `GRADE_LOCKED`, `GRADE_OVERRIDDEN`, `CSV_IMPORT_COMMITTED`), `entity_type`, `entity_id`, `before_data` (JSONB), `after_data` (JSONB), `reason` (nullable text, required for overrides), `ip_address`, `created_at`.
- Admin UI provides a read-only, filterable Audit Log viewer (by date range, actor, action, entity type, or Student ID). No API endpoint or UI allows updating or deleting audit rows.

---

## 5. Out of Scope (v1) & Future Roadmap

To protect the 4–8 week timeline for 1–2 developers, the following are **explicitly excluded from v1**:

| Excluded Area | Rationale | Target Phase |
| :--- | :--- | :---: |
| **Parent / Guardian Portal** | Adult university students & privacy norms; adds 4th portal and consent model | v2 |
| **Class Attendance Tracking** | Adds high-frequency daily mobile workflows and absence-alert rules | v2 |
| **Student Self-Registration / Add-Drop** | Requires prerequisite graphs, waitlists, and real-time concurrency locking | v2 |
| **Active Multi-Branch Operations** | Phnom Penh Main Campus launches first; `campus_id` is already pre-wired | v2 |
| **Tuition, Billing, Scholarships & Payments** | Separate financial ledger/accounting compliance domain | v2 / Separate |
| **LMS Features** | Homework, quizzes, lecture files, and discussions belong in a dedicated LMS | Out of scope |
| **Admissions & Applicant Portal** | Pre-enrollment application pipeline is distinct from active student records | v2 / v3 |
| **Campus Ops (Housing/Library/ID Cards)** | Non-academic facility workflows | Out of scope |
| **University SSO (Google/Microsoft/SAML)** | Email/password + RBAC is sufficient for v1 launch | v2 |

---

## 6. Technical Architecture & Data Model

### 6.1 System Architecture
Packaged with **Docker Compose** for deterministic local development and straightforward server/cloud deployment.

```mermaid
flowchart LR
    Browser["User Browser (Desktop / Mobile) - Bilingual UI"]
    Proxy["Reverse Proxy (Nginx / Caddy)"]
    Next["Next.js Frontend Container (TypeScript, App Router, i18n)"]
    Flask["Python Flask API Container (REST, RBAC, GPA, CSV, WeasyPrint)"]
    PG["PostgreSQL 18 Container (UTF-8, JSONB Audit Logs)"]

    Browser --> Proxy
    Proxy --> Next
    Proxy --> Flask
    Next --> Flask
    Flask --> PG
```

### 6.2 Core Stack & Key Libraries
- **Frontend (`web`):** Next.js (App Router, TypeScript), Tailwind CSS, `next-intl` (Khmer & English i18n), React Hook Form + Zod validation, TanStack Table for registrar data tables.
- **Backend (`api`):** Python 3.12+ with **Flask**, SQLAlchemy 2.x ORM, Alembic migrations, Marshmallow or Pydantic v2 request/response validation, Gunicorn WSGI server, **WeasyPrint** + bundled Khmer TrueType/OpenType fonts (`Noto Sans Khmer`, `Noto Serif Khmer` / `Battambang`) for PDF transcripts.
- **Database (`db`):** **PostgreSQL 18** (`UTF8` encoding, `Asia/Phnom_Penh` formatting in UI / UTC `TIMESTAMPTZ` in storage, `pg_trgm` extension for fast Khmer/English substring search).
- **Containerization:** Multi-stage Dockerfiles for `web` and `api`, `docker-compose.yml` for dev and `docker-compose.prod.yml` for deployment, named persistent volume for PostgreSQL data and automated backup scripts.

### 6.3 High-Level Entity-Relationship Diagram

```mermaid
erDiagram
    CAMPUSES ||--o{ USERS : scopes
    CAMPUSES ||--o{ FACULTIES : has
    CAMPUSES ||--o{ SEMESTERS : runs
    CAMPUSES ||--o{ HOLIDAYS : observes
    FACULTIES ||--o{ MAJORS : contains
    MAJORS ||--o{ COURSES : owns
    MAJORS ||--o{ STUDENTS : enrolls_in
    USERS ||--o| STUDENTS : maps_to
    USERS ||--o{ SECTIONS : teaches
    COURSES ||--o{ SECTIONS : offered_as
    SEMESTERS ||--o{ SECTIONS : schedules
    SECTIONS ||--o{ ENROLLMENTS : has
    STUDENTS ||--o{ ENROLLMENTS : takes
    ENROLLMENTS ||--o| GRADES : receives
    USERS ||--o{ AUDIT_LOGS : records

    STUDENTS {
        uuid id PK
        uuid campus_id FK
        uuid user_id FK
        string student_code UK
        string full_name_kh
        string full_name_en
        string student_type
        string monastic_title_kh
        string pagoda_name_kh
        uuid major_id FK
        string degree_level
        int generation
        string study_shift
        string foundation_year_status
        string enrollment_status
    }

    SECTIONS {
        uuid id PK
        uuid campus_id FK
        uuid semester_id FK
        uuid course_id FK
        uuid instructor_id FK
        string section_code
        string shift
        string days_of_week
        time start_time
        time end_time
        string room
        int max_capacity
        string grade_status
    }

    GRADES {
        uuid id PK
        uuid enrollment_id FK
        string letter_grade
        decimal grade_points
        boolean is_published
        timestamp locked_at
        uuid updated_by FK
    }

    AUDIT_LOGS {
        uuid id PK
        uuid campus_id FK
        uuid actor_user_id FK
        string action
        string entity_type
        uuid entity_id
        jsonb before_data
        jsonb after_data
        text reason
        timestamp created_at
    }
```

### 6.4 Key Data Integrity Constraints
- `CHECK (study_shift IN ('MORNING', 'AFTERNOON'))` on `students` and `sections`.
- `CHECK (student_type IN ('MONK_NOVICE', 'LAY'))` on `students`.
- `UNIQUE (section_id, student_id)` on `enrollments` (preventing duplicate enrollment in the same section).
- `UNIQUE (campus_id, student_code)` on `students` and `UNIQUE (campus_id, course_code)` on `courses`.
- Database trigger or strict service-layer enforcement preventing `UPDATE` or `DELETE` on `audit_logs`.

---

## 7. Non-Functional Requirements (NFRs)

| Category | Requirement |
| :--- | :--- |
| **Scale & Performance** | Support up to **5,000 active students** and **~200 concurrent users** (peak grade-release day). API p95 latency **< 500 ms** for reads/searches; PDF transcript generation **< 3 seconds**; 5,000-row CSV import **< 15 seconds**. |
| **Security** | HTTPS/TLS in production; Argon2id/bcrypt password hashing; HttpOnly, SameSite, Secure session cookies (or short-lived JWT + HttpOnly refresh token); rate-limiting on `/auth/login`; parameterized ORM queries; CSV formula-injection escaping. |
| **Responsive UX** | Mobile-first layout for Student & Instructor portals (360px+ viewports); desktop-optimized dense data tables for Registrar workflows (1280px+ viewports). |
| **Backup & Recovery** | Automated daily `pg_dump` backups stored outside the database container with 30-day retention; documented restore procedure tested prior to launch (RPO <= 24 hours, RTO <= 4 hours). |
| **Observability** | Structured JSON logging from Flask and Next.js containers, Docker container `HEALTHCHECK` endpoints (`/api/v1/health`), and error monitoring. |

---

## 8. Phased Delivery Plan (4–8 Weeks · 1–2 Developers)

Because full bilingual i18n, Khmer Unicode PDF transcripts, CSV bulk imports, and audit logs represent a substantial scope for 1–2 developers, execution should follow strict weekly milestones:

| Phase | Weeks | Deliverables |
| :--- | :---: | :--- |
| **Phase 1: Foundation** | Weeks 1–2 | Docker Compose setup (Next.js, Flask, PostgreSQL 18); Alembic schema + SBU Phnom Penh seed data (campus, 4 faculties); Email/password auth + RBAC middleware; Bilingual i18n scaffold (`en`/`km`) + Khmer typography; Audit log helper |
| **Phase 2: Academic Core & Profiles** | Weeks 3–4 | Admin CRUD for Faculties, Majors, Courses, Semesters, Morning/Afternoon Mon–Sat Sections, and Holiday Calendar; Student directory & bilingual monastic/lay profiles with search/filters |
| **Phase 3: Enrollments, CSV & Grading** | Weeks 5–6 | Registrar enrollment workflows; CSV bulk import (Students, Courses, Enrollments) with dry-run validation & error report; Instructor grade entry/submit, Registrar publish/lock/override workflow, 4.0 GPA & retake engine |
| **Phase 4: Outputs, Hardening & UAT** | Weeks 7–8 | WeasyPrint bilingual Khmer/English PDF unofficial transcripts; UTF-8 BOM CSV exports; Admin Audit Log viewer; Responsive mobile QA; Real SBU spreadsheet dry-run migration; Backup/restore test & launch |

### 8.1 Key Risks & Mitigations
1. **Timeline Pressure (4–8 weeks for 1–2 devs):** *Mitigation:* Freeze v1 scope strictly against Section 5. If schedule slips at Week 6, ship English UI with complete Khmer data/PDF support first and finalize secondary Khmer admin labels in Week 8 without delaying launch.
2. **Broken Khmer Script in PDFs or Excel CSVs:** *Mitigation:* Test WeasyPrint Khmer font shaping (complex subscripts like ព្រះសីហនុរាជ and ពុទ្ធិកសាកលវិទ្យាល័យ) in Week 1 with a standalone spike; enforce UTF-8 BOM on all CSV exports.
3. **Messy Legacy University Spreadsheets:** *Mitigation:* Request real anonymized sample spreadsheets from SBU registrars by Week 2 so CSV import validation handles real edge cases (missing emails, mixed date formats, Khmer numeral inputs).
4. **Grade Integrity Disputes:** *Mitigation:* Enforce strict state transitions (`DRAFT` → `SUBMITTED` → `PUBLISHED_LOCKED`) on the backend—never rely solely on frontend button hiding—and make post-lock override reasons mandatory.

---

## 9. Open Items Before Sprint 1 Kickoff

These minor institutional inputs can be confirmed during Week 1 without blocking architecture setup:
1. **Official Visual Assets:** High-resolution SBU university seal/logo and preferred Khmer header font (e.g., *Khmer OS Muol Light*) for the unofficial transcript header.
2. **Student ID Format:** Confirm SBU's exact `student_code` numbering format (e.g., `SBU-{Gen}-{Seq}` or existing IDs preserved directly during CSV migration).
3. **Initial Holiday Seed List:** Confirm the exact list of Cambodian national, Buddhist, and international holidays for the upcoming academic year to pre-populate the Holiday Calendar.
4. **Hosting Target:** Confirm whether the Docker containers will deploy to a local Phnom Penh university server or a cloud VPS (e.g., Singapore region for low Cambodia latency).
