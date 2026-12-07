# System Design Document (DESIGN): SBU Academic Portal

**Project:** SBU Academic Portal — Preah Sīhanouk Rāja Buddhist University (*ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ*)  
**Reference PRD:** [docs/PRD.md](./PRD.md)  
**Version:** 1.0 (MVP)  
**Selected Stack:** Next.js (TypeScript) · Python Flask · PostgreSQL 18 · WeasyPrint · Docker Compose  
**Constraints:** 1–2 Developers · 4–8 Week MVP · Single Campus (Phnom Penh) with `campus_id` readiness · <5,000 Students

---

## 1. Architecture Decision & Trade-Off Mitigation

### 1.1 Selected Stack
- **Frontend (`web`):** Next.js (App Router, TypeScript, Tailwind CSS, `next-intl`, React Hook Form + Zod, TanStack Table)
- **Backend (`api`):** Python 3.12+ with **Flask**, `APIFlask` / `flask-smorest` (OpenAPI 3.1 generation), SQLAlchemy 2.x, Alembic, Pydantic v2, Argon2id (`argon2-cffi`), Gunicorn, **WeasyPrint** (Khmer PDF rendering)
- **Database (`db`):** **PostgreSQL 18** (`UTF8`, `pg_trgm`, `JSONB` audit diffs)
- **Reverse Proxy (`proxy`):** Nginx (same-origin routing: `/api/*` → Flask, `/*` → Next.js)
- **Packaging:** Docker & Docker Compose (deployable to a Phnom Penh campus server or Singapore cloud VPS)

### 1.2 Mitigating the Main Trade-Off
The primary trade-off of Next.js + Flask is maintaining **two runtimes/languages (TypeScript + Python)** and keeping API contracts in sync within 4–8 weeks. We mitigate this via:
1. **Single-Origin Proxy:** Nginx serves both Next.js and Flask under one origin (eliminating CORS configuration issues and enabling strict `HttpOnly` cookie auth).
2. **Generated API Types:** Flask auto-exports `/api/v1/openapi.json`; `web/` runs `openapi-typescript` to generate strongly typed request/response interfaces in one command (`npm run gen:api-types`).
3. **Strict Domain Ownership:** All business rules (RBAC, 4.0 GPA retakes, grade locking, CSV validation, PDF rendering, audit logging) live exclusively in Flask services—Next.js stays a thin, responsive bilingual UI.

---

## 2. Requirement Traceability Matrix (PRD → Screen → API → Data)

Every functional requirement and key non-functional constraint from [PRD.md](./PRD.md) maps directly to its UI screen(s), Flask API endpoint(s), and PostgreSQL 18 table(s):

| Req ID | Requirement Summary | Next.js Screen(s) (`/[locale]/...`) | Flask API Endpoint(s) (`/api/v1/...`) | PostgreSQL 18 Table(s) & Key Columns |
| :--- | :--- | :--- | :--- | :--- |
| **FR-01** | Auth, sessions, RBAC, password reset & immediate deactivation | `/login`, `/change-password`, `/admin/users` | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password`, `POST /admin/users`, `PATCH /admin/users/{id}` | `users` (`id`, `campus_id`, `email`, `password_hash`, `role`, `is_active`, `must_change_password`), `user_sessions` (`id`, `user_id`, `refresh_token_hash`, `revoked_at`, `expires_at`) |
| **FR-02** | Bilingual Khmer/English UI toggle (`i18n`) & Khmer typography | Global header toggle on all pages (`/[locale]/*`) | `PATCH /auth/me/preferences` (`preferred_locale`) + paired `_kh` / `_en` fields across all JSON payloads | `users.preferred_locale` (`en` \| `km`); paired `*_kh`, `*_en` columns on `campuses`, `faculties`, `majors`, `courses`, `students`, `holidays` |
| **FR-03** | Student directory, search/filters, bilingual monastic & lay profiles | `/admin/students`, `/admin/students/new`, `/admin/students/[id]`, `/student/profile` | `GET /students` (search + facet filters + pagination), `POST /students`, `GET /students/{id}`, `PATCH /students/{id}`, `GET /student/me/profile` | `students` (`student_code`, `full_name_kh/en`, `student_type`, `monastic_title_kh/en`, `pagoda_name_kh/en`, `pagoda_province`, `address_kh/en`, `faculty_id`, `major_id`, `degree_level`, `generation`, `study_shift`, `foundation_year_status`, `enrollment_status`) |
| **FR-04a** | Academic catalog (SBU's 4 Faculties, Majors, Courses) | `/admin/academic/faculties`, `/admin/academic/majors`, `/admin/academic/courses` | `GET/POST/PATCH /faculties`, `GET/POST/PATCH /majors`, `GET/POST/PATCH /courses` | `campuses`, `faculties` (`code`, `name_kh/en`), `majors` (`faculty_id`, `code`, `name_kh/en`), `courses` (`major_id`, `course_code`, `title_kh/en`, `credits`) |
| **FR-04b** | Semesters & Morning/Afternoon Mon–Sat Course Sections | `/admin/semesters`, `/admin/sections`, `/instructor/sections`, `/student/schedule` | `GET/POST/PATCH /semesters`, `GET/POST/PATCH /sections`, `GET /instructor/me/sections`, `GET /student/me/schedule` | `semesters` (`academic_year`, `term_number`, `start_date`, `end_date`, `grade_submission_deadline`, `status`), `sections` (`semester_id`, `course_id`, `instructor_id`, `section_code`, `shift`, `days_of_week`, `start_time`, `end_time`, `room`, `max_capacity`, `grade_status`) |
| **FR-04c** | National, Buddhist & International Holiday Calendar (class pause) | `/admin/holidays`, calendar overlay on `/instructor/schedule` & `/student/schedule` | `GET/POST/PATCH/DELETE /holidays?from=&to=` | `holidays` (`campus_id`, `name_kh`, `name_en`, `start_date`, `end_date`, `category`) |
| **FR-05** | Registrar-managed enrollments (enroll, drop, withdraw, capacity checks) | `/admin/enrollments`, `/admin/sections/[id]/roster`, `/instructor/sections/[id]/roster` | `GET/POST /enrollments`, `PATCH /enrollments/{id}` (status: `ENROLLED`/`DROPPED`/`WITHDRAWN`), `GET /sections/{id}/roster` | `enrollments` (`campus_id`, `section_id`, `student_id`, `status`, `enrolled_at`, `dropped_at`) with `UNIQUE (section_id, student_id)` |
| **FR-06** | CSV bulk import (Students, Courses, Enrollments) with dry-run & error report | `/admin/imports` (template download, upload, preview table, commit) | `GET /imports/templates/{type}`, `POST /imports/{type}/dry-run`, `POST /imports/{job_id}/commit`, `GET /imports/{job_id}/errors.csv` | `csv_import_jobs` (`id`, `campus_id`, `import_type`, `actor_user_id`, `status`, `total_rows`, `valid_rows`, `error_rows`, `staged_payload` JSONB, `errors_payload` JSONB) + target tables (`students`, `courses`, `enrollments`) |
| **FR-07a** | Grading state machine (`DRAFT` → `SUBMITTED` → `PUBLISHED_LOCKED`) & audited overrides | `/instructor/sections/[id]/grades`, `/admin/grades` (review/lock/override modal) | `GET /sections/{id}/grades`, `PUT /sections/{id}/grades` (bulk draft save), `POST /sections/{id}/grades/submit`, `POST /sections/{id}/grades/return`, `POST /sections/{id}/grades/publish-lock`, `POST /grades/{id}/override` | `sections.grade_status`, `grades` (`enrollment_id`, `letter_grade`, `grade_points`, `is_published`, `locked_at`, `updated_by`), `audit_logs` |
| **FR-07b** | 4.0 GPA Engine (Term GPA, Cumulative GPA, `W`/`I` exclusion, latest-attempt retake rule) | `/student/grades`, `/admin/students/[id]` (Academic History tab) | `GET /students/{id}/academic-summary`, `GET /student/me/grades` | Derived dynamically (and/or cached per published lock) from `enrollments` + `grades` + `sections` + `courses` + `semesters` |
| **FR-08** | Printable bilingual Khmer/English PDF Unofficial Transcripts | Download button on `/student/grades` & `/admin/students/[id]` | `GET /students/{id}/transcript.pdf`, `GET /student/me/transcript.pdf` | Read-only query over `campuses`, `students`, `faculties`, `majors`, `semesters`, `sections`, `courses`, `enrollments`, `grades` (published only) |
| **FR-09** | UTF-8 BOM CSV exports (students, rosters, grade sheets) | Export buttons on `/admin/students`, `/admin/sections/[id]/roster`, `/instructor/sections/[id]/grades` | `GET /exports/students.csv`, `GET /exports/sections/{id}/roster.csv`, `GET /exports/sections/{id}/grades.csv` | Read-only queries over `students`, `enrollments`, `grades`, `sections`, `courses` |
| **FR-10** | Automated append-only Audit Log & Admin viewer | `/admin/audit-logs` | `GET /audit-logs` (filter by date, actor, action, entity, student) | `audit_logs` (`id`, `campus_id`, `actor_user_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `before_data`, `after_data`, `reason`, `ip_address`, `created_at`) + immutability trigger |
| **NFR** | Healthchecks, container monitoring, rate-limiting & daily DB backups | N/A (Ops / Docker) | `GET /health` (checks Flask + PostgreSQL 18 connectivity) | PostgreSQL 18 `pg_dump` backup volume + Docker `HEALTHCHECK` |

---

## 3. Container & Deployment Architecture

### 3.1 Runtime Topology

```mermaid
flowchart LR
    Client["Browser (Desktop / Mobile) - KH / EN"]
    Nginx["proxy: Nginx (Port 80 / 443)"]
    Web["web: Next.js 15 Standalone (Port 3000)"]
    Api["api: Flask + Gunicorn + WeasyPrint (Port 5000)"]
    Db["db: PostgreSQL 18 (Port 5432)"]
    Backup["backup: Daily pg_dump Cron / Volume"]

    Client --> Nginx
    Nginx -->|"/*"| Web
    Nginx -->|"/api/v1/*"| Api
    Web -->|"SSR internal fetch"| Api
    Api --> Db
    Backup --> Db
```

### 3.2 Monorepo Structure
```text
D:\my_project\
├── docs/
│   ├── PRD.md
│   └── DESIGN.md
├── nginx/
│   └── nginx.conf                 # Reverse proxy (/api/v1 -> api, / -> web)
├── api/                           # Python Flask Backend
│   ├── Dockerfile                 # python:3.12-slim + Pango/Cairo/HarfBuzz + Khmer fonts
│   ├── pyproject.toml
│   ├── migrations/                # Alembic migrations
│   ├── app/
│   │   ├── __init__.py            # App factory, extensions, error handlers
│   │   ├── config.py
│   │   ├── models/                # SQLAlchemy 2.x models
│   │   ├── schemas/               # Pydantic v2 / OpenAPI schemas
│   │   ├── blueprints/            # auth, academic, students, enrollments, grades, imports, exports, transcripts, audit
│   │   ├── services/              # gpa_service, grading_service, import_service, transcript_service, audit_service
│   │   ├── security/              # RBAC decorators, password hashing, JWT/cookie helpers
│   │   └── templates/             # Jinja2 HTML/CSS templates for WeasyPrint Khmer PDF transcripts
│   ├── fonts/                     # Bundled Khmer fonts (NotoSansKhmer, NotoSerifKhmer, Battambang, KhmerOSMuolLight)
│   └── tests/                     # Pytest suite (GPA retakes, RBAC, CSV Khmer BOM, PDF smoke)
├── web/                           # Next.js Frontend
│   ├── Dockerfile                 # Multi-stage node:22-alpine standalone build
│   ├── messages/
│   │   ├── en.json                # English UI strings
│   │   └── km.json                # Khmer UI strings
│   ├── src/
│   │   ├── app/[locale]/          # Next.js App Router pages
│   │   ├── components/            # Shared UI (LanguageToggle, DataTable, ScheduleGrid, StatusBadge)
│   │   ├── lib/
│   │   │   ├── api-client.ts      # Typed fetch wrapper (cookie-based)
│   │   │   └── api-types.d.ts     # Auto-generated from Flask OpenAPI spec
│   │   └── middleware.ts          # next-intl locale routing + auth guard redirect
└── docker-compose.yml
```

---

## 4. Database Schema Design (PostgreSQL 18)

### 4.1 Conventions
- **Primary keys:** `UUID` generated via PostgreSQL 18's built-in `uuidv7()` (time-ordered UUIDs for better B-tree index locality!).
- **Timestamps:** `TIMESTAMPTZ` stored in UTC; formatted in `Asia/Phnom_Penh` (`UTC+7`) on the frontend and PDF transcripts.
- **Multi-campus readiness:** Every institutional table includes `campus_id UUID NOT NULL REFERENCES campuses(id)`.
- **Search indexing:** Enable `CREATE EXTENSION IF NOT EXISTS pg_trgm;` with GIN trigram indexes on `students(full_name_kh)`, `students(full_name_en)`, and `students(student_code)` for fast partial-match Khmer & English lookups.

### 4.2 Core Tables & Key Constraints

1. **`campuses`**: `id`, `code` (`PP-MAIN`), `name_kh`, `name_en`, `address_kh`, `address_en`, `is_active`, `created_at`.
2. **`users`**: `id`, `campus_id`, `email` (`UNIQUE`), `password_hash`, `role` (`CHECK IN ('ADMIN','INSTRUCTOR','STUDENT')`), `full_name_kh`, `full_name_en`, `preferred_locale` (`CHECK IN ('en','km')` default `'km'`), `is_active`, `must_change_password`, `created_at`, `updated_at`.
3. **`user_sessions`**: `id`, `user_id`, `refresh_token_hash`, `ip_address`, `user_agent`, `expires_at`, `revoked_at`, `created_at`. *(Deactivating a user sets `revoked_at = NOW()` on all active sessions.)*
4. **`faculties`**: `id`, `campus_id`, `code`, `name_kh`, `name_en`, `is_active`. `UNIQUE (campus_id, code)`.
5. **`majors`**: `id`, `campus_id`, `faculty_id`, `code`, `name_kh`, `name_en`, `is_active`. `UNIQUE (campus_id, code)`.
6. **`courses`**: `id`, `campus_id`, `major_id`, `course_code`, `title_kh`, `title_en`, `credits NUMERIC(3,1) CHECK (credits > 0 AND credits <= 12.0)`, `is_active`. `UNIQUE (campus_id, course_code)`.
7. **`semesters`**: `id`, `campus_id`, `academic_year` (e.g., `2026-2027`), `term_number` (`CHECK IN (1, 2)`), `start_date`, `end_date`, `grade_submission_deadline TIMESTAMPTZ`, `status` (`CHECK IN ('UPCOMING','ACTIVE','CLOSED')`). `UNIQUE (campus_id, academic_year, term_number)`.
8. **`sections`**: `id`, `campus_id`, `semester_id`, `course_id`, `instructor_id` (`REFERENCES users(id)`), `section_code`, `shift` (`CHECK IN ('MORNING','AFTERNOON')`), `days_of_week TEXT[]` (`CHECK (days_of_week <@ ARRAY['MON','TUE','WED','THU','FRI','SAT']::TEXT[] AND cardinality(days_of_week) >= 1)`), `start_time TIME`, `end_time TIME`, `room`, `max_capacity INT CHECK (max_capacity > 0)`, `grade_status` (`CHECK IN ('DRAFT','SUBMITTED','PUBLISHED_LOCKED')` default `'DRAFT'`).
9. **`holidays`**: `id`, `campus_id`, `name_kh`, `name_en`, `start_date DATE`, `end_date DATE CHECK (end_date >= start_date)`, `category` (`CHECK IN ('NATIONAL','BUDDHIST','INTERNATIONAL')`).
10. **`students`**: `id`, `campus_id`, `user_id` (`UNIQUE`), `student_code`, `full_name_kh`, `full_name_en`, `gender` (`CHECK IN ('MALE','FEMALE','OTHER')`), `date_of_birth DATE`, `phone`, `student_type` (`CHECK IN ('MONK_NOVICE','LAY')`), `monastic_title_kh`, `monastic_title_en`, `pagoda_name_kh`, `pagoda_name_en`, `pagoda_province`, `address_kh`, `address_en`, `emergency_contact_name`, `emergency_contact_phone`, `faculty_id`, `major_id`, `degree_level` (`CHECK IN ('ASSOCIATE','BACHELOR','MASTER','PHD')`), `generation INT CHECK (generation > 0)`, `study_shift` (`CHECK IN ('MORNING','AFTERNOON')`), `foundation_year_status` (`CHECK IN ('IN_PROGRESS','COMPLETED','EXEMPT')`), `enrollment_status` (`CHECK IN ('ACTIVE','ON_LEAVE','GRADUATED','SUSPENDED','WITHDRAWN')`), `admission_date DATE`, `created_at`, `updated_at`. `UNIQUE (campus_id, student_code)`.
11. **`enrollments`**: `id`, `campus_id`, `section_id`, `student_id`, `status` (`CHECK IN ('ENROLLED','DROPPED','WITHDRAWN','COMPLETED')`), `enrolled_at`, `dropped_at`, `created_by`. `UNIQUE (section_id, student_id)`.
12. **`grades`**: `id`, `campus_id`, `enrollment_id` (`UNIQUE`), `letter_grade` (`CHECK IN ('A','A-','B+','B','B-','C+','C','C-','D+','D','F','W','I')`), `grade_points NUMERIC(2,1)` (nullable for `W`/`I`), `is_published BOOLEAN DEFAULT FALSE`, `submitted_at`, `locked_at`, `updated_by`, `updated_at`.
13. **`csv_import_jobs`**: `id`, `campus_id`, `actor_user_id`, `import_type` (`CHECK IN ('STUDENTS','COURSES','ENROLLMENTS')`), `status` (`CHECK IN ('DRY_RUN','COMMITTED','EXPIRED')`), `total_rows`, `valid_rows`, `error_rows`, `staged_payload JSONB`, `errors_payload JSONB`, `created_at`, `committed_at`.
14. **`audit_logs`**: `id`, `campus_id`, `actor_user_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `before_data JSONB`, `after_data JSONB`, `reason TEXT`, `ip_address`, `created_at TIMESTAMPTZ DEFAULT NOW()`.

### 4.3 Audit Log Immutability Trigger (PostgreSQL 18)
```sql
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is append-only: % is forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_immutable
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
```

---

## 5. Key Backend Services & Algorithms (Python Flask)

### 5.1 Authentication & RBAC Enforcement
- **Cookies:** `sbu_access` (`HttpOnly`, `SameSite=Lax`, `Secure` in prod, 15-min JWT containing `sub`, `role`, `campus_id`, `sid`) and `sbu_refresh` (`HttpOnly`, `SameSite=Lax`, `Path=/api/v1/auth/refresh`, 7-day opaque token hashed with SHA-256 in `user_sessions`).
- **Deactivation Check:** On every access token verification (or cached via short TTL / session check), verify `user.is_active == True` and `session.revoked_at IS NULL`.
- **Ownership Middleware:**
  - `INSTRUCTOR` routes always filter `sections.instructor_id == current_user.id`.
  - `STUDENT` routes always resolve `student` strictly from `students.user_id == current_user.id`—never trusting a client-supplied `student_id` on `/student/me/*`.
  - All queries automatically apply `.where(Model.campus_id == current_user.campus_id)`.

### 5.2 4.0 GPA & Retake Engine (`gpa_service.py`)
```text
GRADE_POINTS = {
  "A": 4.0, "A-": 3.7, "B+": 3.3, "B": 3.0, "B-": 2.7,
  "C+": 2.3, "C": 2.0, "C-": 1.7, "D+": 1.3, "D": 1.0, "F": 0.0
}
NON_GPA_GRADES = {"W", "I"}
```
1. Fetch all **published** grades (`grades.is_published = TRUE`) for the student, ordered chronologically by `(semester.start_date ASC, semester.term_number ASC, grades.locked_at ASC)`.
2. **Term GPA** (per semester):
   - Filter semester rows where `letter_grade IN GRADE_POINTS`.
   - `term_gpa = round_half_up(sum(credits * grade_points) / sum(credits), 2)` (returns `None` if 0 GPA credits).
3. **Cumulative GPA & Retake Resolution**:
   - Group all GPA-bearing attempts (`letter_grade IN GRADE_POINTS`) by `course_id`.
   - For each `course_id`, mark the **chronologically latest** GPA-bearing attempt as `is_effective_for_gpa = True` and all earlier attempts for that same `course_id` as `is_replaced_by_retake = True`.
   - Compute `cumulative_gpa` using **only** rows where `is_effective_for_gpa == True`.
   - Compute `total_earned_credits` using rows where `is_effective_for_gpa == True` and `letter_grade != 'F'`.
   - Rows with `W` or `I` never replace an earlier completed grade and are excluded from GPA denominators.

### 5.3 Grading Workflow & Override Rules (`grading_service.py`)
- `PUT /sections/{id}/grades`: allowed only for assigned `INSTRUCTOR` when `section.grade_status == 'DRAFT'` and `now <= semester.grade_submission_deadline` (or `ADMIN` anytime before `PUBLISHED_LOCKED`).
- `POST /sections/{id}/grades/submit`: validates every `ENROLLED` student in the section has a valid grade (or explicit `I`/`W`), transitions `DRAFT` → `SUBMITTED`, writes `GRADE_SUBMITTED` audit row.
- `POST /sections/{id}/grades/return`: `ADMIN` transitions `SUBMITTED` → `DRAFT` with optional comment so instructor can revise.
- `POST /sections/{id}/grades/publish-lock`: `ADMIN` transitions `SUBMITTED` → `PUBLISHED_LOCKED`, sets `grades.is_published = TRUE`, `grades.locked_at = NOW()`, writes `GRADE_LOCKED` audit row.
- `POST /grades/{id}/override`: `ADMIN` only, requires non-empty `reason` (>= 5 chars), updates `letter_grade` and `grade_points`, writes `GRADE_OVERRIDDEN` audit row containing `before_data` and `after_data`.

### 5.4 CSV Bulk Import & UTF-8 BOM Exports (`import_service.py`, `export_service.py`)
- **Import decoding:** Always open uploaded CSV bytes with `utf-8-sig` (gracefully strips Excel's UTF-8 BOM) and normalize Khmer Unicode (`NFC`) + trim whitespace.
- **Dry-run staging:** Store validated rows and row-level errors (`row_number`, `field`, `error_message_en`, `error_message_kh`) in `csv_import_jobs` (auto-expired after 24 hours).
- **Commit modes:** `mode=ALL_OR_NOTHING` (aborts if `error_rows > 0`) or `mode=VALID_ONLY` (bulk inserts valid rows inside a single DB transaction using SQLAlchemy bulk operations, then writes one `CSV_IMPORT_COMMITTED` audit entry).
- **Exports:** Stream responses with `Content-Type: text/csv; charset=utf-8`, prepend `\xef\xbb\xbf` (UTF-8 BOM) for Excel Khmer compatibility, and prefix any string cell starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a single quote `'` to block formula injection.

### 5.5 Bilingual Khmer PDF Transcripts (`transcript_service.py`)
- Uses **WeasyPrint** backed by system Pango + HarfBuzz inside the Flask Docker container.
- Dockerfile installs `libpango-1.0-0`, `libharfbuzz0b`, `libpangoft2-1.0-0`, `libgdk-pixbuf-2.0-0`, and registers bundled Khmer fonts (`fonts/`) via `fc-cache -f`.
- Renders a Jinja2 HTML/CSS template with:
  - `@page { size: A4; margin: 16mm; }`
  - Diagonal faint watermark: `UNOFFICIAL TRANSCRIPT • ព្រឹត្តិបត្រពិន្ទុក្រៅផ្លូវការ`
  - Bilingual SBU header, student profile block (conditionally showing monastic title & pagoda when `student_type == 'MONK_NOVICE'`), semester tables with `(Retake / Replaced)` tags, cumulative GPA summary, and Phnom Penh (`UTC+7`) generation timestamp.

---

## 6. Frontend Design (Next.js App Router + Bilingual i18n)

### 6.1 Route Map & Role Layouts
- `/(public)/[locale]/login` — Bilingual login form with SBU branding.
- `/[locale]/admin/*` — Sidebar layout optimized for desktop registrars (collapsible drawer on mobile):
  - `dashboard`, `students`, `students/new`, `students/[id]`, `academic/faculties`, `academic/majors`, `academic/courses`, `semesters`, `sections`, `holidays`, `enrollments`, `imports`, `grades`, `audit-logs`, `users`.
- `/[locale]/instructor/*` — Clean card/table layout:
  - `sections` (assigned Morning/Afternoon Mon–Sat sections), `sections/[id]/roster`, `sections/[id]/grades` (inline keyboard-friendly grade dropdowns + Submit modal), `schedule` (with holiday pause badges).
- `/[locale]/student/*` — Mobile-first responsive layout:
  - `profile` (bilingual + monastic/lay info + Foundation Year badge), `schedule` (Mon–Sat Morning/Afternoon timetable with National/Buddhist/International holiday pause alerts), `grades` (published semester cards, Term & Cumulative GPA, one-click PDF transcript download).

### 6.2 Bilingual Khmer & English UX Rules
- Powered by `next-intl` with `messages/en.json` and `messages/km.json`.
- Helper `localize(item, "name", locale)` returns `item.name_kh` when `locale === "km"` (falling back to `item.name_en` if blank) and vice versa.
- Root layout applies `.font-khmer` (`Kantumruy Pro` / `Noto Sans Khmer`, `line-height: 1.65`) whenever `locale === "km"` so Khmer subscripts and vowels never clip inside buttons, inputs, or table rows.

---

## 7. Verification, Security & Operations Checklist

### 7.1 Automated Tests (Minimum v1 Bar)
- **Unit tests (`pytest`):**
  - 4.0 GPA calculator: `A`–`F` weighting, `W`/`I` exclusion, half-up rounding, multi-retake latest-attempt logic, retake-with-`W` preserving prior grade.
  - Section validation: rejecting Sunday in `days_of_week` and rejecting invalid shifts outside `MORNING`/`AFTERNOON`.
  - CSV sanitizer: UTF-8 BOM decoding, Khmer NFC normalization, formula-injection escaping.
- **Integration tests (`pytest` + test PostgreSQL 18 DB):**
  - RBAC matrix: verifying `401` unauthenticated and `403` cross-role/cross-student access on all protected endpoints.
  - Full grade lifecycle (`DRAFT` → `SUBMITTED` → `PUBLISHED_LOCKED` → `OVERRIDE` with audit trail verification).
  - Audit log immutability trigger (`UPDATE`/`DELETE` raises DB exception).
  - WeasyPrint PDF smoke test: confirms valid `%PDF-` bytes generated with Khmer characters (*ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ*) in < 3 seconds.

### 7.2 Backup & Deployment
- `docker-compose.prod.yml` mounts a host volume for PostgreSQL 18 data and runs a daily scheduled `pg_dump -Fc` backup compressed to `/backups/sbu_YYYY-MM-DD.dump` with 30-day rotation.
- Production `.env` injects `SECRET_KEY`, `JWT_SECRET_KEY`, `DATABASE_URL`, and `COOKIE_SECURE=true` (never committed to Git).
