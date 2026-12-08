# Tasks: SBU Academic Portal (`M0`–`M2`)

**Milestones:** [PLAN M0 — Walking Skeleton](./PLAN.md#m0--walking-skeleton-week-1--days-14) (Complete) · [PLAN M1 — Auth, RBAC, Bilingual Preferences & Immutable Audit Spine](./PLAN.md#m1--auth-rbac-bilingual-preferences--immutable-audit-spine-week-2) (Complete) · [PLAN M2 — Grading State Machine, 4.0 GPA Retake Engine & Khmer PDF Transcript](./PLAN.md#m2--riskiest-flow-grading-state-machine-40-gpa-retake-engine--khmer-pdf-transcript-weeks-34)  
**Scope:** M0 (complete) + M1 (complete) + M2 (Grading Workflow, 4.0 GPA Retakes & WeasyPrint Khmer PDF Transcripts)  
**Locked Choices:** Plain Flask + `pip` + `requirements.txt` + manual `api/openapi.yaml` · GitHub Actions CI · Managed Docker PaaS (Render / Railway / Fly.io)  
**Total Estimate:** M0 ~8.25h (9 tasks · complete) · M1 ~8.5h (9 tasks · complete) · M2 ~10.5h (11 tasks · 45–60 min each)

---

## M0 — Walking Skeleton (Complete)

---

### [x] M0-T1: Repo Hygiene, Env Template & Local Docker Compose (PostgreSQL 18 + Nginx)
- **Estimate:** 45 min
- **Files (4):** `.gitignore`, `.env.example`, `docker-compose.yml`, `nginx/nginx.conf`
- **Links:** [PRD §6.1](./PRD.md#61-system-architecture) · [PRD §7 NFR](./PRD.md#7-non-functional-requirements-nfrs) · [DESIGN §3.1](./DESIGN.md#31-runtime-topology) · [DESIGN §3.2](./DESIGN.md#32-monorepo-structure)
- **Work:**
  - Add `.gitignore` (Python/Node/Docker/env ignores) and `.env.example` (`POSTGRES_*`, `DATABASE_URL`, `FLASK_ENV`, `INTERNAL_API_URL`, `PORT`).
  - Configure `docker-compose.yml` with `db` (`postgres:18-alpine`, `UTF8`, named volume, `pg_isready` healthcheck), `api`, `web`, and `proxy` (Nginx).
  - Write `nginx/nginx.conf` routing `/api/v1/*` → `api:5000` and `/*` → `web:3000` under one origin.
- **Done when:** `docker compose up -d db` reaches `healthy`, and `docker compose exec db psql -U sbu -d sbu_portal -c "SELECT version(), uuidv7();"` outputs PostgreSQL 18 and a valid UUIDv7.

---

### [x] M0-T2: Plain Flask Skeleton, `requirements.txt` & Docker Image with Khmer Fonts
- **Estimate:** 60 min
- **Files (5):** `api/requirements.txt`, `api/Dockerfile`, `api/app/__init__.py`, `api/app/config.py`, `api/wsgi.py`
- **Work:**
  - Pin `Flask`, `SQLAlchemy`, `psycopg[binary]`, `alembic`, `PyYAML`, `gunicorn`, `weasyprint`, and `pytest` in `api/requirements.txt`.
  - Write `api/Dockerfile` (`python:3.12-slim`) installing Pango/Cairo/HarfBuzz system libs + Khmer Noto fonts (`fonts-noto-core`, `fc-cache -f`) so WeasyPrint Khmer shaping works from Day 1.
  - Implement Flask app factory (`create_app()`) with SQLAlchemy engine/session setup in `api/app/__init__.py`, env config in `api/app/config.py`, and Gunicorn target in `api/wsgi.py`.
- **Done when:** `docker compose build api` succeeds, `docker compose run --rm api fc-list :lang=km` lists at least one Khmer font, and `docker compose run --rm api python -c "import flask, weasyprint; print('ok')"` prints `ok` with exit code `0`.

---

### [x] M0-T3: `campuses` Table, Alembic Migration `0001` & Idempotent Phnom Penh Seed
- **Estimate:** 60 min
- **Files (5):** `api/alembic.ini`, `api/migrations/env.py`, `api/migrations/versions/0001_init_campuses.py`, `api/app/models/campus.py`, `api/app/seed.py`
- **Work:**
  - Configure Alembic to read `DATABASE_URL` and target SQLAlchemy metadata.
  - Define `Campus` model (`id` UUID default `uuidv7()`, `code`, `name_kh`, `name_en`, `address_kh`, `address_en`, `is_active`, `created_at`).
  - Write migration `0001_init_campuses.py` enabling `pg_trgm` and creating `campuses`.
  - Write idempotent `api/app/seed.py` upserting `PP-MAIN` (*ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ* / *Preah Sīhanouk Rāja Buddhist University — Phnom Penh Main Campus*).
- **Done when:** Running `alembic upgrade head && python -m app.seed && python -m app.seed` inside the `api` container exits `0`, and `SELECT code, name_kh FROM campuses;` returns exactly 1 row (`PP-MAIN`, `ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ`).

---

### [x] M0-T4: Health Endpoint, Manual OpenAPI Spec & First Pytest Integration Test
- **Estimate:** 60 min
- **Files (5):** `api/app/blueprints/health.py`, `api/openapi.yaml`, `api/tests/conftest.py`, `api/tests/test_health.py`, `api/app/__init__.py`
- **Work:**
  - Implement `GET /api/v1/health` (queries `campuses` for `PP-MAIN`, returns `{ "status": "ok", "db": "ok", "campus": { "code", "name_kh", "name_en" } }`) and `GET /api/v1/openapi.yaml`.
  - Author manual OpenAPI 3.1 schema for `/api/v1/health` in `api/openapi.yaml` and register the blueprint in `api/app/__init__.py`.
  - Write `api/tests/conftest.py` and `api/tests/test_health.py` verifying HTTP `200` and the seeded Phnom Penh campus payload against PostgreSQL 18.
- **Done when:** `docker compose exec api pytest tests/test_health.py` outputs `1 passed`, and `curl -sf http://localhost/api/v1/health` returns HTTP `200` containing `"PP-MAIN"` and `"ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ"`.

---

### [x] M0-T5: Next.js Standalone Scaffold, Docker Build & OpenAPI Type Generation
- **Estimate:** 60 min
- **Files (5):** `web/package.json`, `web/next.config.ts`, `web/tsconfig.json`, `web/Dockerfile`, `web/src/lib/api-client.ts`
- **Work:**
  - Initialize Next.js App Router + TypeScript + Tailwind CSS + `next-intl` + `openapi-typescript`.
  - Configure `output: "standalone"` and same-origin rewrite `/api/v1/:path*` → `${INTERNAL_API_URL}/api/v1/:path*` in `web/next.config.ts` (so Managed PaaS keeps API cookies same-origin without a separate Nginx container).
  - Add `gen:api-types` script (`openapi-typescript ../api/openapi.yaml -o src/lib/api-types.d.ts`), write typed `web/src/lib/api-client.ts`, and create multi-stage `web/Dockerfile` (`node:22-alpine`).
- **Done when:** Running `npm run gen:api-types && npm run typecheck && npm run lint` in `web/` exits `0`, and `docker compose build web` completes without errors.

---

### [x] M0-T6: `next-intl` Bilingual Routing (`en` / `km`), Middleware & Translation Files
- **Estimate:** 45 min
- **Files (5):** `web/messages/en.json`, `web/messages/km.json`, `web/src/i18n/routing.ts`, `web/src/i18n/request.ts`, `web/src/middleware.ts`
- **Work:**
  - Configure `next-intl` routing for `locales: ["en", "km"]` with default locale `"km"`.
  - Create matching initial keys in `en.json` and `km.json` (university title, header toggle labels, system health labels, Phnom Penh campus subtitle).
  - Wire `web/src/middleware.ts` to redirect `/` to `/km` (or last cookie locale).
- **Done when:** `npm run typecheck` exits `0`, and requesting `http://localhost/` redirects (`307`) to `/km` while `/en` resolves cleanly with English strings.

---

### [x] M0-T7: Bilingual Root Layout, Khmer Typography, Header Toggle & Live Health Page
- **Estimate:** 60 min
- **Files (4):** `web/src/app/globals.css`, `web/src/components/LanguageToggle.tsx`, `web/src/app/[locale]/layout.tsx`, `web/src/app/[locale]/page.tsx`
- **Work:**
  - Load `Kantumruy Pro` (Khmer) + `Inter` (English) and define `.font-khmer` (`line-height: 1.65`) in `globals.css` / `layout.tsx`.
  - Build `LanguageToggle.tsx` switching cleanly between `/en` and `/km` in the top navigation bar.
  - Build `/[locale]/page.tsx` fetching `/api/v1/health` and displaying live PostgreSQL 18 + Flask status and the localized Phnom Penh campus name.
- **Done when:** `docker compose up -d` starts all 4 services, visiting `http://localhost/en` shows *Preah Sīhanouk Rāja Buddhist University* + `DB: ok`, clicking `ខ្មែរ` switches to `/km` showing *ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ* with unclipped Khmer subscripts and zero browser console errors.

---

### [x] M0-T8: GitHub Actions CI Workflow (Pytest + Next.js Checks + Docker Build)
- **Estimate:** 45 min
- **Files (2):** `.github/workflows/ci.yml`, `api/pytest.ini`
- **Work:**
  - Create `api/pytest.ini` setting default test paths and quiet flags.
  - Author `.github/workflows/ci.yml` triggered on push/PR to `main` with 3 jobs:
    1. `api-test`: `postgres:18-alpine` service → install `api/requirements.txt` → `alembic upgrade head` → `python -m app.seed` → `pytest`.
    2. `web-check`: install `web/` deps → `npm run gen:api-types` → `npm run typecheck` → `npm run lint`.
    3. `docker-build`: build `api/Dockerfile` and `web/Dockerfile`.
- **Done when:** Pushing to GitHub triggers `.github/workflows/ci.yml` and all 3 jobs (`api-test`, `web-check`, `docker-build`) pass green.

---

### [x] M0-T9: Managed Docker PaaS Staging Deploy Config & Live Verification
- **Estimate:** 60 min
- **Files (3):** `api/entrypoint.sh`, `render.yaml`, `docs/DEPLOY.md`
- **Work:**
  - Add `api/entrypoint.sh` that runs `alembic upgrade head`, `python -m app.seed`, and starts Gunicorn bound to `0.0.0.0:${PORT:-5000}`.
  - Add `render.yaml` Blueprint wiring `sbu-db` (PostgreSQL 18), `sbu-api` (`api/Dockerfile`), and `sbu-web` (`web/Dockerfile` with `INTERNAL_API_URL` pointing to `sbu-api`).
  - Document the exact environment variables and deploy steps for Render, Railway, and Fly.io in `docs/DEPLOY.md`.
- **Done when:** Staging deploys over HTTPS on the chosen PaaS, `curl -sf https://<staging-url>/api/v1/health` returns `200` with `"PP-MAIN"`, and opening `https://<staging-url>/km` and `/en` renders the live campus status page with zero console/network errors.

---

### M0 Milestone Exit Demo
> **Demo:** Open the live staging URL on the Managed Docker PaaS, toggle `EN` ↔ `ខ្មែរ` in the header to verify *Preah Sīhanouk Rāja Buddhist University / ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ* renders live from PostgreSQL 18 via Flask + Next.js, and show the green GitHub Actions CI run executing `pytest`, `typecheck`, `lint`, and Docker builds.

---

## M1 — Auth, RBAC, Bilingual Preferences & Immutable Audit Spine

**Milestone:** [PLAN M1 — Auth, RBAC, Bilingual Preferences & Immutable Audit Spine (Week 2)](./PLAN.md#m1--auth-rbac-bilingual-preferences--immutable-audit-spine-week-2)  
**PRD Coverage:** `FR-01` (Auth, Sessions, RBAC), `FR-02` (Persistent Bilingual Preferences), `FR-10` (Core Immutable Audit Spine)  
**New Dependencies (confirm before M1-T1 / M1-T6):** Backend `argon2-cffi`, `PyJWT`, `pydantic` · Frontend `zod`

---

### [x] M1-T1: Auth Dependencies, Security Config & Password/JWT/Cookie Helpers
- **Estimate:** 50 min
- **Files (5):** `api/requirements.txt`, `api/app/config.py`, `.env.example`, `api/app/security/__init__.py`, `api/app/security/tokens.py`
- **Links:** [PRD FR-01](./PRD.md#fr-01-authentication--session-security) · [DESIGN §5.1](./DESIGN.md#51-authentication--rbac-enforcement)
- **Work:**
  - Pin `argon2-cffi`, `PyJWT`, and `pydantic` in `api/requirements.txt` (after user confirmation).
  - Add `JWT_SECRET_KEY`, `COOKIE_SECURE`, `ACCESS_TOKEN_TTL_MINUTES` (15), and `REFRESH_TOKEN_TTL_DAYS` (7) to `api/app/config.py` and `.env.example`.
  - Implement Argon2id password hashing/verification, JWT access-token encode/decode (`sub`, `role`, `campus_id`, `sid`), opaque refresh-token generator + SHA-256 hasher, and `HttpOnly` `SameSite=Lax` cookie setters/clearers (`sbu_access`, `sbu_refresh` with `Path=/api/v1/auth/refresh`).
- **Done when:** `docker compose build api` succeeds, and unit tests for password hashing, JWT round-trip/expiry, and refresh-token SHA-256 hashing pass under `docker compose exec api pytest`.

---

### [x] M1-T2: `users`, `user_sessions`, `audit_logs` Models, Migration `0002` & Seed Accounts
- **Estimate:** 60 min
- **Files (5):** `api/app/models/user.py`, `api/app/models/audit_log.py`, `api/app/models/__init__.py`, `api/migrations/versions/0002_auth_and_audit.py`, `api/app/seed.py`
- **Links:** [DESIGN §4.2](./DESIGN.md#42-core-tables--key-constraints) · [DESIGN §4.3](./DESIGN.md#43-audit-log-immutability-trigger-postgresql-18)
- **Work:**
  - Define SQLAlchemy 2.x models: `User`, `UserSession`, and `AuditLog` (`uuidv7()` PKs, `campus_id` FK, `CHECK` constraints for `role` and `preferred_locale`, `JSONB` `before_data`/`after_data`).
  - Author migration `0002_auth_and_audit.py` creating `users`, `user_sessions`, `audit_logs`, plus trigger `trg_audit_logs_immutable` blocking `UPDATE` and `DELETE` on `audit_logs`.
  - Extend idempotent `api/app/seed.py` to upsert 1 `ADMIN`, 1 `INSTRUCTOR`, and 1 `STUDENT` development account for `PP-MAIN` (with Argon2id hashes).
- **Done when:** `docker compose exec api sh -c "alembic upgrade head && alembic check && python -m app.seed && python -m app.seed"` exits `0`, and `SELECT email, role FROM users;` returns exactly 3 seeded `PP-MAIN` accounts.

---

### [x] M1-T3: Append-Only Audit Service & RBAC / `campus_id` Middleware Decorators
- **Estimate:** 60 min
- **Files (3):** `api/app/services/audit_service.py`, `api/app/security/rbac.py`, `api/tests/test_audit_immutability.py`
- **Links:** [PRD FR-01](./PRD.md#fr-01-authentication--session-security) · [PRD FR-10](./PRD.md#fr-10-automated-audit-log) · [DESIGN §5.1](./DESIGN.md#51-authentication--rbac-enforcement)
- **Work:**
  - Implement shared `audit_service.record(session, *, campus_id, actor_user_id, actor_role, action, entity_type, entity_id, before_data=None, after_data=None, reason=None, ip_address=None)`.
  - Implement `@require_auth` and `@require_role(*roles)` decorators validating `sbu_access` JWT, verifying `user.is_active == True` and `session.revoked_at IS NULL` in PostgreSQL, and binding `g.current_user`, `g.current_session`, and `g.campus_id`.
  - Write `api/tests/test_audit_immutability.py` confirming `audit_service.record` inserts cleanly and PostgreSQL raises an exception on `UPDATE` or `DELETE` against `audit_logs`.
- **Done when:** `docker compose exec api pytest tests/test_audit_immutability.py` passes green.

---

### [x] M1-T4: Auth Endpoints (`login`, `refresh`, `logout`, `me`, `change-password`, `me/preferences`)
- **Estimate:** 60 min
- **Files (4):** `api/app/schemas/auth.py`, `api/app/blueprints/auth.py`, `api/app/__init__.py`, `api/tests/test_auth.py`
- **Links:** [PRD FR-01](./PRD.md#fr-01-authentication--session-security) · [PRD FR-02](./PRD.md#fr-02-bilingual-ui-khmer--english-i18n) · [DESIGN §2](./DESIGN.md#2-requirement-traceability-matrix-prd--screen--api--data)
- **Work:**
  - Create Pydantic request validation schemas in `api/app/schemas/auth.py`.
  - Implement `POST /api/v1/auth/login` (sets `sbu_access` + `sbu_refresh`, creates `user_sessions` row), `POST /api/v1/auth/refresh` (rotates opaque refresh token), `POST /api/v1/auth/logout` (revokes session & clears cookies), `GET /api/v1/auth/me`, `POST /api/v1/auth/change-password` (verifies current password, clears `must_change_password`), and `PATCH /api/v1/auth/me/preferences` (`preferred_locale`: `"en"` | `"km"`).
  - Register `auth_bp` in `api/app/__init__.py` and write integration tests in `api/tests/test_auth.py`.
- **Done when:** `docker compose exec api pytest tests/test_auth.py` passes green (covering login, cookie flags, refresh rotation, logout revocation, password change, and locale persistence).

---

### [x] M1-T5: Admin User Management API (`GET/POST/PATCH /api/v1/admin/users`) & RBAC Matrix Tests
- **Estimate:** 60 min
- **Files (4):** `api/app/schemas/admin_users.py`, `api/app/blueprints/admin_users.py`, `api/app/__init__.py`, `api/tests/test_admin_users_rbac.py`
- **Links:** [PRD §2.2 RBAC](./PRD.md#22-rbac-permissions-matrix) · [PRD FR-01](./PRD.md#fr-01-authentication--session-security) · [PRD FR-10](./PRD.md#fr-10-automated-audit-log)
- **Work:**
  - Implement `ADMIN`-only `GET /api/v1/admin/users` (scoped by `g.campus_id`), `POST /api/v1/admin/users` (creates user with temporary password + `must_change_password = True`, writes `USER_CREATED` audit log), and `PATCH /api/v1/admin/users/{id}` (updates role/names/active status or resets password; setting `is_active = False` immediately sets `revoked_at = NOW()` on all active `user_sessions` and writes `USER_UPDATED` / `USER_DEACTIVATED` audit log with before/after JSONB).
  - Write `api/tests/test_admin_users_rbac.py` verifying `401` unauthenticated, `403` for `INSTRUCTOR`/`STUDENT`, and immediate `401` for a deactivated user's existing access cookie.
- **Done when:** `docker compose exec api pytest` runs the full backend suite green with all RBAC and revocation assertions passing.

---

### [x] M1-T6: OpenAPI 3.1 Spec Sync, Generated Web Types & Zod Client Setup
- **Estimate:** 45 min
- **Files (4):** `api/openapi.yaml`, `web/package.json`, `web/src/lib/api-types.d.ts`, `web/src/lib/api-client.ts`
- **Links:** [DESIGN §1.2](./DESIGN.md#12-mitigating-the-main-trade-off) · [AGENTS.md](../AGENTS.md)
- **Work:**
  - Document all `/api/v1/auth/*` and `/api/v1/admin/users*` endpoints and schemas in `api/openapi.yaml`.
  - Add `zod` to `web/package.json` (after user confirmation) and regenerate `web/src/lib/api-types.d.ts` via `npm --prefix web run gen:api-types`.
  - Add typed auth and admin-user API helpers (`login`, `logout`, `refreshSession`, `getMe`, `changePassword`, `updatePreferences`, `listUsers`, `createUser`, `updateUser`) in `web/src/lib/api-client.ts` (including server-side cookie forwarding for SSR).
- **Done when:** `npm --prefix web run gen:api-types && npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M1-T7: Bilingual Login & Change-Password Screens (`/[locale]/login`, `/[locale]/change-password`)
- **Estimate:** 60 min
- **Files (4):** `web/messages/en.json`, `web/messages/km.json`, `web/src/app/[locale]/login/page.tsx`, `web/src/app/[locale]/change-password/page.tsx`
- **Links:** [PRD FR-01](./PRD.md#fr-01-authentication--session-security) · [PRD FR-02](./PRD.md#fr-02-bilingual-ui-khmer--english-i18n) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Add matching English and Khmer translation keys for login, change-password, navigation shells, and admin user management in `web/messages/en.json` and `web/messages/km.json` (100% key parity).
  - Build Zod-validated `/[locale]/login` (bilingual SBU branding, redirects to `/[locale]/change-password` if `must_change_password` else role home `/admin`, `/instructor`, `/student`) and `/[locale]/change-password`.
- **Done when:** `npm --prefix web run typecheck && npm --prefix web run lint` exits `0`, key parity passes, and signing in as each seeded role on `/en/login` and `/km/login` sets `HttpOnly` cookies and routes cleanly.

---

### [x] M1-T8: Route Guards, Role Dashboard Shells & Persistent Language Switcher
- **Estimate:** 60 min
- **Files (6):** `web/src/middleware.ts`, `web/src/components/LanguageToggle.tsx`, `web/src/components/AppShell.tsx`, `web/src/app/[locale]/admin/page.tsx`, `web/src/app/[locale]/instructor/page.tsx`, `web/src/app/[locale]/student/page.tsx`
- **Links:** [PRD FR-01](./PRD.md#fr-01-authentication--session-security) · [PRD FR-02](./PRD.md#fr-02-bilingual-ui-khmer--english-i18n) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Update `web/src/middleware.ts` + server-side auth check helper so unauthenticated visits to `/[locale]/(admin|instructor|student|change-password)` redirect to `/[locale]/login` and cross-role access redirects to the user's own role shell (server RBAC remains authoritative).
  - Update `LanguageToggle.tsx` to call `PATCH /api/v1/auth/me/preferences` when authenticated so `users.preferred_locale` persists across reloads and logins.
  - Build responsive `AppShell.tsx` (role navigation + logout button + `LanguageToggle`) and initial `/admin`, `/instructor`, `/student` dashboard shells.
- **Done when:** Unauthenticated `/en/admin` redirects to `/en/login`; logging in as `INSTRUCTOR` cannot access `/en/admin`; toggling `EN` ↔ `ខ្មែរ` while logged in persists `preferred_locale` in PostgreSQL across reload.

---

### [x] M1-T9: Admin Users Management UI (`/[locale]/admin/users`) & M1 End-to-End Verification
- **Estimate:** 60 min
- **Files (2):** `web/src/app/[locale]/admin/users/page.tsx`, `web/src/components/admin/UserManagementClient.tsx`
- **Links:** [PRD FR-01](./PRD.md#fr-01-authentication--session-security) · [PLAN M1 Demo](./PLAN.md#m1--auth-rbac-bilingual-preferences--immutable-audit-spine-week-2)
- **Work:**
  - Build `/[locale]/admin/users` displaying all `PP-MAIN` users with role/status badges, a Zod-validated **Create User** modal (email, Khmer/English name, role, temporary password), and **Deactivate / Reactivate** toggle with confirmation.
  - Run full verification (`docker compose up -d --build`, `docker compose exec api pytest`, `npm --prefix web run gen:api-types && npm --prefix web run typecheck && npm --prefix web run lint`) and walk through the full M1 Exit Demo.
- **Done when:** Admin creates a new Instructor in `/km/admin/users`, signs in as that Instructor, deactivates them from Admin, confirms the Instructor's next request returns `401` immediately, and verifies the immutable `USER_CREATED` / `USER_DEACTIVATED` rows in `audit_logs`.

---

### M1 Milestone Exit Demo
> **Demo:** Log in as Admin, switch the UI to Khmer (persisting across page reload), create a new Instructor account, sign in as that Instructor in a second browser session, deactivate the Instructor from Admin, and watch the Instructor's next action return `401` immediately while the user-change event is stored immutably in `audit_logs`.

---

## M2 — Riskiest Flow: Grading State Machine, 4.0 GPA Retake Engine & Khmer PDF Transcript

**Milestone:** [PLAN M2 — Grading State Machine, 4.0 GPA Retake Engine & Khmer PDF Transcript (Weeks 3–4)](./PLAN.md#m2--riskiest-flow-grading-state-machine-40-gpa-retake-engine--khmer-pdf-transcript-weeks-34)  
**PRD Coverage:** `FR-07` (Grading Workflow & 4.0 GPA Retake Engine), `FR-08` (Printable Bilingual Khmer/English PDF Unofficial Transcripts)  
**New Dependencies:** None (WeasyPrint, Jinja2, SQLAlchemy, Pydantic, Khmer Noto fonts, and Zod are already installed)

---

### [x] M2-T1: Academic & Grading Core ORM Models (`faculties` → `grades`)
- **Estimate:** 60 min
- **Files (4):** `api/app/models/academic.py`, `api/app/models/student.py`, `api/app/models/grading.py`, `api/app/models/__init__.py`
- **Links:** [PRD §3.2–§3.4](./PRD.md#32-academic-hierarchy) · [DESIGN §4.2](./DESIGN.md#42-core-tables--key-constraints)
- **Work:**
  - Define SQLAlchemy 2.x models with `uuidv7()` PKs and mandatory `campus_id` FKs:
    - `api/app/models/academic.py`: `Faculty`, `Major`, `Course` (`credits NUMERIC(3,1)`), `Semester` (`term_number IN (1,2)`, `status`), `Section` (`shift IN ('MORNING','AFTERNOON')`, `days_of_week TEXT[]` subset of `MON`–`SAT`, `grade_status IN ('DRAFT','SUBMITTED','PUBLISHED_LOCKED')`).
    - `api/app/models/student.py`: `Student` (paired `_kh`/`_en` names, `MONK_NOVICE` monastic title & pagoda fields vs `LAY` address fields, `degree_level`, `generation`, `study_shift`, `foundation_year_status`, `enrollment_status`).
    - `api/app/models/grading.py`: `Enrollment` (`UNIQUE (section_id, student_id)`), `Grade` (`letter_grade` 4.0 scale + `W`/`I`, `grade_points NUMERIC(2,1)`, `is_published`, `submitted_at`, `locked_at`, `updated_by`).
  - Export all 8 models in `api/app/models/__init__.py`.
- **Done when:** All 8 models import cleanly into `Base.metadata` inside the `api` container and match every column/constraint in [DESIGN §4.2](./DESIGN.md#42-core-tables--key-constraints).

---

### [x] M2-T2: Migration `0003_academic_grading_core` & Rich SBU Phnom Penh Seed Dataset
- **Estimate:** 60 min
- **Files (2):** `api/migrations/versions/0003_academic_grading_core.py`, `api/app/seed.py`
- **Links:** [PRD §3.2](./PRD.md#32-academic-hierarchy) · [PRD §6.4](./PRD.md#64-key-data-integrity-constraints) · [PLAN M2](./PLAN.md#m2--riskiest-flow-grading-state-machine-40-gpa-retake-engine--khmer-pdf-transcript-weeks-34)
- **Work:**
  - Author migration `0003_academic_grading_core.py` creating all 8 tables with PostgreSQL `CHECK` constraints (`MORNING`/`AFTERNOON`, Mon–Sat `days_of_week`, `credits > 0 AND <= 12.0`, 4.0 letter-grade scale, `UNIQUE (section_id, student_id)`, `UNIQUE (campus_id, student_code)`).
  - Extend idempotent `api/app/seed.py` with SBU's 4 Phnom Penh faculties, sample majors & courses, 2 semesters (1 `CLOSED` published + 1 `ACTIVE`), sample sections (including a `DRAFT` section assigned to `instructor@sbu.edu.kh`), 1 Monk student (*ព្រះភិក្ខុ* linked to `student@sbu.edu.kh`) and 1 Lay student—including a published retaken course (`F` → `B+`) and a `W` withdrawal to exercise every GPA rule immediately.
- **Done when:** `docker compose exec api sh -c "alembic upgrade head && alembic check && python -m app.seed && python -m app.seed"` exits `0` with zero drift, and PostgreSQL contains 4 faculties, 2 students (1 `MONK_NOVICE`, 1 `LAY`), and seeded enrollments/grades.

---

### [x] M2-T3: 4.0 GPA & Retake Engine (`gpa_service.py`) + Decimal Unit Test Suite
- **Estimate:** 60 min
- **Files (3):** `api/app/services/gpa_service.py`, `api/app/services/__init__.py`, `api/tests/test_gpa_service.py`
- **Links:** [PRD FR-07](./PRD.md#fr-07-grading-workflow--40-gpa-engine) · [DESIGN §5.2](./DESIGN.md#52-40-gpa--retake-engine-gpa_servicepy) · [AGENTS.md](../AGENTS.md)
- **Work:**
  - Implement pure `Decimal`-based GPA calculation (`ROUND_HALF_UP` to 2 decimals; never binary floats):
    - `GRADE_POINTS` (`A`: `4.0` through `F`: `0.0`) and `NON_GPA_GRADES = {"W", "I"}`.
    - Term GPA per semester excluding `W`/`I` (`None` if 0 GPA credits).
    - Cumulative GPA & retake resolution: group GPA-bearing published attempts by `course_id`, mark chronologically latest attempt `is_effective_for_gpa = True` and earlier attempts `is_replaced_by_retake = True`, preserve prior completed grade if a later retake is `W`/`I`, compute `total_attempted_credits`, `total_earned_credits` (excluding `F`), and `cumulative_gpa`.
    - Database loader `compute_student_academic_summary(session, *, campus_id, student_id)` querying strictly `grades.is_published == True`.
  - Write comprehensive unit tests in `api/tests/test_gpa_service.py` (written TDD-first: exact 4.0 scale, `0.1 + 0.2` Decimal precision, half-up `.xx5` rounding, `W`/`I` exclusion, `F` → `B+` retake replacement, multi-retake 3-attempt history, retake-with-`W` preserving prior grade, unpublished grades excluded).
- **Done when:** `docker compose exec api pytest tests/test_gpa_service.py` passes green.

---

### [x] M2-T4: Grading Workflow Service (`grading_service.py`) & State-Machine Rules
- **Estimate:** 55 min
- **Files (3):** `api/app/services/grading_service.py`, `api/app/schemas/grading.py`, `api/app/services/__init__.py`
- **Links:** [PRD FR-07](./PRD.md#grade-submission-locking--override-state-machine) · [DESIGN §5.3](./DESIGN.md#53-grading-workflow--override-rules-grading_servicepy)
- **Work:**
  - Implement Pydantic schemas in `api/app/schemas/grading.py` (`BulkDraftGradesRequest`, `ReturnGradesRequest`, `GradeOverrideRequest` requiring `reason` trimmed length >= 5).
  - Implement `grading_service.py` enforcing `campus_id` + ownership + state transitions + immutable `audit_logs`:
    - `save_draft_grades(...)`: assigned `INSTRUCTOR` while `DRAFT` and `now <= semester.grade_submission_deadline` (or `ADMIN` before `PUBLISHED_LOCKED`), sets `grade_points` from `GRADE_POINTS` (or `None` for `W`/`I`), keeps `is_published = False`.
    - `submit_section_grades(...)`: validates every `ENROLLED` student has a grade, transitions `DRAFT` → `SUBMITTED`, writes `GRADE_SUBMITTED` audit entry.
    - `return_section_grades(...)`: `ADMIN` transitions `SUBMITTED` → `DRAFT` (with optional comment), writes `GRADE_RETURNED` audit entry.
    - `publish_and_lock_section_grades(...)`: `ADMIN` transitions `SUBMITTED` → `PUBLISHED_LOCKED`, sets `is_published = True` and `locked_at = NOW()`, writes `GRADE_LOCKED` audit entry.
    - `override_locked_grade(...)`: `ADMIN` only on `PUBLISHED_LOCKED` section, requires non-empty `reason` (>= 5 chars), updates `letter_grade`/`grade_points`, writes `GRADE_OVERRIDDEN` with `before_data`, `after_data`, and `reason`.
- **Done when:** Service functions enforce every legal and illegal transition (`DRAFT` → `PUBLISHED_LOCKED` blocked, instructor edit after `SUBMITTED` blocked, empty override reason rejected).

---

### [x] M2-T5: Grading & Academic Summary API Endpoints + State-Machine Integration Tests
- **Estimate:** 60 min
- **Files (4):** `api/app/blueprints/grading.py`, `api/app/blueprints/__init__.py`, `api/app/__init__.py`, `api/tests/test_grading_workflow.py`
- **Links:** [DESIGN §2](./DESIGN.md#2-requirement-traceability-matrix-prd--screen--api--data) · [DESIGN §5.1](./DESIGN.md#51-authentication--rbac-enforcement)
- **Work:**
  - Implement and register `grading_bp` under `/api/v1`:
    - `GET /api/v1/instructor/me/sections` (`INSTRUCTOR` assigned sections) & `GET /api/v1/admin/sections` (`ADMIN` sections filterable by `grade_status` / `semester_id`).
    - `GET /api/v1/sections/{id}/grades` (`ADMIN` or assigned `INSTRUCTOR`), `PUT /api/v1/sections/{id}/grades`, `POST /api/v1/sections/{id}/grades/submit`, `POST /api/v1/sections/{id}/grades/return`, `POST /api/v1/sections/{id}/grades/publish-lock`.
    - `POST /api/v1/grades/{id}/override` (`ADMIN`).
    - `GET /api/v1/student/me/grades` (`STUDENT`, strictly resolved from `students.user_id == current_user.id`) & `GET /api/v1/students/{id}/academic-summary` (`ADMIN`).
  - Write `api/tests/test_grading_workflow.py` testing full `DRAFT` → `SUBMITTED` → `RETURN` → `SUBMITTED` → `PUBLISHED_LOCKED` → `OVERRIDE` lifecycle, student inability to view unpublished `DRAFT`/`SUBMITTED` grades, cross-instructor `403`, missing override reason `422`, and `audit_logs` diffs.
- **Done when:** `docker compose exec api pytest tests/test_grading_workflow.py` passes green and the full backend test suite passes.

---

### [x] M2-T6: Bilingual Khmer PDF Unofficial Transcript Service, Endpoints & Smoke Test
- **Estimate:** 60 min
- **Files (5):** `api/app/templates/transcript.html`, `api/app/services/transcript_service.py`, `api/app/blueprints/transcripts.py`, `api/app/__init__.py`, `api/tests/test_transcript_pdf.py`
- **Links:** [PRD FR-08](./PRD.md#fr-08-printable-bilingual-pdf-unofficial-transcripts) · [DESIGN §5.5](./DESIGN.md#55-bilingual-khmer-pdf-transcripts-transcript_servicepy)
- **Work:**
  - Author A4 Jinja2 HTML/CSS template `api/app/templates/transcript.html` using `Noto Sans Khmer` / `Noto Serif Khmer` (`line-height: 1.65`), diagonal watermark `UNOFFICIAL TRANSCRIPT • ព្រឹត្តិបត្រពិន្ទុក្រៅផ្លូវការ`, bilingual SBU Phnom Penh header, student profile block (conditionally showing monastic title & pagoda for `MONK_NOVICE`), chronological published semester tables with `(Retake / Replaced)` tags, Term & Cumulative GPA summary, and `Asia/Phnom_Penh` (`UTC+7`) generation timestamp.
  - Implement `transcript_service.render_unofficial_transcript_pdf(...)` using WeasyPrint (published grades only).
  - Expose `GET /api/v1/student/me/transcript.pdf` (`STUDENT`) and `GET /api/v1/students/{id}/transcript.pdf` (`ADMIN`) returning `Content-Type: application/pdf` and `Content-Disposition: attachment; filename="sbu-transcript-{student_code}.pdf"`.
  - Write `api/tests/test_transcript_pdf.py` verifying valid `%PDF-` bytes, RBAC (`403` for `INSTRUCTOR`), Khmer metadata/content rendered cleanly in **< 3 seconds**, and GPA reflects post-lock overrides.
- **Done when:** `docker compose exec api pytest tests/test_transcript_pdf.py` passes green in < 3s per PDF render.

---

### [x] M2-T7: OpenAPI 3.1 Spec Sync, Regenerated Web Types & Typed Grading/Transcript Client
- **Estimate:** 50 min
- **Files (3):** `api/openapi.yaml`, `web/src/lib/api-types.d.ts`, `web/src/lib/api-client.ts`
- **Links:** [DESIGN §1.2](./DESIGN.md#12-mitigating-the-main-trade-off) · [AGENTS.md](../AGENTS.md)
- **Work:**
  - Document all M2 grading, section, academic-summary, and PDF transcript endpoints & schemas in `api/openapi.yaml`.
  - Regenerate `web/src/lib/api-types.d.ts` via `npm --prefix web run gen:api-types`.
  - Add typed helpers in `web/src/lib/api-client.ts` (`listInstructorSections`, `listAdminSections`, `getSectionGrades`, `saveDraftGrades`, `submitSectionGrades`, `returnSectionGrades`, `publishLockSectionGrades`, `overrideGrade`, `getMyGrades`, `getStudentAcademicSummary`, plus transcript PDF URL builders).
- **Done when:** `npm --prefix web run gen:api-types && npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M2-T8: Bilingual M2 Dictionary Parity (`en.json` / `km.json`) & Role Navigation Updates
- **Estimate:** 45 min
- **Files (3):** `web/messages/en.json`, `web/messages/km.json`, `web/src/components/AppShell.tsx`
- **Links:** [PRD FR-02](./PRD.md#fr-02-bilingual-ui-khmer--english-i18n) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Add matching English and Khmer translation keys for Instructor sections & grade entry, Admin grade review/publish-lock/override modal, and Student published grades/GPA/retake tags/PDF transcript download (100% key parity).
  - Wire M2 links into `AppShell.tsx`: Admin → `Grades` (`/[locale]/admin/grades`), Instructor → `Sections` (`/[locale]/instructor/sections`), Student → `Grades` (`/[locale]/student/grades`).
- **Done when:** EN/KM key parity script reports 0 mismatches and `npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M2-T9: Instructor Sections & Inline Grade Entry UI (`/[locale]/instructor/sections*`)
- **Estimate:** 60 min
- **Files (3):** `web/src/app/[locale]/instructor/sections/page.tsx`, `web/src/app/[locale]/instructor/sections/[id]/grades/page.tsx`, `web/src/components/instructor/SectionGradesClient.tsx`
- **Links:** [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts) · [PRD FR-07](./PRD.md#fr-07-grading-workflow--40-gpa-engine)
- **Work:**
  - Build `/[locale]/instructor/sections` listing assigned Morning/Afternoon Mon–Sat sections with `DRAFT` / `SUBMITTED` / `PUBLISHED_LOCKED` badges and submission deadline.
  - Build `/[locale]/instructor/sections/[id]/grades` with inline 4.0 letter-grade dropdowns (`A`–`F`, `W`, `I`), **Save Draft** (`PUT`), and **Submit Final Grades** (`POST /submit`) confirmation modal; disable editing automatically once `SUBMITTED` or `PUBLISHED_LOCKED`.
- **Done when:** `instructor@sbu.edu.kh` can open the seeded `DRAFT` section in `/en` or `/km`, enter grades, save draft, submit final grades, and see inputs become read-only.

---

### [x] M2-T10: Admin Grade Review, Publish/Lock & Audited Override UI (`/[locale]/admin/grades`)
- **Estimate:** 60 min
- **Files (2):** `web/src/app/[locale]/admin/grades/page.tsx`, `web/src/components/admin/AdminGradesClient.tsx`
- **Links:** [PRD FR-07](./PRD.md#grade-submission-locking--override-state-machine) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Build `/[locale]/admin/grades` with status filter (`SUBMITTED`, `DRAFT`, `PUBLISHED_LOCKED`), expandable section grade review table, **Return to Instructor** (`POST /return`), and **Publish & Lock** (`POST /publish-lock`) confirmation actions.
  - Build Zod-validated **Post-Lock Grade Override** modal requiring a non-empty `reason` (>= 5 chars) calling `POST /api/v1/grades/{id}/override` and updating the displayed grade immediately.
- **Done when:** `admin@sbu.edu.kh` can review a `SUBMITTED` section, publish & lock it, and execute an audited post-lock override with mandatory reason.

---

### [x] M2-T11: Student Published Grades, GPA & PDF Transcript UI (`/[locale]/student/grades`) + M2 Exit Demo
- **Estimate:** 60 min
- **Files (2):** `web/src/app/[locale]/student/grades/page.tsx`, `web/src/components/student/StudentGradesClient.tsx`
- **Links:** [PRD FR-07](./PRD.md#fr-07-grading-workflow--40-gpa-engine) · [PRD FR-08](./PRD.md#fr-08-printable-bilingual-pdf-unofficial-transcripts) · [PLAN M2 Demo](./PLAN.md#m2--riskiest-flow-grading-state-machine-40-gpa-retake-engine--khmer-pdf-transcript-weeks-34)
- **Work:**
  - Build mobile-first `/[locale]/student/grades` displaying Cumulative GPA, Total Attempted & Earned Credits, chronological published semester cards with Term GPA, `(Retake / Replaced)` badges on earlier attempts, `W`/`I` non-GPA indicators, and a one-click **Download Unofficial PDF Transcript** button (`/api/v1/student/me/transcript.pdf`).
  - Run full verification (`docker compose up -d --build`, `docker compose exec api pytest -v`, `npm --prefix web run gen:api-types && npm --prefix web run typecheck && npm --prefix web run lint`) and verify the full **M2 Exit Demo** end-to-end.
- **Done when:** Instructor submits a `DRAFT` section (student still sees no unpublished grades) → Admin publishes & locks → Student opens `/km/student/grades`, sees retake (`F` → `B+`) replaced and `W` excluded, downloads a valid bilingual Khmer PDF transcript (< 3s) → Admin overrides a locked grade with reason and confirms GPA + transcript update and `GRADE_OVERRIDDEN` is recorded in `audit_logs`.

---

### M2 Milestone Exit Demo
> **Demo:** Instructor enters grades for a seeded section and clicks **Submit** (confirming the Student still sees no unpublished grades); Admin clicks **Publish & Lock**; Student opens `/km/student/grades`, verifies the retaken course (`F` → `B+`) replaced the earlier attempt while `W` is excluded from GPA, and downloads a properly shaped bilingual Khmer/English PDF unofficial transcript; Admin executes a post-lock grade override with a mandatory reason and confirms the transcript GPA updates and the before/after diff is recorded in `audit_logs`.
