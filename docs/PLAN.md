# Implementation Plan (PLAN): SBU Academic Portal

**Project:** SBU Academic Portal — Preah Sīhanouk Rāja Buddhist University (*ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ*)  
**References:** [docs/PRD.md](./PRD.md) · [docs/DESIGN.md](./DESIGN.md)  
**Team & Budget:** 1–2 Developers · 8-Week MVP (`M0`–`M6`) + v2 Incremental Milestones (`M7`+)  
**Stack:** Next.js (TypeScript) · Python Flask · PostgreSQL 18 · WeasyPrint · Nginx · Docker Compose

---

## 1. Execution Strategy: Vertical Slices & Risk-First Ordering

Every milestone delivers a complete **vertical slice** (**DB + API + UI + Tests**) that runs inside Docker Compose and ends with a live demo—no horizontal "DB-only week" or "UI-only week."

### Why Riskiest Flows Come Early
Instead of leaving complex flows until Week 7–8, we front-load the two highest-risk areas immediately after authentication:
1. **Risk #1 — M2 (Weeks 3–4): Grading State Machine + 4.0 GPA Retake Engine + WeasyPrint Khmer PDF Transcripts.** Proves Khmer complex-script shaping (*ជើងអក្សរ* / stacked vowels) inside Docker and validates the retake/lock math before building peripheral CRUD screens.
2. **Risk #2 — M4 (Week 6): Khmer UTF-8 BOM CSV Bulk Import.** Gets dry-run spreadsheet migration into SBU registrars' hands with two full weeks left to handle real-world messy spreadsheets.

### Milestone Roadmap

| Milestone | Target Window | Vertical Slice Focus | PRD Coverage |
| :--- | :---: | :--- | :--- |
| **M0** | Week 1 (Days 1–4) | Walking Skeleton (Docker, DB, API, UI, 1 test, CI, Deployed) | Foundation + NFR |
| **M1** | Week 2 | Auth, RBAC, Bilingual `EN`/`ខ្មែរ` Shell & Immutable Audit Spine | `FR-01`, `FR-02`, `FR-10` (core) |
| **M2** | Weeks 3–4 | **Riskiest Flow:** Grading Workflow, 4.0 GPA Retakes & Khmer PDF Transcript | `FR-07`, `FR-08` |
| **M3** | Week 5 | SBU Academic Catalog, Monastic/Lay Student Profiles & Enrollments | `FR-03`, `FR-04a/b`, `FR-05` |
| **M4** | Week 6 | **2nd Riskiest Flow:** CSV Bulk Import (Dry-Run Validation & Commit) | `FR-06` |
| **M5** | Week 7 | Holiday-Paused Schedules, UTF-8 BOM CSV Exports & Audit Log Viewer | `FR-04c`, `FR-09`, `FR-10` |
| **M6** | Week 8 | Hardening, Real SBU Migration Dry Run, Backups & Production Launch | `NFRs`, Launch |
| **M7** | v2.1 (Week 9) | **Class Attendance Tracking:** Holiday-Aware Mon–Sat Roll Call, Absence Alerts & CSV Exports | `v2` Attendance (PRD §5) |

### Definition of Done (Applied to Every Milestone)
- Alembic migration applies cleanly from scratch (`alembic upgrade head`) on PostgreSQL 18.
- Flask OpenAPI spec updated and TypeScript types regenerated (`npm run gen:api-types`).
- All new UI labels exist in both `web/messages/en.json` and `web/messages/km.json`.
- CI passes (`pytest`, `eslint`, `tsc --noEmit`, Docker image builds) and staging deployment updates cleanly.

---

## 2. Vertical Slice Milestones

### M0 — Walking Skeleton (Week 1 · Days 1–4)
*Goal: Prove the entire Next.js → Nginx → Flask → PostgreSQL 18 Docker pipeline runs locally, passes CI, and is live on the staging server before writing domain code.*

- **DB:**
  - `db` service running `postgres:18-alpine` (`UTF8`, `pg_trgm` enabled, `uuidv7()` primary keys).
  - Alembic initialized with migration `0001_init_campuses` creating `campuses` and seeding `PP-MAIN` (*ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ — Phnom Penh Main Campus*).
- **API:**
  - Flask app factory (`api/`) with SQLAlchemy 2.x, `APIFlask`/`flask-smorest` OpenAPI export (`/api/v1/openapi.json`), and `GET /api/v1/health` querying `campuses` from PostgreSQL 18.
  - `api/Dockerfile` pre-configured with Pango/Cairo/HarfBuzz + bundled Khmer fonts (`Noto Sans Khmer`, `Noto Serif Khmer`, `Battambang`) ready for WeasyPrint.
- **UI:**
  - Next.js App Router (`web/`) with Tailwind CSS, `next-intl` (`/[locale]` for `en` & `km`), Khmer web font + `line-height: 1.65`, header `EN` ↔ `ខ្មែរ` toggle, and a status landing page displaying the live campus name from `/api/v1/health` via Nginx (`proxy`).
  - `openapi-typescript` script wired to generate `web/src/lib/api-types.d.ts`.
- **Tests, CI & Deployment:**
  - **One automated test:** `api/tests/test_health.py` verifying `GET /api/v1/health` returns `200` with the seeded Phnom Penh campus from PostgreSQL 18.
  - **CI:** `.github/workflows/ci.yml` running PostgreSQL 18 service container + `pytest`, Next.js `lint` + `typecheck`, and Docker build check on every push/PR.
  - **Deployed:** `docker-compose.prod.yml` deployed to the staging VPS/server with HTTPS and verified live healthcheck.

**Demo:** Open the live staging URL in a browser, switch the header toggle between `EN` and `ខ្មែរ` to see *Preah Sīhanouk Rāja Buddhist University / ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ* loaded from PostgreSQL 18 through Nginx + Flask, and show a green GitHub Actions CI run passing the health integration test.

---

### M1 — Auth, RBAC, Bilingual Preferences & Immutable Audit Spine (Week 2)
*Goal: Lock down security, role boundaries, language persistence, and append-only audit logging so every later slice inherits them automatically.*

- **DB:**
  - Migration `0002_auth_and_audit`: `users`, `user_sessions`, `audit_logs`, plus PostgreSQL trigger `trg_audit_logs_immutable` blocking `UPDATE` and `DELETE` on `audit_logs`.
  - Seed script creating 1 `ADMIN`, 1 `INSTRUCTOR`, and 1 `STUDENT` account for `PP-MAIN`.
- **API:**
  - `POST /api/v1/auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password`, `PATCH /auth/me/preferences` (`preferred_locale`).
  - `GET/POST/PATCH /api/v1/admin/users` (create users, force first-login password change, deactivate user & immediately revoke all `user_sessions`).
  - Argon2id password hashing, `HttpOnly` `SameSite=Lax` cookies, `@require_auth` / `@require_role` / `campus_id` scoping middleware, and shared `audit_service.record(...)`.
- **UI:**
  - `/[locale]/login` (bilingual login form with SBU branding), `/[locale]/change-password`.
  - Role-gated dashboard shells (`/admin`, `/instructor`, `/student`) with Next.js middleware redirects.
  - `/[locale]/admin/users` table + Create/Deactivate User modal; header language switcher persisted to `users.preferred_locale`.
- **Tests:**
  - RBAC matrix tests (`401` unauthenticated, `403` cross-role), instant session revocation upon `is_active = false`, and PostgreSQL test confirming `DELETE FROM audit_logs` raises an exception.

**Demo:** Log in as Admin, switch the UI to Khmer (persisting across page reload), create a new Instructor account, sign in as that Instructor in a second browser session, deactivate the Instructor from Admin, and watch the Instructor's next action return `401` immediately while the user-change event is stored immutably in `audit_logs`.

---

### M2 — Riskiest Flow: Grading State Machine, 4.0 GPA Retake Engine & Khmer PDF Transcript (Weeks 3–4)
*Goal: Prove the hardest domain logic (4.0 GPA retakes + locked grade transitions + audited overrides) and highest technical risk (WeasyPrint Khmer script PDF shaping in Docker) end-to-end early.*

- **DB:**
  - Migration `0003_academic_grading_core`: `faculties`, `majors`, `courses`, `semesters`, `sections` (with `CHECK` constraints for `MORNING`/`AFTERNOON`, `MON`–`SAT`, and `grade_status`), `students`, `enrollments` (`UNIQUE (section_id, student_id)`), `grades` (4.0 scale `CHECK`).
  - Rich seed dataset: SBU's 4 faculties, 2 semesters, sample sections, 1 Monk student (*ព្រះភិក្ខុ*) and 1 Lay student—including a retaken course (`F` → `B+`) and a `W` withdrawal to exercise every GPA rule immediately.
- **API:**
  - `GET /sections/{id}/grades`, `PUT /sections/{id}/grades` (bulk draft save, deadline & instructor ownership enforced), `POST /sections/{id}/grades/submit` (`DRAFT` → `SUBMITTED`), `POST /sections/{id}/grades/return` (`SUBMITTED` → `DRAFT`), `POST /sections/{id}/grades/publish-lock` (`SUBMITTED` → `PUBLISHED_LOCKED`).
  - `POST /grades/{id}/override` (Admin only, mandatory `reason`, writes `GRADE_OVERRIDDEN` audit diff).
  - `gpa_service.py`: Term GPA, Cumulative GPA, `W`/`I` exclusion, half-up rounding, chronologically latest GPA-bearing retake rule.
  - `GET /student/me/grades`, `GET /students/{id}/academic-summary`, `GET /student/me/transcript.pdf`, `GET /students/{id}/transcript.pdf` via **WeasyPrint** with bilingual header, Khmer subscripts, `UNOFFICIAL TRANSCRIPT` watermark, monastic/pagoda fields, and `UTC+7` timestamp.
- **UI:**
  - `/[locale]/instructor/sections` + `/[locale]/instructor/sections/[id]/grades` (inline 4.0 grade selectors, Save Draft, Submit Final Grades confirmation).
  - `/[locale]/admin/grades` (filter submitted sections, Return or Publish & Lock, Post-Lock Override modal requiring a reason).
  - `/[locale]/student/grades` (mobile-friendly published semester cards, Term & Cumulative GPA, `(Retake / Replaced)` tags, and **Download Unofficial PDF Transcript** button).
- **Tests:**
  - `pytest` unit suite for `gpa_service` (`A`–`F`, `W`/`I`, multi-retake, retake-with-`W` preserving prior grade, rounding).
  - Integration tests for full grade state machine + student inability to view unpublished `DRAFT`/`SUBMITTED` grades.
  - WeasyPrint PDF smoke test asserting valid `%PDF-` output with Khmer text generated in **< 3 seconds**.

**Demo:** Instructor enters grades for a seeded section and clicks **Submit** (confirming the Student still sees no unpublished grades); Admin clicks **Publish & Lock**; Student opens `/km/student/grades`, verifies the retaken course (`F` → `B+`) replaced the earlier attempt while `W` is excluded from GPA, and downloads a properly shaped bilingual Khmer/English PDF unofficial transcript; Admin executes a post-lock grade override with a mandatory reason and confirms the transcript GPA updates and the before/after diff is recorded in `audit_logs`.

---

### M3 — SBU Academic Catalog, Monastic/Lay Student Profiles & Registrar Enrollments (Week 5)
*Goal: Replace seed-only management with complete Registrar CRUD for SBU's real academic structure, monastic/lay student profiles, and section enrollments.*

- **DB:**
  - Migration `0004_student_search_and_sbu_seed`: `pg_trgm` GIN indexes on `students(full_name_kh)`, `students(full_name_en)`, `students(student_code)`; complete conditional constraints/indexes for `student_type` (`MONK_NOVICE` | `LAY`), `degree_level`, `generation`, `foundation_year_status`, `study_shift`.
- **API:**
  - Full CRUD endpoints: `/faculties`, `/majors`, `/courses`, `/semesters`, `/sections` (rejecting Sunday in `days_of_week` and shifts outside `MORNING`/`AFTERNOON`).
  - `/students` (`GET` paginated + 9 facet filters + Khmer/English search, `POST`, `GET/{id}`, `PATCH/{id}` with automatic `STUDENT_CREATED`/`STUDENT_UPDATED` audit entries) and `GET /student/me/profile`.
  - `/enrollments` (`GET`, `POST` with capacity warning & duplicate/closed-semester guards, `PATCH` for `DROPPED`/`WITHDRAWN`, audited) and `GET /sections/{id}/roster`.
- **UI:**
  - `/[locale]/admin/academic/{faculties,majors,courses}`, `/[locale]/admin/semesters`, `/[locale]/admin/sections`.
  - `/[locale]/admin/students` (TanStack Table with Khmer/English search and multi-facet filters: Faculty, Major, Degree, Generation, Monk vs. Lay, Foundation Year, Shift, Status) + `/admin/students/new` & `/admin/students/[id]` dynamically switching between Monastic (*ព្រះភិក្ខុ/សាមណេរ* + Pagoda) and Lay address fields.
  - `/[locale]/admin/enrollments`, `/[locale]/admin/sections/[id]/roster`, `/[locale]/instructor/sections/[id]/roster`, and mobile-friendly `/[locale]/student/profile`.
- **Tests:**
  - Sunday-schedule rejection, shift validation, Khmer substring search accuracy, duplicate/closed-semester enrollment guards, and audit log assertions on student & enrollment edits.

**Demo:** Admin creates a new course under the Faculty of Pali-Sanskrit & Foreign Languages, opens a Morning Mon–Wed–Fri section, creates a Monk student profile (*ព្រះភិក្ខុ* with pagoda affiliation and Foundation Year in progress), enrolls them into the section, searches for them using Khmer text, and verifies they appear immediately on the Instructor's roster and can view their own bilingual profile on mobile.

---

### M4 — 2nd Riskiest Flow: CSV Bulk Import with Dry-Run Validation (Week 6)
*Goal: Unblock migration off SBU's existing Excel spreadsheets early with forgiving UTF-8 Khmer parsing and clear row-level error reports.*

- **DB:**
  - Migration `0005_csv_import_jobs`: `csv_import_jobs` (`import_type`, `status`, counts, `staged_payload` JSONB, `errors_payload` JSONB, 24-hour expiration).
- **API:**
  - `GET /api/v1/imports/templates/{type}` (`students`, `courses`, `enrollments`) returning UTF-8 BOM CSV templates with bilingual column guide headers.
  - `POST /api/v1/imports/{type}/dry-run` (`utf-8-sig` decoding, Unicode `NFC` normalization, Pydantic + FK validation for `major_code`/`course_code`/`student_code`, duplicate checks).
  - `GET /api/v1/imports/{job_id}/errors.csv` and `POST /api/v1/imports/{job_id}/commit` (`ALL_OR_NOTHING` or `VALID_ONLY` atomic bulk insert + `CSV_IMPORT_COMMITTED` audit record).
- **UI:**
  - `/[locale]/admin/imports`: template download cards, file dropzone, dry-run validation summary (Total / Valid / Error counts), interactive error preview table, **Download Error Report CSV** button, and **Confirm & Commit** selector (`All-or-Nothing` vs. `Valid Rows Only`).
- **Tests:**
  - Excel-exported UTF-8 BOM Khmer CSV tests, mixed valid/invalid row error reporting, rollback verification for `ALL_OR_NOTHING`, and 5,000-row import benchmark (**< 15 seconds**).

**Demo:** Admin downloads the Students CSV template, uploads an Excel-saved Khmer CSV containing 50 valid students and 3 intentionally invalid rows (unknown major, duplicate student code, invalid shift), downloads the row-level Error Report CSV, commits the 50 valid rows, and verifies all 50 students are immediately searchable in `/admin/students` with a single batched audit log entry.

---

### M5 — Holiday-Aware Schedules, UTF-8 BOM CSV Exports & Audit Log Viewer (Week 7)
*Goal: Complete the SBU calendar experience (pausing classes on national/Buddhist/international holidays), registrar/instructor Excel exports, and Admin audit visibility.*

- **DB:**
  - Migration `0006_holidays_and_audit_indexes`: `holidays` table seeded with Cambodian National, Buddhist, and International holidays (Khmer New Year, Visak Bochea, Meak Bochea, Pchum Ben, Water Festival, Independence Day, etc.) + composite index on `audit_logs(campus_id, created_at DESC, entity_type)`.
- **API:**
  - `GET/POST/PATCH/DELETE /api/v1/holidays?from=&to=`.
  - `GET /instructor/me/schedule` & `GET /student/me/schedule` returning Mon–Sat Morning/Afternoon sections overlaid with active holiday date ranges (`is_paused_holiday = true`).
  - `GET /exports/students.csv`, `GET /exports/sections/{id}/roster.csv`, `GET /exports/sections/{id}/grades.csv` (streaming UTF-8 BOM `\xef\xbb\xbf` + CSV formula-injection escaping).
  - `GET /api/v1/audit-logs` (Admin-only paginated filter by date range, actor, action, entity type, or Student ID).
- **UI:**
  - `/[locale]/admin/holidays` CRUD screen with category badges (`NATIONAL`, `BUDDHIST`, `INTERNATIONAL`).
  - `/[locale]/instructor/schedule` and `/[locale]/student/schedule` Mon–Sat timetable grids showing **Paused — Holiday** banners automatically on celebration dates.
  - **Export CSV** buttons on Admin student directory, section rosters, and Instructor grade sheets.
  - `/[locale]/admin/audit-logs` filterable table with an expandable before/after JSON diff drawer.
- **Tests:**
  - Holiday date-overlap schedule tests, CSV BOM byte + formula-injection (`=`, `+`, `-`, `@`) escaping tests, and audit log filtering/RBAC (`403` for non-Admin) tests.

**Demo:** Admin adds Visak Bochea to the Holiday Calendar and opens the Student and Instructor Mon–Sat schedules to show classes automatically marked paused on that date; Instructor exports a Khmer grade sheet CSV and opens it cleanly in Excel with zero garbled characters; Admin opens `/admin/audit-logs`, filters by `GRADE_OVERRIDDEN`, and inspects the before/after JSON diff and reason.

---

### M6 — Hardening, Real SBU Migration Dry Run, Backups & Production Launch (Week 8)
*Goal: Production-harden security, performance, bilingual completeness, real spreadsheet migration, and disaster recovery for Phnom Penh campus launch.*

- **DB & Ops:**
  - Daily automated `pg_dump -Fc` backup job in `docker-compose.prod.yml` writing compressed backups to `/backups/sbu_YYYY-MM-DD.dump` with 30-day retention; documented & tested restore script.
  - PostgreSQL 18 query plan check (`EXPLAIN ANALYZE`) against a synthetic 5,000-student dataset confirming p95 API reads **< 500 ms**.
- **API:**
  - Auth login rate limiting, structured JSON request logging, production Gunicorn worker/timeout tuning, strict TLS/security headers in `nginx.conf`, and CI check enforcing OpenAPI ↔ TypeScript type parity.
- **UI:**
  - Full translation key parity check between `en.json` and `km.json` (zero untranslated keys), official SBU crest/seal & preferred Khmer header font integrated on login & transcripts, responsive QA across mobile (360px) and registrar desktop (1280px+) viewports.
- **Tests & UAT:**
  - Full CI suite green; dry-run import of real anonymized SBU Phnom Penh spreadsheets (students, courses, current-semester enrollments); staging backup-and-restore drill verified; production deployment sign-off.

**Demo:** Run a verified backup-and-restore test on the production Docker Compose stack, import a full batch of real SBU Phnom Penh student/course/enrollment spreadsheets, walk through the complete Admin → Instructor → Student flow in both Khmer and English on desktop and mobile (including PDF transcript download in <3s), and confirm all CI checks and health monitors are green.

---

### M7 — Class Attendance Tracking (v2.1 · Week 9)
*Goal: Deliver mobile-first Mon–Sat holiday-aware roll call for SBU instructors, transparent attendance history for monastic & lay students, proactive at-risk absence alerts for Phnom Penh registrars, and UTF-8 BOM CSV attendance exports.*

- **DB:**
  - Migration `0007_attendance_tracking`: `attendance_sessions` (`campus_id`, `section_id`, `session_date`, `topic_kh`/`topic_en`, `notes`, `recorded_by`, `UNIQUE (section_id, session_date)`) and `attendance_records` (`campus_id`, `attendance_session_id`, `enrollment_id`, `student_id`, `status IN ('PRESENT','LATE','ABSENT','EXCUSED')`, `note`, `marked_by`, `UNIQUE (attendance_session_id, enrollment_id)`), plus composite reporting indexes and idempotent seed sessions.
- **API:**
  - `GET /sections/{id}/attendance/sessions`, `GET/PUT /sections/{id}/attendance/sheet`, `GET /sections/{id}/attendance/summary` enforcing `campus_id`, assigned-instructor ownership, Mon–Sat schedule (`section.days_of_week`, never Sunday), semester bounds, automatic **Holiday Pause** blocking (`409` on active National/Buddhist/International holidays), exact `Decimal` attendance percentages, and append-only `audit_logs` (`ATTENDANCE_RECORDED` / `ATTENDANCE_UPDATED`).
  - `GET /student/me/attendance`, `GET /students/{id}/attendance`, and `GET /admin/attendance/alerts` (campus-wide at-risk student list below 80.00% attendance or with ≥ 3 unexcused absences).
  - `GET /exports/sections/{id}/attendance.csv` and `GET /exports/attendance/alerts.csv` (UTF-8 BOM `\xef\xbb\xbf` + CSV formula-injection escaping).
- **UI:**
  - Mobile-first `/[locale]/instructor/sections/[id]/attendance` one-tap roll call (`Present`/`Late`/`Absent`/`Excused`, "Mark All Present", automatic Holiday Pause banner, section summary & CSV export).
  - Mobile-first `/[locale]/student/attendance` personal attendance rate, at-risk status badge, and chronological session log.
  - `/[locale]/admin/attendance` campus-wide At-Risk Absence Alerts dashboard (filterable by semester, faculty, shift, threshold + CSV export) and `/[locale]/admin/sections/[id]/attendance` oversight view, plus live attendance KPI integration on the shadcn/ui role Overviews.
- **Tests:**
  - Unit & integration `pytest` suites covering Sunday/off-day/holiday-pause blocking, exact `Decimal` percentage & at-risk threshold calculation, RBAC ownership (`401`/`403`), closed-semester instructor lock vs. Admin correction audit logs, UTF-8 BOM CSV exports, OpenAPI 3.1 parity, and 100% EN/KM i18n parity (`check:i18n`).

**Demo:** Instructor opens a Morning Mon–Sat section on mobile, verifies roll call is automatically blocked on a Cambodian holiday date (e.g., Visak Bochea) with a bilingual Holiday Pause banner, records roll call on a valid teaching day (marking one student Absent), and exports the UTF-8 BOM section attendance matrix CSV; Student opens `/km/student/attendance` to view their live attendance percentage and session log; Admin opens `/en/admin/attendance`, filters at-risk students below 80%, drills into the section to correct an attendance entry with an audit log trail, and confirms all CI gates pass green.
