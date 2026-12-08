# Tasks: SBU Academic Portal (`M0`–`M7`)

**Milestones:** [PLAN M0 — Walking Skeleton](./PLAN.md#m0--walking-skeleton-week-1--days-14) (Complete) · [PLAN M1 — Auth, RBAC, Bilingual Preferences & Immutable Audit Spine](./PLAN.md#m1--auth-rbac-bilingual-preferences--immutable-audit-spine-week-2) (Complete) · [PLAN M2 — Grading State Machine, 4.0 GPA Retake Engine & Khmer PDF Transcript](./PLAN.md#m2--riskiest-flow-grading-state-machine-40-gpa-retake-engine--khmer-pdf-transcript-weeks-34) (Complete) · [PLAN M3 — SBU Academic Catalog, Monastic/Lay Student Profiles & Registrar Enrollments](./PLAN.md#m3--sbu-academic-catalog-monasticlay-student-profiles--registrar-enrollments-week-5) (Complete) · [PLAN M4 — CSV Bulk Import with Dry-Run Validation](./PLAN.md#m4--2nd-riskiest-flow-csv-bulk-import-with-dry-run-validation-week-6) (Complete) · [PLAN M5 — Holiday-Aware Schedules, UTF-8 BOM CSV Exports & Audit Log Viewer](./PLAN.md#m5--holiday-aware-schedules-utf-8-bom-csv-exports--audit-log-viewer-week-7) (Complete) · [PLAN M6 — shadcn/ui Role Overviews, Hardening, Backups & Production Launch](./PLAN.md#m6--hardening-real-sbu-migration-dry-run-backups--production-launch-week-8) (Complete) · [PLAN M7 — Class Attendance Tracking (v2.1)](./PLAN.md#m7--class-attendance-tracking-v21--week-9)  
**Scope:** M0–M6 (complete) + M7 (Class Attendance Tracking: Holiday-Aware Mon–Sat Roll Call, Absence Summaries & Alerts, UTF-8 BOM CSV Exports)  
**Locked Choices:** Plain Flask + `pip` + `requirements.txt` + manual `api/openapi.yaml` · GitHub Actions CI · Managed Docker PaaS (Render / Railway / Fly.io)  
**Total Estimate:** M0 ~8.25h (9 tasks · complete) · M1 ~8.5h (9 tasks · complete) · M2 ~10.5h (11 tasks · complete) · M3 ~11.5h (12 tasks · complete) · M4 ~8.5h (9 tasks · complete) · M5 ~9.5h (11 tasks · complete) · M6 ~9.25h (10 tasks · complete) · M7 ~9.25h (10 tasks · 45–60 min each)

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

## M2 — Riskiest Flow: Grading State Machine, 4.0 GPA Retake Engine & Khmer PDF Transcript (Complete)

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

---

## M3 — SBU Academic Catalog, Monastic/Lay Student Profiles & Registrar Enrollments (Complete)

**Milestone:** [PLAN M3 — SBU Academic Catalog, Monastic/Lay Student Profiles & Registrar Enrollments (Week 5)](./PLAN.md#m3--sbu-academic-catalog-monasticlay-student-profiles--registrar-enrollments-week-5)  
**PRD Coverage:** `FR-03` (Student Directory & Monastic/Lay Profiles), `FR-04a/b` (Academic Catalog, Semesters & Mon–Sat Sections), `FR-05` (Registrar-Managed Enrollments & Rosters)  
**New Dependencies:** None required by default (uses existing SQLAlchemy, Pydantic, Zod, Next.js App Router, and Tailwind CSS; if `@tanstack/react-table` is desired for `M3-T10`, ask before adding to `web/package.json`)

---

### [x] M3-T1: Migration `0004_student_search_indexes` (`pg_trgm` GIN & Facet Indexes)
- **Estimate:** 45 min
- **Files (3):** `api/migrations/versions/0004_student_search_indexes.py`, `api/app/models/student.py`, `api/tests/test_student_search_indexes.py`
- **Links:** [PRD FR-03](./PRD.md#fr-03-student-directory--academic-profile-management) · [DESIGN §4.1](./DESIGN.md#41-conventions) · [PLAN M3](./PLAN.md#m3--sbu-academic-catalog-monasticlay-student-profiles--registrar-enrollments-week-5)
- **Work:**
  - Add PostgreSQL 18 `pg_trgm` GIN indexes (`gin_trgm_ops`) on `students(full_name_kh)`, `students(full_name_en)`, and `students(student_code)` for fast partial-match Khmer & English lookups.
  - Add composite B-tree facet indexes on `students(campus_id, faculty_id, major_id, enrollment_status)` and `students(campus_id, student_type, degree_level, generation, study_shift)` in both `api/app/models/student.py` (`__table_args__`) and migration `0004_student_search_indexes.py` so `alembic check` stays zero-drift.
  - Write `api/tests/test_student_search_indexes.py` verifying all indexes exist in `pg_indexes` and Khmer substring search returns matching students cleanly.
- **Done when:** `docker compose exec api sh -c "alembic upgrade head && alembic check && pytest tests/test_student_search_indexes.py"` exits `0`.

---

### [x] M3-T2: Academic Catalog CRUD API (`Faculties`, `Majors`, `Courses`) & Tests
- **Estimate:** 60 min
- **Files (5):** `api/app/schemas/academic.py`, `api/app/blueprints/academic.py`, `api/app/blueprints/__init__.py`, `api/app/__init__.py`, `api/tests/test_academic_catalog_api.py`
- **Links:** [PRD FR-04](./PRD.md#fr-04-academic-catalog-semesters-sections--holiday-calendar) · [DESIGN §2](./DESIGN.md#2-requirement-traceability-matrix-prd--screen--api--data)
- **Work:**
  - Implement Pydantic v2 schemas in `api/app/schemas/academic.py` validating paired `*_kh`/`*_en` fields, code normalization, and exact `Decimal` course credits (`> 0` and `<= 12.0`).
  - Implement `campus_id`-scoped endpoints in `academic_bp` (`/api/v1`):
    - `GET/POST/PATCH /api/v1/faculties`
    - `GET/POST/PATCH /api/v1/majors` (filterable by `faculty_id`, validating parent faculty belongs to campus)
    - `GET/POST/PATCH /api/v1/courses` (filterable by `major_id`, `faculty_id`, `q`, `is_active`)
  - Enforce `ADMIN` role on create/update (`403` for `INSTRUCTOR`/`STUDENT`), unique code conflicts (`409`), and register `academic_bp` in `api/app/__init__.py`.
  - Write `api/tests/test_academic_catalog_api.py` covering CRUD, duplicate codes (`409`), credit bounds (`422`), Khmer Unicode storage, and RBAC.
- **Done when:** `docker compose exec api pytest tests/test_academic_catalog_api.py` passes green.

---

### [x] M3-T3: Semesters & Mon–Sat Sections CRUD API (Schedule Guards) & Tests
- **Estimate:** 60 min
- **Files (4):** `api/app/schemas/academic.py`, `api/app/services/academic_service.py`, `api/app/blueprints/academic.py`, `api/tests/test_semesters_sections_api.py`
- **Links:** [PRD FR-04](./PRD.md#fr-04-academic-catalog-semesters-sections--holiday-calendar) · [DESIGN §4.2](./DESIGN.md#42-core-tables--key-constraints) · [AGENTS.md](../AGENTS.md)
- **Work:**
  - Implement `GET/POST/PATCH /api/v1/semesters` (`ADMIN` writes; validates `term_number IN (1, 2)`, `end_date >= start_date`, unique `(campus_id, academic_year, term_number)`, status `UPCOMING`/`ACTIVE`/`CLOSED`).
  - Implement `GET/POST/PATCH /api/v1/sections` (`ADMIN` writes; filterable by `semester_id`, `course_id`, `instructor_id`, `shift`, `grade_status`) enforcing SBU academic rules:
    - `shift` strictly `MORNING` or `AFTERNOON`.
    - `days_of_week` non-empty unique subset of `MON`–`SAT` (never `SUN`).
    - `end_time > start_time` and `max_capacity > 0`.
    - Optional `instructor_id` must belong to an active `INSTRUCTOR` in the same `campus_id`.
  - Write `api/tests/test_semesters_sections_api.py` verifying Sunday-schedule rejection (`422`), invalid shift rejection (`422`), time-range validation, duplicate section code (`409`), and RBAC.
- **Done when:** `docker compose exec api pytest tests/test_semesters_sections_api.py` passes green.

---

### [x] M3-T4: Student Directory, Monastic/Lay Profiles & Search API (`/students`, `/student/me/profile`)
- **Estimate:** 60 min
- **Files (5):** `api/app/schemas/students.py`, `api/app/services/student_service.py`, `api/app/blueprints/students.py`, `api/app/__init__.py`, `api/tests/test_students_api.py`
- **Links:** [PRD FR-03](./PRD.md#fr-03-student-directory--academic-profile-management) · [PRD FR-10](./PRD.md#fr-10-automated-audit-log) · [DESIGN §5.1](./DESIGN.md#51-authentication--rbac-enforcement)
- **Work:**
  - Implement Pydantic schemas in `api/app/schemas/students.py` covering `MONK_NOVICE` (monastic title + pagoda name/province) and `LAY` (Khmer/English address) profile attributes, Faculty → Major linkage, `degree_level`, `generation`, `study_shift`, `foundation_year_status`, and `enrollment_status`.
  - Implement `student_service.py` & `students_bp`:
    - `GET /api/v1/students` (`ADMIN`): paginated (`page`, `page_size` max 100) + Khmer/English/code partial search (`q`) + 8 facet filters (`faculty_id`, `major_id`, `degree_level`, `generation`, `student_type`, `foundation_year_status`, `study_shift`, `enrollment_status`).
    - `POST /api/v1/students` (`ADMIN`): validates `major.faculty_id == faculty_id`, optional unique `user_id` link (`STUDENT` role in same campus), writes `STUDENT_CREATED` to `audit_logs`.
    - `GET /api/v1/students/{id}` & `PATCH /api/v1/students/{id}` (`ADMIN`): updates student profile and records `STUDENT_UPDATED` before/after JSON diff in `audit_logs`.
    - `GET /api/v1/student/me/profile` (`STUDENT`): strictly resolved from `students.user_id == current_user.id`.
  - Write `api/tests/test_students_api.py` verifying Khmer substring search, multi-facet filtering, pagination, Monk vs Lay CRUD, cross-role RBAC, and `audit_logs` records.
- **Done when:** `docker compose exec api pytest tests/test_students_api.py` passes green.

---

### [x] M3-T5: Registrar Enrollments & Section Roster API (`/enrollments`, `/sections/{id}/roster`)
- **Estimate:** 60 min
- **Files (5):** `api/app/schemas/enrollments.py`, `api/app/services/enrollment_service.py`, `api/app/blueprints/enrollments.py`, `api/app/__init__.py`, `api/tests/test_enrollments_api.py`
- **Links:** [PRD FR-05](./PRD.md#fr-05-registrar-managed-course-enrollments) · [PRD FR-10](./PRD.md#fr-10-automated-audit-log) · [DESIGN §2](./DESIGN.md#2-requirement-traceability-matrix-prd--screen--api--data)
- **Work:**
  - Implement `enrollment_service.py` & `enrollments_bp`:
    - `GET /api/v1/enrollments` (`ADMIN`): paginated & filterable by `section_id`, `student_id`, `semester_id`, `status`.
    - `POST /api/v1/enrollments` (`ADMIN`): prevents duplicate `(section_id, student_id)` (`409`), rejects `CLOSED` semesters (`409`), checks section `max_capacity` (returning `409` with `error: "section_at_capacity"` unless `override_capacity: true`, and surfacing `capacity_warning: true` in the response when over-enrolled), and writes `ENROLLMENT_CREATED` to `audit_logs`.
    - `PATCH /api/v1/enrollments/{id}` (`ADMIN`): transitions `status` (`ENROLLED`/`DROPPED`/`WITHDRAWN`), sets `dropped_at` when dropped, and writes `ENROLLMENT_UPDATED` before/after diff to `audit_logs`.
    - `GET /api/v1/sections/{id}/roster` (`ADMIN` or assigned `INSTRUCTOR`): returns section metadata + enrolled student profiles (including `MONK_NOVICE` monastic title & pagoda for instructors).
  - Write `api/tests/test_enrollments_api.py` covering duplicate guard, closed-semester guard, capacity warning/override, drop/withdraw audit trail, and cross-instructor `403`.
- **Done when:** `docker compose exec api pytest tests/test_enrollments_api.py` passes green.

---

### [x] M3-T6: OpenAPI 3.1 Spec Sync, Regenerated Web Types & Typed M3 Client
- **Estimate:** 55 min
- **Files (3):** `api/openapi.yaml`, `web/src/lib/api-types.d.ts`, `web/src/lib/api-client.ts`
- **Links:** [DESIGN §1.2](./DESIGN.md#12-mitigating-the-main-trade-off) · [AGENTS.md](../AGENTS.md)
- **Work:**
  - Bump `api/openapi.yaml` to `0.4.0` and document all M3 catalog (`/faculties`, `/majors`, `/courses`), `/semesters`, `/sections`, `/students`, `/student/me/profile`, `/enrollments`, and `/sections/{id}/roster` endpoints & schemas.
  - Regenerate `web/src/lib/api-types.d.ts` via `npm --prefix web run gen:api-types`.
  - Add typed M3 client helpers and exported types in `web/src/lib/api-client.ts`.
- **Done when:** `npm --prefix web run gen:api-types && npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M3-T7: Bilingual M3 Dictionary Parity (`en.json` / `km.json`) & Role Navigation Updates
- **Estimate:** 50 min
- **Files (3):** `web/messages/en.json`, `web/messages/km.json`, `web/src/components/AppShell.tsx`
- **Links:** [PRD FR-02](./PRD.md#fr-02-bilingual-ui-khmer--english-i18n) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Add 100%-matched English and Khmer translation keys for Academic Catalog (`faculties`, `majors`, `courses`), Semesters & Sections, Student Directory & Monastic/Lay Profile Form, Enrollments & Section Rosters, and Student Profile view.
  - Wire M3 navigation links into `AppShell.tsx`: Admin → `Students` (`/[locale]/admin/students`), `Academic` (`/[locale]/admin/academic/faculties`), `Semesters` (`/[locale]/admin/semesters`), `Sections` (`/[locale]/admin/sections`), `Enrollments` (`/[locale]/admin/enrollments`); Student → `Profile` (`/[locale]/student/profile`).
- **Done when:** EN/KM key & placeholder parity script reports `0` mismatches and `npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M3-T8: Admin Academic Catalog UI (`/[locale]/admin/academic/{faculties,majors,courses}`)
- **Estimate:** 60 min
- **Files (5):** `web/src/app/[locale]/admin/academic/faculties/page.tsx`, `web/src/app/[locale]/admin/academic/majors/page.tsx`, `web/src/app/[locale]/admin/academic/courses/page.tsx`, `web/src/components/admin/AcademicCatalogClient.tsx`, `web/src/components/admin/AcademicSubNav.tsx`
- **Links:** [PRD FR-04](./PRD.md#fr-04-academic-catalog-semesters-sections--holiday-calendar) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Build bilingual tabbed Admin Academic Catalog routes for Faculties, Majors (filtered/linked by Faculty), and Courses (filtered/linked by Major with decimal credits `0.5`–`12.0`), with Zod-validated create/edit modals and active status toggles.
- **Done when:** `admin@sbu.edu.kh` can create and edit faculties, majors, and courses in `/en` or `/km`, and `npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M3-T9: Admin Semesters & Mon–Sat Sections Management UI (`/[locale]/admin/semesters`, `/[locale]/admin/sections`)
- **Estimate:** 60 min
- **Files (4):** `web/src/app/[locale]/admin/semesters/page.tsx`, `web/src/app/[locale]/admin/sections/page.tsx`, `web/src/components/admin/SemestersClient.tsx`, `web/src/components/admin/SectionsClient.tsx`
- **Links:** [PRD FR-04](./PRD.md#fr-04-academic-catalog-semesters-sections--holiday-calendar) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Build `/[locale]/admin/semesters` with Zod-validated create/edit modal (academic year, Term 1/2, start/end dates, grade submission deadline, status `UPCOMING`/`ACTIVE`/`CLOSED`).
  - Build `/[locale]/admin/sections` with filters and create/edit modal (semester, course, active instructor selector, `MORNING`/`AFTERNOON` shift, Mon–Sat day-of-week selector — Sunday excluded, start/end time, room, max capacity) plus direct link to `/[locale]/admin/sections/[id]/roster`.
- **Done when:** `admin@sbu.edu.kh` can create an active semester and a Morning Mon–Wed–Fri section in `/en` or `/km`, and `npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M3-T10: Admin Student Directory & Multi-Facet Search UI (`/[locale]/admin/students`)
- **Estimate:** 60 min
- **Files (2):** `web/src/app/[locale]/admin/students/page.tsx`, `web/src/components/admin/StudentsDirectoryClient.tsx`
- **Links:** [PRD FR-03](./PRD.md#fr-03-student-directory--academic-profile-management) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Build server-paginated `/[locale]/admin/students` (25/50/100 rows per page) with live Khmer/English/code search and all 8 facet filters (Faculty, Major, Degree Level, Generation, Monk/Novice vs. Lay, Foundation Year Status, Study Shift, Enrollment Status), monastic/lay badges, and navigation to **New Student** (`/admin/students/new`) and student detail/edit (`/admin/students/[id]`).
- **Done when:** `admin@sbu.edu.kh` can search by Khmer or English substring, filter by `MONK_NOVICE`/`LAY` and academic facets, paginate cleanly, and `npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M3-T11: Admin Student Create/Edit & Academic Profile Detail UI (`/[locale]/admin/students/new`, `/[locale]/admin/students/[id]`)
- **Estimate:** 60 min
- **Files (3):** `web/src/app/[locale]/admin/students/new/page.tsx`, `web/src/app/[locale]/admin/students/[id]/page.tsx`, `web/src/components/admin/StudentFormClient.tsx`
- **Links:** [PRD FR-03](./PRD.md#fr-03-student-directory--academic-profile-management) · [PRD FR-08](./PRD.md#fr-08-printable-bilingual-pdf-unofficial-transcripts) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Build Zod-validated bilingual Student Create & Edit form dynamically toggling Monastic fields (*ព្រះភិក្ខុ/សាមណេរ* monastic title, pagoda name, pagoda province) vs. Lay address fields based on `student_type`, cascading Faculty → Major picker, Foundation Year status, and optional user account link.
  - On `/[locale]/admin/students/[id]`, include an Academic Summary preview card (published GPA/credits) and one-click **Download Unofficial PDF Transcript** link (`/api/v1/students/{id}/transcript.pdf`).
- **Done when:** `admin@sbu.edu.kh` can create a `MONK_NOVICE` student profile with pagoda affiliation, edit an existing student, and download their PDF transcript, with `npm --prefix web run typecheck && npm --prefix web run lint` exiting `0`.

---

### [x] M3-T12: Registrar Enrollments, Section Rosters, Student Profile UI & M3 Exit Demo
- **Estimate:** 60 min
- **Files (5):** `web/src/app/[locale]/admin/enrollments/page.tsx`, `web/src/components/admin/EnrollmentsClient.tsx`, `web/src/app/[locale]/admin/sections/[id]/roster/page.tsx`, `web/src/app/[locale]/instructor/sections/[id]/roster/page.tsx`, `web/src/app/[locale]/student/profile/page.tsx`
- **Links:** [PRD FR-03](./PRD.md#fr-03-student-directory--academic-profile-management) · [PRD FR-05](./PRD.md#fr-05-registrar-managed-course-enrollments) · [PLAN M3 Demo](./PLAN.md#m3--sbu-academic-catalog-monasticlay-student-profiles--registrar-enrollments-week-5)
- **Work:**
  - Build `/[locale]/admin/enrollments` allowing Admins to enroll students into active sections (surfacing capacity warning with explicit over-capacity confirmation checkbox), filter enrollments, and drop/withdraw enrollments.
  - Build `/[locale]/admin/sections/[id]/roster` and `/[locale]/instructor/sections/[id]/roster` (plus add a roster link on `/[locale]/instructor/sections`) showing section schedule + enrolled monastic/lay student roster.
  - Build mobile-first `/[locale]/student/profile` displaying the authenticated student's bilingual profile, monastic title & pagoda (when `MONK_NOVICE`), Faculty/Major, study shift, and Foundation Year status badge.
  - Run full verification (`gen:api-types`, `typecheck`, `lint`, `docker compose up -d --build`, `docker compose exec api pytest -v`) and execute the full **M3 Exit Demo** end-to-end.
- **Done when:** Admin creates a new course under the Faculty of Pali-Sanskrit & Foreign Languages → opens a Morning Mon–Wed–Fri section → creates a Monk student profile (*ព្រះភិក្ខុ* with pagoda affiliation and Foundation Year in progress) → enrolls them into the section → searches for them using Khmer text → confirms they appear immediately on the Instructor's roster and can view their bilingual profile on `/km/student/profile`, with all backend & frontend checks green.

---

### M3 Milestone Exit Demo
> **Demo:** Admin creates a new course under the Faculty of Pali-Sanskrit & Foreign Languages, opens a Morning Mon–Wed–Fri section, creates a Monk student profile (*ព្រះភិក្ខុ* with pagoda affiliation and Foundation Year in progress), enrolls them into the section, searches for them using Khmer text, and verifies they appear immediately on the Instructor's roster and can view their own bilingual profile on mobile.

---

## M4 — 2nd Riskiest Flow: CSV Bulk Import with Dry-Run Validation (Complete)

**Milestone:** [PLAN M4 — 2nd Riskiest Flow: CSV Bulk Import with Dry-Run Validation (Week 6)](./PLAN.md#m4--2nd-riskiest-flow-csv-bulk-import-with-dry-run-validation-week-6)  
**PRD Coverage:** `FR-06` (CSV Bulk Import: Students, Courses, Enrollments — UTF-8 BOM Excel Khmer parsing, Dry-Run staging, Row-Level Error Report CSV, All-or-Nothing / Valid-Only atomic commits, <15s for 5,000 rows), `FR-10` (Batched `CSV_IMPORT_COMMITTED` Audit Entry)  
**New Dependencies:** None (uses Python stdlib `csv`/`unicodedata`/`io`, Pydantic v2, SQLAlchemy 2.x bulk inserts, Next.js App Router, Zod, and Tailwind CSS)

---

### [x] M4-T1: `CsvImportJob` ORM Model, Migration `0005_csv_import_jobs` & Constraint Tests
- **Estimate:** 45 min
- **Files (4):** `api/app/models/csv_import.py`, `api/app/models/__init__.py`, `api/migrations/versions/0005_csv_import_jobs.py`, `api/tests/test_csv_import_model.py`
- **Links:** [PRD FR-06](./PRD.md#fr-06-csv-bulk-import-students-courses-enrollments) · [DESIGN §4.2](./DESIGN.md#42-core-tables--key-constraints) · [PLAN M4](./PLAN.md#m4--2nd-riskiest-flow-csv-bulk-import-with-dry-run-validation-week-6)
- **Work:**
  - Define `CsvImportJob` SQLAlchemy 2.x model (`csv_import_jobs` table): `id` (`uuidv7()`), `campus_id` (FK `campuses.id`), `actor_user_id` (FK `users.id`), `import_type` (`CHECK IN ('STUDENTS', 'COURSES', 'ENROLLMENTS')`), `status` (`CHECK IN ('DRY_RUN', 'COMMITTED', 'EXPIRED')` default `'DRY_RUN'`), `total_rows`, `valid_rows`, `error_rows`, `staged_payload JSONB`, `errors_payload JSONB`, `created_at`, `committed_at`, plus composite index `ix_csv_import_jobs_campus_created` on `(campus_id, created_at)`.
  - Export `CsvImportJob` in `api/app/models/__init__.py` and author migration `0005_csv_import_jobs.py` (revising `0004_student_search_indexes`) with clean `upgrade()` and `downgrade()`.
  - Write `api/tests/test_csv_import_model.py` verifying zero-drift schema, `CHECK` constraint rejections, and JSONB payload round-trip with Khmer Unicode text.
- **Done when:** `docker compose exec api sh -c "alembic upgrade head && alembic check && pytest tests/test_csv_import_model.py"` exits `0`.

---

### [x] M4-T2: CSV Parsing, Khmer NFC Sanitizer, UTF-8 BOM Templates & Formula Escaping (`csv_utils.py`)
- **Estimate:** 50 min
- **Files (3):** `api/app/services/csv_utils.py`, `api/app/services/__init__.py`, `api/tests/test_csv_utils.py`
- **Links:** [PRD FR-06](./PRD.md#fr-06-csv-bulk-import-students-courses-enrollments) · [DESIGN §5.4](./DESIGN.md#54-csv-bulk-import--utf-8-bom-exports-import_servicepy-export_servicepy) · [AGENTS.md](../AGENTS.md)
- **Work:**
  - Implement forgiving CSV decoding (`decode_csv_bytes`): decodes raw bytes with `utf-8-sig` (stripping Excel's UTF-8 BOM cleanly), applies Unicode `NFC` normalization and trims whitespace on headers/cells, ignores completely empty trailing rows, and enforces a safe upload size limit.
  - Implement formula-injection sanitizer (`escape_csv_cell`) prefixing any string starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'`, plus `encode_utf8_bom_csv(headers, rows)` prepending `\xef\xbb\xbf`.
  - Implement UTF-8 BOM CSV template generators (`build_import_template(import_type)`) for `STUDENTS`, `COURSES`, and `ENROLLMENTS` with clear canonical column headers and bilingual Khmer/English example rows.
  - Write unit tests in `api/tests/test_csv_utils.py` covering Excel UTF-8 BOM Khmer decoding, NFD → NFC normalization, invalid encoding errors, formula-injection escaping (`=SUM(...)`, `+1`, `-cmd`, `@evil`), and template BOM bytes.
- **Done when:** `docker compose exec api pytest tests/test_csv_utils.py` passes green.

---

### [x] M4-T3: Dry-Run Validation Engine (`import_service.py` — Students, Courses, Enrollments) & Tests
- **Estimate:** 60 min
- **Files (3):** `api/app/schemas/imports.py`, `api/app/services/import_service.py`, `api/tests/test_import_dry_run.py`
- **Links:** [PRD FR-06](./PRD.md#fr-06-csv-bulk-import-students-courses-enrollments) · [DESIGN §5.4](./DESIGN.md#54-csv-bulk-import--utf-8-bom-exports-import_servicepy-export_servicepy)
- **Work:**
  - Define Pydantic v2 schemas in `api/app/schemas/imports.py` (`CommitImportRequest`, row-error structure with `row_number`, `field`, `error_message_en`, `error_message_kh`, and job serializers).
  - Implement `run_dry_run(db, *, campus_id, actor, import_type, file_bytes)` in `api/app/services/import_service.py` preloading campus lookup maps in O(1) queries (avoiding per-row N+1 DB queries) and validating every row with bilingual error messages:
    - **`STUDENTS`:** required `student_code`, `full_name_kh`, `full_name_en`, `gender`, `student_type` (`MONK_NOVICE`/`LAY`), conditional monastic title & pagoda for `MONK_NOVICE`, `major_code` resolving `(major_id, faculty_id)` in campus, `degree_level`, `generation > 0`, `study_shift` (`MORNING`/`AFTERNOON`), `foundation_year_status`, `enrollment_status`, and in-file + DB duplicate `student_code` checks.
    - **`COURSES`:** required `course_code`, `major_code` in campus, `title_kh`, `title_en`, exact `Decimal` `credits` (`> 0` and `<= 12.0`, max 1 decimal), and in-file + DB duplicate `course_code` checks.
    - **`ENROLLMENTS`:** required `student_code`, `academic_year`, `term_number`, `course_code`, `section_code` resolving an existing open (`status != 'CLOSED'`) section in campus, and in-file + DB duplicate `(section_id, student_id)` checks.
  - Stage validated rows and row-level errors in `csv_import_jobs` (`status = 'DRY_RUN'`) and write comprehensive tests in `api/tests/test_import_dry_run.py`.
- **Done when:** `docker compose exec api pytest tests/test_import_dry_run.py` passes green across valid, invalid, mixed, and Khmer UTF-8 BOM inputs for all 3 import types.

---

### [x] M4-T4: Atomic Bulk Commit (`ALL_OR_NOTHING` / `VALID_ONLY`), Expiration Guard & 5,000-Row Benchmark
- **Estimate:** 60 min
- **Files (2):** `api/app/services/import_service.py`, `api/tests/test_import_commit_and_benchmark.py`
- **Links:** [PRD FR-06](./PRD.md#fr-06-csv-bulk-import-students-courses-enrollments) · [PRD FR-10](./PRD.md#fr-10-automated-audit-log) · [PLAN M4](./PLAN.md#m4--2nd-riskiest-flow-csv-bulk-import-with-dry-run-validation-week-6)
- **Work:**
  - Implement `commit_import_job(db, *, campus_id, actor, job_id, mode)` and `render_job_errors_csv(db, *, campus_id, job_id)` in `api/app/services/import_service.py`:
    - Enforce 24-hour job expiration (auto-mark `EXPIRED` and return `409` if `now - created_at > 24h`) and reject already-`COMMITTED` jobs (`409`).
    - Enforce `mode == "ALL_OR_NOTHING"` (abort with `409` if `error_rows > 0`, leaving target tables untouched) vs. `mode == "VALID_ONLY"` (bulk insert all staged valid rows inside a single transaction using SQLAlchemy bulk `insert()`, rejecting re-introduced conflicts cleanly).
    - Mark job `status = 'COMMITTED'`, `committed_at = NOW()`, and record a single batched `CSV_IMPORT_COMMITTED` entry in immutable `audit_logs` (`after_data` with `job_id`, `import_type`, `mode`, `inserted_count`, `skipped_error_rows`).
  - Write `api/tests/test_import_commit_and_benchmark.py` testing `ALL_OR_NOTHING` rollback, `VALID_ONLY` partial commit, expiration (`409`), double-commit (`409`), `audit_logs` assertion, and a **5,000-row Khmer/English Students dry-run + commit benchmark asserting < 15 seconds**.
- **Done when:** `docker compose exec api pytest tests/test_import_commit_and_benchmark.py` passes green with the 5,000-row import completing in **< 15 seconds**.

---

### [x] M4-T5: CSV Import HTTP API Blueprint (`/api/v1/imports/*`) & RBAC Integration Tests
- **Estimate:** 55 min
- **Files (4):** `api/app/blueprints/imports.py`, `api/app/blueprints/__init__.py`, `api/app/__init__.py`, `api/tests/test_imports_api.py`
- **Links:** [DESIGN §2](./DESIGN.md#2-requirement-traceability-matrix-prd--screen--api--data) · [DESIGN §5.1](./DESIGN.md#51-authentication--rbac-enforcement)
- **Work:**
  - Implement `ADMIN`-only `imports_bp` (`/api/v1/imports`) and register in `api/app/__init__.py`:
    - `GET /api/v1/imports/templates/<import_type>` (`students` | `courses` | `enrollments`) returning UTF-8 BOM CSV attachment.
    - `POST /api/v1/imports/<import_type>/dry-run` accepting `multipart/form-data` (`file`) and returning `201` with job summary + error preview.
    - `GET /api/v1/imports/jobs` (recent campus jobs list) & `GET /api/v1/imports/<job_id>` (job summary + error rows).
    - `GET /api/v1/imports/<job_id>/errors.csv` returning UTF-8 BOM, formula-escaped error report CSV (`row_number,field,error_message_en,error_message_kh`).
    - `POST /api/v1/imports/<job_id>/commit` (`{"mode": "ALL_OR_NOTHING" | "VALID_ONLY"}`).
  - Write `api/tests/test_imports_api.py` covering RBAC (`401` unauthenticated, `403` for `INSTRUCTOR`/`STUDENT`), template BOM bytes, multipart Excel Khmer CSV upload, formula-injection escaping in `errors.csv`, commit modes, and `audit_logs`.
- **Done when:** `docker compose exec api pytest tests/test_imports_api.py` and the full backend suite pass green.

---

### [x] M4-T6: OpenAPI 3.1 Spec Sync (`0.5.0`), Regenerated Web Types & Typed Import Client
- **Estimate:** 50 min
- **Files (3):** `api/openapi.yaml`, `web/src/lib/api-types.d.ts`, `web/src/lib/api-client.ts`
- **Links:** [DESIGN §1.2](./DESIGN.md#12-mitigating-the-main-trade-off) · [AGENTS.md](../AGENTS.md)
- **Work:**
  - Bump `api/openapi.yaml` to `0.5.0` and document all `/api/v1/imports/*` endpoints & schemas (`ImportType`, `ImportJobStatus`, `ImportCommitMode`, `ImportRowError`, `CsvImportJobSummary`, `CsvImportJobDetail`, `CommitImportRequest`, `CommitImportResponse`, `CsvImportJobListResponse`).
  - Regenerate `web/src/lib/api-types.d.ts` via `npm --prefix web run gen:api-types`.
  - Add typed import helpers in `web/src/lib/api-client.ts` (`listImportJobs`, `getImportJob`, `dryRunCsvImport` with `FormData` upload, `commitCsvImport`, `getImportTemplateUrl`, `getImportErrorsCsvUrl`).
- **Done when:** `npm --prefix web run gen:api-types && npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M4-T7: Bilingual M4 Dictionary Parity (`en.json` / `km.json`) & Admin `Imports` Nav Link
- **Estimate:** 45 min
- **Files (3):** `web/messages/en.json`, `web/messages/km.json`, `web/src/components/AppShell.tsx`
- **Links:** [PRD FR-02](./PRD.md#fr-02-bilingual-ui-khmer--english-i18n) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Add 100%-matched English and Khmer keys under `shell.imports` and `adminImports` covering template download cards, upload dropzone, validation KPIs (Total / Valid / Error rows), error preview table, commit modes (`All-or-Nothing` vs. `Valid Rows Only`), job status badges (`DRY_RUN` / `COMMITTED` / `EXPIRED`), recent import history, and error messages.
  - Wire Admin → `Imports` (`/[locale]/admin/imports`) into `AppShell.tsx`.
- **Done when:** EN/KM key & placeholder parity script reports `0` mismatches and `npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M4-T8: Admin CSV Bulk Import UI — Templates, Upload Dropzone & Dry-Run Error Preview (`/[locale]/admin/imports`)
- **Estimate:** 60 min
- **Files (3):** `web/src/app/[locale]/admin/imports/page.tsx`, `web/src/components/admin/ImportsClient.tsx`, `web/src/components/admin/ImportErrorTable.tsx`
- **Links:** [PRD FR-06](./PRD.md#fr-06-csv-bulk-import-students-courses-enrollments) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Build `ADMIN`-guarded SSR page `/[locale]/admin/imports` preloading recent campus import jobs.
  - Build 3 bilingual **Download CSV Template** cards (`Students`, `Courses`, `Enrollments`) pointing to `/api/v1/imports/templates/{type}`.
  - Build import-type selector + drag-and-drop / file picker `.csv` upload zone calling `dryRunCsvImport(...)` with clear loading and file-validation feedback.
  - Render dry-run KPI summary cards (*Total Rows*, *Valid Rows*, *Error Rows*), interactive `ImportErrorTable.tsx` displaying localized `error_message_kh` / `error_message_en` by row and field, and a one-click **Download Error Report CSV** button (`/api/v1/imports/{job_id}/errors.csv`).
- **Done when:** `admin@sbu.edu.kh` can download a UTF-8 BOM template, upload a mixed valid/invalid Khmer CSV in `/en` or `/km`, inspect row-level errors, and download the error report CSV, with `npm --prefix web run typecheck && npm --prefix web run lint` exiting `0`.

---

### [x] M4-T9: Commit Workflow (`All-or-Nothing` / `Valid Only`), Import History & M4 Exit Demo
- **Estimate:** 60 min
- **Files (2):** `web/src/components/admin/ImportsClient.tsx`, `web/src/components/admin/ImportHistoryTable.tsx`
- **Links:** [PRD FR-06](./PRD.md#fr-06-csv-bulk-import-students-courses-enrollments) · [PLAN M4 Demo](./PLAN.md#m4--2nd-riskiest-flow-csv-bulk-import-with-dry-run-validation-week-6)
- **Work:**
  - Add the **Confirm & Commit** panel inside `ImportsClient.tsx` with radio selector (`ALL_OR_NOTHING` vs. `VALID_ONLY`), disabling `ALL_OR_NOTHING` cleanly with explanation when `error_rows > 0`, displaying committed counts + direct link to view imported records (`/admin/students`, `/admin/academic/courses`, or `/admin/enrollments`), and refreshing history.
  - Build `ImportHistoryTable.tsx` listing recent campus import jobs (`import_type`, `status`, Total/Valid/Error counts, timestamp in `Asia/Phnom_Penh`, and action to inspect a `DRY_RUN` job or download `errors.csv`).
  - Run full verification (`gen:api-types`, `typecheck`, `lint`, `docker compose up -d --build`, `docker compose exec api sh -c "alembic upgrade head && alembic check && pytest -v"`) and execute the full **M4 Exit Demo** end-to-end.
- **Done when:** Admin downloads the Students CSV template → uploads an Excel UTF-8 BOM Khmer CSV with 50 valid students and 3 invalid rows (unknown major, duplicate student code, invalid shift) → downloads the row-level Error Report CSV → commits the 50 valid rows (`VALID_ONLY`) → verifies all 50 students are immediately searchable in `/km/admin/students` with a single batched `CSV_IMPORT_COMMITTED` audit log entry, and all backend/frontend checks pass green.

---

### M4 Milestone Exit Demo
> **Demo:** Admin downloads the Students CSV template, uploads an Excel-saved Khmer CSV containing 50 valid students and 3 intentionally invalid rows (unknown major, duplicate student code, invalid shift), downloads the row-level Error Report CSV, commits the 50 valid rows, and verifies all 50 students are immediately searchable in `/admin/students` with a single batched audit log entry.

---

## M5 — Holiday-Aware Schedules, UTF-8 BOM CSV Exports & Audit Log Viewer (Complete)

**Milestone:** [PLAN M5 — Holiday-Aware Schedules, UTF-8 BOM CSV Exports & Audit Log Viewer (Week 7)](./PLAN.md#m5--holiday-aware-schedules-utf-8-bom-csv-exports--audit-log-viewer-week-7)  
**PRD Coverage:** `FR-04` (Holiday Calendar CRUD & holiday-paused Mon–Sat schedules), `FR-05` (Up-to-date Instructor & Student schedules), `FR-09` (UTF-8 BOM + formula-escaped CSV Exports for Students, Rosters, Grade Sheets), `FR-10` (Read-only filterable Admin Audit Log Viewer with before/after JSON diff)  
**New Dependencies:** None (reuses `csv_utils.py`, SQLAlchemy 2.x, Pydantic v2, Next.js App Router, Zod, and Tailwind CSS)

---

### [x] M5-T1: `Holiday` ORM Model, Migration `0006_holidays_and_audit_indexes` & Cambodian Holiday Seed
- **Estimate:** 45 min
- **Files (5):** `api/app/models/holiday.py`, `api/app/models/__init__.py`, `api/migrations/versions/0006_holidays_and_audit_indexes.py`, `api/app/seed.py`, `api/tests/test_holiday_model.py`
- **Links:** [PRD FR-04](./PRD.md#fr-04-academic-catalog-semesters-sections--holiday-calendar) · [DESIGN §4.2](./DESIGN.md#42-core-tables--key-constraints) · [PLAN M5](./PLAN.md#m5--holiday-aware-schedules-utf-8-bom-csv-exports--audit-log-viewer-week-7)
- **Work:**
  - Define `Holiday` SQLAlchemy 2.x model (`holidays` table): `id` (`uuidv7()`), `campus_id` (FK `campuses.id`), `name_kh`, `name_en`, `start_date DATE`, `end_date DATE CHECK (end_date >= start_date)`, `category` (`CHECK IN ('NATIONAL', 'BUDDHIST', 'INTERNATIONAL')`), `created_at`, plus index `ix_holidays_campus_dates` on `(campus_id, start_date, end_date)`.
  - Author migration `0006_holidays_and_audit_indexes.py` (revising `0005_csv_import_jobs`) creating `holidays` and composite index `ix_audit_logs_campus_created_entity` on `audit_logs(campus_id, created_at DESC, entity_type)`.
  - Add idempotent Cambodian National, Buddhist, and International holiday seeding to `api/app/seed.py` (Khmer New Year, Visak Bochea, Meak Bochea, Pchum Ben, Water Festival, Independence Day, International New Year).
  - Write `api/tests/test_holiday_model.py` verifying zero-drift schema, `CHECK` constraint rejections (`end_date < start_date`, invalid category), and idempotent seeding.
- **Done when:** `docker compose exec api sh -c "alembic upgrade head && alembic check && python -m app.seed && pytest tests/test_holiday_model.py"` exits `0`.

---

### [x] M5-T2: Holiday Calendar CRUD API (`/api/v1/holidays`) & RBAC Tests
- **Estimate:** 45 min
- **Files (5):** `api/app/schemas/holidays.py`, `api/app/services/holiday_service.py`, `api/app/blueprints/holidays.py`, `api/app/__init__.py`, `api/tests/test_holidays_api.py`
- **Links:** [PRD FR-04](./PRD.md#fr-04-academic-catalog-semesters-sections--holiday-calendar) · [DESIGN §5.1](./DESIGN.md#51-authentication--rbac-enforcement)
- **Work:**
  - Define Pydantic v2 schemas (`CreateHolidayRequest`, `UpdateHolidayRequest`, `serialize_holiday`) enforcing `end_date >= start_date` and `category in ('NATIONAL', 'BUDDHIST', 'INTERNATIONAL')`.
  - Implement campus-scoped `holiday_service.py` and `holidays_bp` (`/api/v1/holidays`):
    - `GET /api/v1/holidays?from=&to=&category=` (accessible to authenticated campus users; supports date-range overlap filtering `start_date <= to AND end_date >= from`).
    - `POST /api/v1/holidays`, `PATCH /api/v1/holidays/<id>`, `DELETE /api/v1/holidays/<id>` (`ADMIN`-only).
  - Write `api/tests/test_holidays_api.py` covering CRUD, date-range overlap filtering, invalid date range (`422`), and RBAC (`401` unauthenticated, `403` for `INSTRUCTOR`/`STUDENT` mutations).
- **Done when:** `docker compose exec api pytest tests/test_holidays_api.py` passes green.

---

### [x] M5-T3: Holiday-Aware Instructor & Student Mon–Sat Schedule API (`/api/v1/{instructor,student}/me/schedule`)
- **Estimate:** 55 min
- **Files (4):** `api/app/services/schedule_service.py`, `api/app/blueprints/schedules.py`, `api/app/__init__.py`, `api/tests/test_schedules_api.py`
- **Links:** [PRD FR-04](./PRD.md#fr-04-academic-catalog-semesters-sections--holiday-calendar) · [PRD FR-05](./PRD.md#fr-05-registrar-managed-course-enrollments) · [PLAN M5](./PLAN.md#m5--holiday-aware-schedules-utf-8-bom-csv-exports--audit-log-viewer-week-7)
- **Work:**
  - Implement `schedule_service.py` resolving the target week (`MON`–`SAT` in `Asia/Phnom_Penh` around optional `?date=YYYY-MM-DD`, never Sunday) and target semester (optional `?semester_id=`, defaulting to `ACTIVE` semester).
  - Build `GET /api/v1/instructor/me/schedule` (`INSTRUCTOR` role, strictly `sections.instructor_id == current_user.id`) and `GET /api/v1/student/me/schedule` (`STUDENT` role, strictly `ENROLLED` sections for `students.user_id == current_user.id`).
  - Overlay campus `holidays` onto each day (`MON`–`SAT`) and each scheduled class slot (`is_paused_holiday: true` + matched holiday objects), plus return upcoming semester holidays.
  - Write `api/tests/test_schedules_api.py` verifying holiday date-overlap pausing (single-day Visak Bochea & multi-day Khmer New Year), Morning/Afternoon Mon–Sat structure, and strict RBAC/ownership isolation.
- **Done when:** `docker compose exec api pytest tests/test_schedules_api.py` passes green.

---

### [x] M5-T4: UTF-8 BOM CSV Exports API (`/api/v1/exports/*`) & Formula-Escaping Tests
- **Estimate:** 55 min
- **Files (4):** `api/app/services/export_service.py`, `api/app/blueprints/exports.py`, `api/app/__init__.py`, `api/tests/test_exports_api.py`
- **Links:** [PRD FR-09](./PRD.md#fr-09-csv-exports) · [DESIGN §5.4](./DESIGN.md#54-csv-bulk-import--utf-8-bom-exports-import_servicepy-export_servicepy) · [AGENTS.md](../AGENTS.md)
- **Work:**
  - Implement `export_service.py` reusing `encode_utf8_bom_csv` / `escape_csv_cell` (`\xef\xbb\xbf` UTF-8 BOM + prefixing `=`, `+`, `-`, `@`, `\t`, `\r` with `'`):
    - `GET /api/v1/exports/students.csv` (`ADMIN`-only; honors the exact same search & multi-facet filters as `GET /api/v1/students`).
    - `GET /api/v1/exports/sections/<section_id>/roster.csv` (`ADMIN` or assigned `INSTRUCTOR`).
    - `GET /api/v1/exports/sections/<section_id>/grades.csv` (`ADMIN` or assigned `INSTRUCTOR`; exports student code, bilingual names, letter grade, grade points, section grade status, and publish status).
  - Write `api/tests/test_exports_api.py` verifying UTF-8 BOM prefix bytes, Khmer script fidelity, formula-injection escaping (`=HYPERLINK(...)`, `+cmd`, `-1`, `@evil`), student filter parity, and RBAC (`403` for unassigned instructor or student).
- **Done when:** `docker compose exec api pytest tests/test_exports_api.py` passes green.

---

### [x] M5-T5: Admin Read-Only Audit Log Viewer API (`GET /api/v1/audit-logs`) & Filter/RBAC Tests
- **Estimate:** 50 min
- **Files (4):** `api/app/services/audit_service.py`, `api/app/blueprints/audit_logs.py`, `api/app/__init__.py`, `api/tests/test_audit_logs_api.py`
- **Links:** [PRD FR-10](./PRD.md#fr-10-automated-audit-log) · [DESIGN §4.3](./DESIGN.md#43-audit-log-immutability-trigger-postgresql-18)
- **Work:**
  - Extend `api/app/services/audit_service.py` with campus-scoped paginated `list_audit_logs(...)` supporting filters: `from` / `to` (ISO date/timestamp), `actor_user_id`, `action` (e.g. `GRADE_OVERRIDDEN`, `CSV_IMPORT_COMMITTED`), `entity_type`, `student_id` (matching student or related enrollment/grade entity), and `q` (reason/action/entity search), returning actor summary (`full_name_kh`, `full_name_en`, `email`, `role`), `before_data`, `after_data`, `reason`, `ip_address`, and `created_at`.
  - Expose strictly read-only `ADMIN` endpoint `GET /api/v1/audit-logs` in `api/app/blueprints/audit_logs.py` (no mutation routes).
  - Write `api/tests/test_audit_logs_api.py` covering RBAC (`401`/`403` for `INSTRUCTOR`/`STUDENT`), filtering by `action=GRADE_OVERRIDDEN`, date range, `entity_type`, and pagination.
- **Done when:** `docker compose exec api pytest tests/test_audit_logs_api.py` and the full backend suite pass green.

---

### [x] M5-T6: OpenAPI 3.1 Spec Sync (`0.6.0`), Regenerated Web Types & Typed M5 Client
- **Estimate:** 50 min
- **Files (3):** `api/openapi.yaml`, `web/src/lib/api-types.d.ts`, `web/src/lib/api-client.ts`
- **Links:** [DESIGN §1.2](./DESIGN.md#12-mitigating-the-main-trade-off) · [AGENTS.md](../AGENTS.md)
- **Work:**
  - Bump `api/openapi.yaml` to `0.6.0` and document `/api/v1/holidays*`, `/api/v1/instructor/me/schedule`, `/api/v1/student/me/schedule`, `/api/v1/exports/*`, and `/api/v1/audit-logs` with full request/response schemas.
  - Regenerate `web/src/lib/api-types.d.ts` via `npm --prefix web run gen:api-types`.
  - Add typed client functions & export URL builders in `web/src/lib/api-client.ts` (`listHolidays`, `createHoliday`, `updateHoliday`, `deleteHoliday`, `getInstructorSchedule`, `getStudentSchedule`, `listAuditLogs`, `getStudentsExportCsvUrl`, `getSectionRosterExportCsvUrl`, `getSectionGradesExportCsvUrl`).
- **Done when:** `npm --prefix web run gen:api-types && npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M5-T7: Bilingual M5 Dictionary Parity (`en.json` / `km.json`) & Role Navigation Links
- **Estimate:** 45 min
- **Files (3):** `web/messages/en.json`, `web/messages/km.json`, `web/src/components/AppShell.tsx`
- **Links:** [PRD FR-02](./PRD.md#fr-02-bilingual-ui-khmer--english-i18n) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Add 100%-matched English and Khmer keys under `shell.{holidays,auditLogs,schedule}`, `adminHolidays`, `scheduleView`, `csvExports`, and `adminAuditLogs`.
  - Wire new navigation items into `web/src/components/AppShell.tsx`:
    - `ADMIN`: `Holidays` (`/[locale]/admin/holidays`) and `Audit Logs` (`/[locale]/admin/audit-logs`).
    - `INSTRUCTOR`: `Schedule` (`/[locale]/instructor/schedule`).
    - `STUDENT`: `Schedule` (`/[locale]/student/schedule`).
- **Done when:** EN/KM key & placeholder parity script reports `0` mismatches and `npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M5-T8: Admin Holiday Calendar CRUD UI (`/[locale]/admin/holidays`)
- **Estimate:** 55 min
- **Files (2):** `web/src/app/[locale]/admin/holidays/page.tsx`, `web/src/components/admin/HolidaysClient.tsx`
- **Links:** [PRD FR-04](./PRD.md#fr-04-academic-catalog-semesters-sections--holiday-calendar) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Build `ADMIN`-guarded SSR page `/[locale]/admin/holidays` preloading campus holidays.
  - Build `HolidaysClient.tsx` with category filter tabs (`ALL`, `NATIONAL`, `BUDDHIST`, `INTERNATIONAL`), color-coded category badges, bilingual Create/Edit modal with Zod validation (`end_date >= start_date`), and Delete confirmation.
- **Done when:** Admin can create, filter, edit, and delete bilingual holidays in `/en/admin/holidays` and `/km/admin/holidays`, with `npm --prefix web run typecheck && npm --prefix web run lint` exiting `0`.

---

### [x] M5-T9: Holiday-Aware Mon–Sat Schedules UI (`/[locale]/instructor/schedule` & `/[locale]/student/schedule`)
- **Estimate:** 60 min
- **Files (3):** `web/src/components/schedule/ScheduleGrid.tsx`, `web/src/app/[locale]/instructor/schedule/page.tsx`, `web/src/app/[locale]/student/schedule/page.tsx`
- **Links:** [PRD FR-04](./PRD.md#fr-04-academic-catalog-semesters-sections--holiday-calendar) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts) · [PLAN M5](./PLAN.md#m5--holiday-aware-schedules-utf-8-bom-csv-exports--audit-log-viewer-week-7)
- **Work:**
  - Build reusable `ScheduleGrid.tsx` displaying a responsive **Mon–Sat** timetable (grouped by `MORNING` and `AFTERNOON` shifts — never Sunday), week navigation controls (*Previous Week* / *This Week* / *Next Week* + date picker), automatic **Paused — Holiday** banners/badges on celebration dates with localized holiday names, and an upcoming semester holidays sidebar/list.
  - Build `INSTRUCTOR`-guarded `/[locale]/instructor/schedule` and `STUDENT`-guarded `/[locale]/student/schedule` SSR pages preloading the current `Asia/Phnom_Penh` week.
- **Done when:** Both Instructor and Student see their Mon–Sat Morning/Afternoon sections and automatic **Paused — Holiday** banners on Cambodian holiday dates in `/en` and `/km`, with `typecheck` & `lint` exiting `0`.

---

### [x] M5-T10: One-Click UTF-8 BOM CSV Export Buttons (Students, Rosters & Grade Sheets)
- **Estimate:** 40 min
- **Files (4):** `web/src/components/admin/StudentsDirectoryClient.tsx`, `web/src/components/roster/SectionRosterView.tsx`, `web/src/components/instructor/GradeEntryClient.tsx`, `web/src/components/admin/AdminGradesClient.tsx`
- **Links:** [PRD FR-09](./PRD.md#fr-09-csv-exports) · [PLAN M5](./PLAN.md#m5--holiday-aware-schedules-utf-8-bom-csv-exports--audit-log-viewer-week-7)
- **Work:**
  - Add bilingual **Export CSV** download buttons using the typed URL builders from `api-client.ts`:
    - Filtered Student Directory (`/api/v1/exports/students.csv` reflecting active search & facet filters).
    - Section Roster (`/api/v1/exports/sections/{id}/roster.csv`) for both Admin and Instructor views.
    - Section Grade Sheet (`/api/v1/exports/sections/{id}/grades.csv`) for Instructor grade entry and Admin grade review views.
- **Done when:** Clicking Export CSV downloads UTF-8 BOM Khmer CSV files directly from all 3 views with `npm --prefix web run typecheck && npm --prefix web run lint` exiting `0`.

---

### [x] M5-T11: Admin Audit Log Viewer UI (`/[locale]/admin/audit-logs`), Diff Drawer & M5 Exit Demo
- **Estimate:** 60 min
- **Files (3):** `web/src/app/[locale]/admin/audit-logs/page.tsx`, `web/src/components/admin/AuditLogsClient.tsx`, `web/src/components/admin/AuditDiffDrawer.tsx`
- **Links:** [PRD FR-10](./PRD.md#fr-10-automated-audit-log) · [PLAN M5 Demo](./PLAN.md#m5--holiday-aware-schedules-utf-8-bom-csv-exports--audit-log-viewer-week-7)
- **Work:**
  - Build `ADMIN`-guarded SSR page `/[locale]/admin/audit-logs` preloading recent campus audit entries.
  - Build `AuditLogsClient.tsx` with read-only filters (date range, action selector including `GRADE_OVERRIDDEN` / `GRADE_LOCKED` / `CSV_IMPORT_COMMITTED`, entity type, search query, pagination) and timestamps in `Asia/Phnom_Penh`.
  - Build `AuditDiffDrawer.tsx` inspecting `before_data` vs. `after_data` JSON diffs side-by-side along with actor, IP address, and override `reason`.
  - Run full verification (`gen:api-types`, `typecheck`, `lint`, `docker compose up -d --build`, `alembic upgrade head && alembic check && pytest -v`) and execute the full **M5 Milestone Exit Demo** end-to-end.
- **Done when:** Admin adds Visak Bochea to the Holiday Calendar → Student & Instructor Mon–Sat schedules automatically show classes paused on that date → Instructor exports a UTF-8 BOM Khmer grade sheet CSV cleanly → Admin opens `/admin/audit-logs`, filters by `GRADE_OVERRIDDEN`, and inspects the before/after JSON diff and reason, with all backend & frontend checks green.

---

### M5 Milestone Exit Demo
> **Demo:** Admin adds Visak Bochea to the Holiday Calendar and opens the Student and Instructor Mon–Sat schedules to show classes automatically marked paused on that date; Instructor exports a Khmer grade sheet CSV and opens it cleanly in Excel with zero garbled characters; Admin opens `/admin/audit-logs`, filters by `GRADE_OVERRIDDEN`, and inspects the before/after JSON diff and reason.

---

## M6 — shadcn/ui Role Overviews, Hardening, Backups & Production Launch (Complete)

**Milestone:** [PLAN M6 — Hardening, Real SBU Migration Dry Run, Backups & Production Launch (Week 8)](./PLAN.md#m6--hardening-real-sbu-migration-dry-run-backups--production-launch-week-8)  
**PRD Coverage:** `FR-02` (100% EN/KM i18n Parity & SBU Branding), `NFRs` (Security Headers, Auth Rate Limiting, JSON Logging, 5,000-Student p95 < 500 ms Benchmark, Automated Daily `pg_dump` Backups & Restore Drill, Responsive Mobile/Desktop QA, Launch Readiness), Role Overview Dashboards (`/admin`, `/instructor`, `/student`) with **shadcn/ui**  
**New Dependencies (confirm before M6-T1):** Frontend `clsx`, `tailwind-merge`, `class-variance-authority`, `lucide-react`, `@radix-ui/react-slot` (for shadcn/ui primitives under Tailwind CSS v4)

---

### [x] M6-T1: shadcn/ui Foundation Setup (`web/` Tailwind v4 Theme, `cn()` & Core UI Primitives)
- **Estimate:** 50 min
- **Files (7):** `web/package.json`, `web/components.json`, `web/src/app/globals.css`, `web/src/lib/utils.ts`, `web/src/components/ui/card.tsx`, `web/src/components/ui/badge.tsx`, `web/src/components/ui/button.tsx`, `web/src/components/ui/separator.tsx`
- **Links:** [PRD FR-02](./PRD.md#fr-02-bilingual-ui-khmer--english-i18n) · [DESIGN §6.2](./DESIGN.md#62-bilingual-khmer--english-ux-rules)
- **Work:**
  - Confirm and install shadcn/ui core frontend dependencies (`clsx`, `tailwind-merge`, `class-variance-authority`, `lucide-react`, `@radix-ui/react-slot`) in `web/package.json`.
  - Add `web/components.json` and `web/src/lib/utils.ts` (`cn()`).
  - Configure Tailwind CSS v4 shadcn design tokens in `web/src/app/globals.css` harmonized with SBU's saffron/amber & warm stone institutional theme while preserving `.font-khmer` (`line-height: 1.65`).
  - Add reusable shadcn/ui primitives in `web/src/components/ui/`: `Card` (`CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`), `Badge`, `Button` (with `asChild` via `@radix-ui/react-slot`), and `Separator`.
- **Done when:** `npm --prefix web run typecheck && npm --prefix web run lint` exits `0` and all shadcn/ui primitives compile cleanly with Khmer-safe typography.

---

### [x] M6-T2: Bilingual Overview Dictionary Parity (`en.json` / `km.json`) & Automated i18n Parity Script
- **Estimate:** 45 min
- **Files (4):** `web/messages/en.json`, `web/messages/km.json`, `web/scripts/check-i18n-parity.mjs`, `web/package.json`
- **Links:** [PRD FR-02](./PRD.md#fr-02-bilingual-ui-khmer--english-i18n) · [PLAN M6](./PLAN.md#m6--hardening-real-sbu-migration-dry-run-backups--production-launch-week-8)
- **Work:**
  - Add 100%-matched English and Khmer keys under `overview.admin`, `overview.instructor`, and `overview.student` (replacing the stale M1 `comingSoonNotice` with live KPI card labels, quick-action module titles/descriptions, holiday/grade alerts, and empty states).
  - Create `web/scripts/check-i18n-parity.mjs` validating 100% key parity, non-empty strings, and identical ICU `{placeholder}` sets across `en.json` and `km.json`, and wire `"check:i18n"` in `web/package.json`.
- **Done when:** `npm --prefix web run check:i18n && npm --prefix web run typecheck && npm --prefix web run lint` exits `0` with `0` mismatches.

---

### [x] M6-T3: Admin Overview Dashboard Upgrade with shadcn/ui (`/[locale]/admin`)
- **Estimate:** 60 min
- **Files (2):** `web/src/app/[locale]/admin/page.tsx`, `web/src/components/admin/AdminOverviewView.tsx`
- **Links:** [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts) · [PRD §2.1](./PRD.md#21-user-personas)
- **Work:**
  - Upgrade `web/src/app/[locale]/admin/page.tsx` to fetch live Phnom Penh Main Campus data in parallel via SSR (`listStudents`, `listSemesters`, `listAdminSections`, `listHolidays`, `listAuditLogs`, `listUsers`) and pass structured KPIs + recent items into `AdminOverviewView.tsx`.
  - Build `AdminOverviewView.tsx` using shadcn/ui `Card`, `Badge`, `Button`, `Separator`, and `lucide-react` icons:
    - Top KPI stat cards: Active Students, Active Semester, Sections Pending Grade Review (`SUBMITTED`), and Upcoming Campus Holidays.
    - Quick-action module launcher grid covering all Registrar workflows (Students, Academic Catalog, Semesters & Sections, Holiday Calendar, Enrollments, CSV Bulk Import, Grade Publishing, Audit Logs, Users).
    - Recent Audit Activity & Pending Grade Review summary panels with direct drill-down links.
- **Done when:** `/en/admin` and `/km/admin` display live campus KPIs and shadcn/ui quick-action cards (no `comingSoonNotice`), and `npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [x] M6-T4: Instructor & Student Overview Dashboards Upgrade with shadcn/ui (`/[locale]/instructor` & `/[locale]/student`)
- **Estimate:** 60 min
- **Files (4):** `web/src/app/[locale]/instructor/page.tsx`, `web/src/components/instructor/InstructorOverviewView.tsx`, `web/src/app/[locale]/student/page.tsx`, `web/src/components/student/StudentOverviewView.tsx`
- **Links:** [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts) · [PRD §7 Responsive UX](./PRD.md#7-non-functional-requirements-nfrs)
- **Work:**
  - Upgrade `web/src/app/[locale]/instructor/page.tsx` + `InstructorOverviewView.tsx` using shadcn/ui components: live KPIs (Assigned Sections, Draft / Submitted / Locked grade counts, Total Enrolled Students, Holiday Pause indicator this week), upcoming Mon–Sat class cards, and direct links to Schedule, Rosters, and Grade Sheets.
  - Upgrade `web/src/app/[locale]/student/page.tsx` + `StudentOverviewView.tsx` (mobile-first `360px+`) using shadcn/ui components: bilingual student identity banner (Student ID, Monk/Lay badge, Faculty/Major, Study Shift, Foundation Year badge), live KPIs (Cumulative GPA, Earned vs. Attempted Credits, Weekly Classes), upcoming holiday notice, and one-click links to Profile, Mon–Sat Schedule, Published Grades, and Unofficial PDF Transcript.
- **Done when:** `/en/instructor`, `/km/instructor`, `/en/student`, and `/km/student` render live role dashboards cleanly on mobile and desktop with `npm --prefix web run typecheck && npm --prefix web run lint` exiting `0`.

---

### [x] M6-T5: Auth Login Rate Limiting, Structured JSON Request Logging & Production Gunicorn Tuning
- **Estimate:** 60 min
- **Files (5):** `api/app/security/rate_limit.py`, `api/app/logging_config.py`, `api/app/blueprints/auth.py`, `api/app/__init__.py`, `api/entrypoint.sh`, `api/tests/test_rate_limit_and_logging.py`
- **Links:** [PRD §7 Security & Observability](./PRD.md#7-non-functional-requirements-nfrs) · [PLAN M6](./PLAN.md#m6--hardening-real-sbu-migration-dry-run-backups--production-launch-week-8)
- **Work:**
  - Implement sliding-window login rate limiting on `POST /api/v1/auth/login` (keyed by client IP + normalized email, returning `429 Too Many Requests` + `Retry-After` header; configurable thresholds via `Config`).
  - Add structured JSON request/error logging (`timestamp`, `level`, `request_id`, `method`, `path`, `status`, `duration_ms`, `actor_role`, `campus_id`, `ip`) in `api/app/logging_config.py` wired into `create_app()`.
  - Tune `api/entrypoint.sh` Gunicorn defaults (`--workers`, `--threads`, `--timeout`, `--graceful-timeout`, `--access-logfile -`, `--error-logfile -`).
  - Write `api/tests/test_rate_limit_and_logging.py` verifying `429` rate-limit behavior, window reset, and structured JSON log formatting.
- **Done when:** `docker compose exec api pytest tests/test_rate_limit_and_logging.py` passes green.

---

### [x] M6-T6: Nginx Security Headers, `docker-compose.prod.yml` & Automated `pg_dump` Backup/Restore Scripts
- **Estimate:** 60 min
- **Files (5):** `nginx/nginx.conf`, `docker-compose.prod.yml`, `ops/backup.sh`, `ops/restore.sh`, `docs/DEPLOY.md`
- **Links:** [PRD §7 Backup & Recovery](./PRD.md#7-non-functional-requirements-nfrs) · [DESIGN §7.2](./DESIGN.md#72-backup--deployment)
- **Work:**
  - Add security headers in `nginx/nginx.conf` (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Content-Security-Policy`, `proxy_hide_header X-Powered-By`).
  - Author `docker-compose.prod.yml` mounting a persistent backup volume and running a daily `pg_dump -Fc` cron backup service (`/backups/sbu_YYYY-MM-DD.dump` with 30-day retention).
  - Write executable `ops/backup.sh` and `ops/restore.sh` (with safety prompts/flags) and document the full backup/restore drill & production env hardening checklist in `docs/DEPLOY.md`.
- **Done when:** Running `ops/backup.sh` produces a non-empty PostgreSQL 18 custom-format `.dump` archive and restoring it with `ops/restore.sh` into a clean verification database preserves all tables and seeded Phnom Penh records.

---

### [x] M6-T7: 5,000-Student Performance Benchmark & PostgreSQL 18 `EXPLAIN ANALYZE` Verification
- **Estimate:** 55 min
- **Files (2):** `api/scripts/benchmark_5k_students.py`, `api/tests/test_performance_benchmark.py`
- **Links:** [PRD §7 Scale & Performance](./PRD.md#7-non-functional-requirements-nfrs) · [PLAN M6](./PLAN.md#m6--hardening-real-sbu-migration-dry-run-backups--production-launch-week-8)
- **Work:**
  - Build `api/scripts/benchmark_5k_students.py` generating a synthetic 5,000-student Phnom Penh dataset (Khmer & English names, `MONK_NOVICE` + `LAY`, 4 faculties, 2 shifts) inside an isolated transaction/test schema, capturing PostgreSQL 18 `EXPLAIN ANALYZE` plans for `pg_trgm` substring searches and multi-facet queries, and measuring p95 read latency (**< 500 ms**) plus WeasyPrint PDF transcript render latency (**< 3 seconds**).
  - Add `api/tests/test_performance_benchmark.py` asserting p95 search/facet read latency **< 500 ms** and index usage on PostgreSQL 18.
- **Done when:** `docker compose exec api pytest tests/test_performance_benchmark.py` passes green with p95 reads **< 500 ms** and PDF transcript render **< 3 seconds**.

---

### [x] M6-T8: Official SBU Institutional Crest/Seal & Bilingual Branding Polish (Login, Header & Transcript PDF)
- **Estimate:** 50 min
- **Files (4):** `web/public/sbu-crest.svg`, `web/src/app/[locale]/layout.tsx`, `web/src/app/[locale]/login/page.tsx`, `api/app/templates/transcript.html`
- **Links:** [PRD FR-02](./PRD.md#fr-02-bilingual-ui-khmer--english-i18n) · [PRD FR-08](./PRD.md#fr-08-printable-bilingual-pdf-unofficial-transcripts) · [PLAN M6](./PLAN.md#m6--hardening-real-sbu-migration-dry-run-backups--production-launch-week-8)
- **Work:**
  - Create a clean vector SBU Phnom Penh institutional crest SVG (`web/public/sbu-crest.svg`) and embed matching vector emblem + refined Khmer serif header styling in `api/app/templates/transcript.html`.
  - Integrate the crest and polished bilingual identity into the global header (`web/src/app/[locale]/layout.tsx`) and `/[locale]/login` (upgraded with shadcn/ui `Card` + `Button`) while preserving Khmer `line-height: 1.65` and zero clipped subscripts.
- **Done when:** `/en/login`, `/km/login`, global header, and generated PDF transcript render the SBU crest and bilingual Khmer/English typography cleanly, and `docker compose exec api pytest tests/test_transcript_pdf.py` passes in **< 3 seconds**.

---

### [x] M6-T9: CI Parity Gates (`check:i18n`, OpenAPI ↔ TypeScript Sync & Production Build)
- **Estimate:** 45 min
- **Files (2):** `.github/workflows/ci.yml`, `api/tests/test_openapi_spec.py`
- **Links:** [PLAN Definition of Done](./PLAN.md#definition-of-done-applied-to-every-milestone) · [DESIGN §1.2](./DESIGN.md#12-mitigating-the-main-trade-off)
- **Work:**
  - Update `.github/workflows/ci.yml` `web-check` job to run `npm run check:i18n`, `npm run gen:api-types` + `git diff --exit-code web/src/lib/api-types.d.ts` (blocking drifted OpenAPI specs), `npm run typecheck`, `npm run lint`, and `npm run build`.
  - Add `api/tests/test_openapi_spec.py` validating `api/openapi.yaml` parses cleanly as OpenAPI 3.1 and documents every registered `/api/v1/*` blueprint route.
- **Done when:** `docker compose exec api pytest tests/test_openapi_spec.py` passes green and all `web-check` CI steps (`check:i18n`, `gen:api-types` zero-diff, `typecheck`, `lint`, `build`) exit `0`.

---

### [x] M6-T10: Realistic SBU Migration Dry Run, Backup-Restore Drill, Responsive QA & M6 Launch Exit Demo
- **Estimate:** 60 min
- **Files (2):** `ops/sbu_migration_dry_run.py`, `docs/LAUNCH_CHECKLIST.md`
- **Links:** [PLAN M6 Demo](./PLAN.md#m6--hardening-real-sbu-migration-dry-run-backups--production-launch-week-8) · [PRD §1.4](./PRD.md#14-measurable-v1-success-criteria)
- **Work:**
  - Write `ops/sbu_migration_dry_run.py` generating anonymized Excel UTF-8 BOM Khmer SBU Phnom Penh migration CSVs (Courses, Students — both Monks/Novices & Lay, and Enrollments) and verifying the full dry-run → error report → commit flow end-to-end against the live stack.
  - Execute the backup-and-restore drill (`ops/backup.sh` → `ops/restore.sh`), verify responsive mobile (`360px`) & registrar desktop (`1280px+`) rendering across all 3 shadcn/ui Overviews and core screens in both `/en` and `/km`, document launch sign-off in `docs/LAUNCH_CHECKLIST.md`, and run the complete **M6 Production Launch Exit Demo**.
- **Done when:** Backup/restore drill passes, SBU CSV migration dry-run + commit passes, full Admin → Instructor → Student bilingual walkthrough (including shadcn/ui Overviews and PDF transcript < 3s) passes on desktop & mobile, and the entire backend/frontend/Docker CI suite is green.

---

### M6 Milestone Exit Demo
> **Demo:** Run a verified backup-and-restore drill on the production Docker Compose stack, import a full batch of realistic anonymized SBU Phnom Penh student/course/enrollment spreadsheets, walk through the complete Admin → Instructor → Student flow (starting from the new shadcn/ui live Overview dashboards) in both Khmer and English on desktop and mobile (including PDF transcript download in < 3s), and confirm all CI checks (pytest, OpenAPI parity, i18n parity, typecheck, lint, Docker builds) and health monitors are green.

---

## M7 — Class Attendance Tracking (v2.1: Holiday-Aware Mon–Sat Roll Call, Absence Alerts & CSV Exports)

**Milestone:** [PLAN M7 — Class Attendance Tracking (v2.1 · Week 9)](./PLAN.md#m7--class-attendance-tracking-v21--week-9)  
**PRD Coverage:** [PRD §5 v2 Roadmap](./PRD.md#5-out-of-scope-v1--future-roadmap) (`Class Attendance Tracking`), built on SBU's Mon–Sat Morning/Afternoon schedule (`FR-04`), Holiday Pause calendar (`FR-04c`), UTF-8 BOM CSV Exports (`FR-09`), and Immutable Audit Log (`FR-10`)  
**New Dependencies:** None (reuses SQLAlchemy 2.x, Alembic, Pydantic v2, Zod, `next-intl`, and existing M6 shadcn/ui primitives)

---

### [ ] M7-T1: Attendance ORM Models (`attendance_sessions`, `attendance_records`), Migration `0007` & Sample Seed Sessions
- **Estimate:** 60 min
- **Files (5):** `api/app/models/attendance.py`, `api/app/models/__init__.py`, `api/migrations/versions/0007_attendance_tracking.py`, `api/app/seed.py`, `api/tests/test_attendance_model.py`
- **Links:** [PRD §5 v2 Roadmap](./PRD.md#5-out-of-scope-v1--future-roadmap) · [DESIGN §4.1](./DESIGN.md#41-conventions) · [PLAN M7](./PLAN.md#m7--class-attendance-tracking-v21--week-9)
- **Work:**
  - Define SQLAlchemy 2.x models in `api/app/models/attendance.py` with `uuidv7()` PKs and mandatory `campus_id` FKs:
    - `AttendanceSession`: `campus_id`, `section_id`, `session_date` (`DATE`), `topic_kh`, `topic_en`, `notes`, `recorded_by` (FK `users.id`), `created_at`, `updated_at`; `UNIQUE (section_id, session_date)` and composite index `(campus_id, section_id, session_date DESC)`.
    - `AttendanceRecord`: `campus_id`, `attendance_session_id` (FK `attendance_sessions.id` `ON DELETE CASCADE`), `enrollment_id` (FK `enrollments.id`), `student_id` (FK `students.id`), `status` (`CHECK IN ('PRESENT','LATE','ABSENT','EXCUSED')`), `note`, `marked_by` (FK `users.id`), `marked_at`; `UNIQUE (attendance_session_id, enrollment_id)` and reporting indexes on `(campus_id, student_id, status)` and `(campus_id, enrollment_id)`.
  - Author migration `0007_attendance_tracking.py` and export both models in `api/app/models/__init__.py`.
  - Extend idempotent `api/app/seed.py` with 3 realistic Mon–Sat attendance sessions on the active Phnom Penh section (mixing `PRESENT`, `LATE`, `EXCUSED` for a monastic ceremony, and `ABSENT` so both normal and at-risk attendance states are immediately testable).
  - Write `api/tests/test_attendance_model.py` verifying DB `CHECK` constraints, `UNIQUE` constraints, cascade deletion, and idempotent seed counts.
- **Done when:** `docker compose exec api sh -c "alembic upgrade head && alembic check && python -m app.seed && python -m app.seed && pytest tests/test_attendance_model.py"` exits `0` with zero schema drift.

---

### [ ] M7-T2: Attendance Service (`attendance_service.py`) — Holiday/Mon–Sat Guards, `Decimal` Rates & Audit Trail + Unit Tests
- **Estimate:** 60 min
- **Files (3):** `api/app/services/attendance_service.py`, `api/app/services/__init__.py`, `api/tests/test_attendance_service.py`
- **Links:** [PRD §3.4](./PRD.md#34-study-shifts-weekly-schedule--holiday-calendar) · [PRD FR-10](./PRD.md#fr-10-automated-audit-log) · [AGENTS.md](../AGENTS.md)
- **Work:**
  - Implement core domain logic in `api/app/services/attendance_service.py` (all queries strictly scoped by `campus_id`):
    - **Schedule & Holiday Guards:** Validate `session_date` is never Sunday (`422 sunday_forbidden`), matches `section.days_of_week` (`422 not_a_teaching_day`), falls within `semester.start_date..end_date` (`422 outside_semester_dates`), is not paused by an active `Holiday` (`409 holiday_paused` returning the blocking holiday details), and blocks `INSTRUCTOR` edits on `CLOSED` semesters (`409 semester_closed`, while permitting audited `ADMIN` corrections).
    - **Roll-Call Sheet Loader & Bulk Upsert:** `get_section_attendance_sheet(...)` returning date eligibility, active holiday pause info, session metadata, and active `ENROLLED` roster rows; `save_section_attendance_sheet(...)` atomically creating/updating `AttendanceSession` + `AttendanceRecord` rows inside one transaction and recording `ATTENDANCE_RECORDED` or `ATTENDANCE_UPDATED` in `audit_logs` with before/after diffs.
    - **Exact `Decimal` Rate & Alert Engine:** Calculate `attendance_rate` using `Decimal` (`ROUND_HALF_UP` to 2 decimals: `((PRESENT + LATE + EXCUSED) / total_sessions) * 100`, `None` when 0 sessions) and flag `at_risk = True` when `attendance_rate < Decimal("80.00")` or `absent_count >= 3`. Implement `get_section_attendance_summary(...)`, `get_student_attendance(...)`, and `list_attendance_alerts(...)`.
  - Write unit & service integration tests in `api/tests/test_attendance_service.py` covering Sunday rejection, off-day rejection, holiday-pause blocking, exact `Decimal` half-up percentages, at-risk flagging, closed-semester lock, and immutable audit entries.
- **Done when:** `docker compose exec api pytest tests/test_attendance_service.py` passes green.

---

### [ ] M7-T3: Attendance Roll-Call, Summary & At-Risk Alerts API (`blueprints/attendance.py`) + RBAC Tests
- **Estimate:** 60 min
- **Files (5):** `api/app/schemas/attendance.py`, `api/app/blueprints/attendance.py`, `api/app/blueprints/__init__.py`, `api/app/__init__.py`, `api/tests/test_attendance_api.py`
- **Links:** [PRD §2.2 RBAC](./PRD.md#22-rbac-permissions-matrix) · [PLAN M7](./PLAN.md#m7--class-attendance-tracking-v21--week-9)
- **Work:**
  - Create Pydantic v2 validation & serialization schemas in `api/app/schemas/attendance.py` (`SaveAttendanceSheetRequest`, `AttendanceRecordInput`, status enum validation, `NFC` text normalization for Khmer topics/notes, duplicate `enrollment_id` rejection).
  - Implement and register `attendance_bp` under `/api/v1`:
    - `GET /api/v1/sections/{section_id}/attendance/sessions` (`ADMIN` or assigned `INSTRUCTOR`)
    - `GET /api/v1/sections/{section_id}/attendance/sheet?date=YYYY-MM-DD` (`ADMIN` or assigned `INSTRUCTOR`)
    - `PUT /api/v1/sections/{section_id}/attendance/sheet` (`ADMIN` or assigned `INSTRUCTOR`)
    - `GET /api/v1/sections/{section_id}/attendance/summary` (`ADMIN` or assigned `INSTRUCTOR`)
    - `GET /api/v1/student/me/attendance` (`STUDENT`, strictly resolved from `students.user_id == g.current_user.id`)
    - `GET /api/v1/students/{student_id}/attendance` (`ADMIN`)
    - `GET /api/v1/admin/attendance/alerts` (`ADMIN`, paginated + filterable by `semester_id`, `faculty_id`, `major_id`, `study_shift`, `max_rate`, `min_absences`, `q`)
  - Write `api/tests/test_attendance_api.py` covering full RBAC matrix (`401` unauthenticated, `403` cross-instructor / student-calling-admin / instructor-calling-other-section), holiday-pause `409`, roll-call update diff in `audit_logs`, student self-service scoping, and admin at-risk filtering.
- **Done when:** `docker compose exec api pytest tests/test_attendance_api.py` passes green.

---

### [ ] M7-T4: Attendance UTF-8 BOM CSV Exports (Section Attendance Matrix & At-Risk Alerts) + Tests
- **Estimate:** 50 min
- **Files (3):** `api/app/services/export_service.py`, `api/app/blueprints/exports.py`, `api/tests/test_exports_api.py`
- **Links:** [PRD FR-09](./PRD.md#fr-09-csv-exports) · [DESIGN §5.4](./DESIGN.md#54-csv-bulk-import--utf-8-bom-exports-import_servicepy-export_servicepy)
- **Work:**
  - Extend `api/app/services/export_service.py` with:
    - `export_section_attendance_csv(...)`: exports one row per enrolled student (`student_code`, `full_name_kh`, `full_name_en`, `student_type`, dynamic chronological `YYYY-MM-DD` columns, `present_count`, `late_count`, `excused_count`, `absent_count`, `total_sessions`, `attendance_rate_pct`, `at_risk`) encoded with UTF-8 BOM (`\xef\xbb\xbf`) and CSV formula-injection escaping (`=`, `+`, `-`, `@`, `\t`, `\r`).
    - `export_attendance_alerts_csv(...)`: exports filtered campus at-risk students with course/section, faculty/major, absence counts, and attendance rate.
  - Expose `GET /api/v1/exports/sections/{section_id}/attendance.csv` (`ADMIN` or assigned `INSTRUCTOR`) and `GET /api/v1/exports/attendance/alerts.csv` (`ADMIN`) in `api/app/blueprints/exports.py`.
  - Extend `api/tests/test_exports_api.py` verifying UTF-8 BOM bytes, Khmer names, formula escaping, RBAC (`403` for unassigned instructors and students), and accurate `Decimal` percentages.
- **Done when:** `docker compose exec api pytest tests/test_exports_api.py` passes green.

---

### [ ] M7-T5: OpenAPI 3.1 Spec Sync, Parity Test, Generated Web Types & Typed Attendance Client
- **Estimate:** 50 min
- **Files (3):** `api/openapi.yaml`, `web/src/lib/api-types.d.ts`, `web/src/lib/api-client.ts`
- **Links:** [DESIGN §1.2](./DESIGN.md#12-mitigating-the-main-trade-off) · [AGENTS.md](../AGENTS.md)
- **Work:**
  - Document all 9 new M7 attendance & attendance-export endpoints and schemas in `api/openapi.yaml`.
  - Regenerate `web/src/lib/api-types.d.ts` via `npm --prefix web run gen:api-types` and verify `api/tests/test_openapi_spec.py` passes two-way route parity.
  - Add typed helpers and export URL builders in `web/src/lib/api-client.ts` (`listSectionAttendanceSessions`, `getSectionAttendanceSheet`, `saveSectionAttendanceSheet`, `getSectionAttendanceSummary`, `getMyAttendance`, `getStudentAttendance`, `listAttendanceAlerts`, `getSectionAttendanceExportUrl`, `getAttendanceAlertsExportUrl`).
- **Done when:** `docker compose exec api pytest tests/test_openapi_spec.py` passes green and `npm --prefix web run gen:api-types && npm --prefix web run typecheck && npm --prefix web run lint` exits `0`.

---

### [ ] M7-T6: Bilingual M7 Dictionary Parity (`en.json` / `km.json`) & Role Navigation Updates
- **Estimate:** 45 min
- **Files (3):** `web/messages/en.json`, `web/messages/km.json`, `web/src/components/AppShell.tsx`
- **Links:** [PRD FR-02](./PRD.md#fr-02-bilingual-ui-khmer--english-i18n) · [DESIGN §6.1](./DESIGN.md#61-route-map--role-layouts)
- **Work:**
  - Add 100%-matched English and Khmer keys under `shell.attendance`, `attendance` (statuses `PRESENT`/`LATE`/`ABSENT`/`EXCUSED`, holiday-pause alerts, Sunday/off-day messages, at-risk badges, roll-call actions, CSV export labels), `studentAttendance`, and `adminAttendance`.
  - Wire M7 navigation items in `web/src/components/AppShell.tsx`:
    - `ADMIN`: `Attendance` (`/[locale]/admin/attendance`)
    - `STUDENT`: `Attendance` (`/[locale]/student/attendance`)
- **Done when:** `npm --prefix web run check:i18n && npm --prefix web run typecheck && npm --prefix web run lint` exits `0` with `0` key or ICU placeholder mismatches.

---

### [ ] M7-T7: Mobile-First Instructor Roll-Call & Section Summary UI (`/[locale]/instructor/sections/[id]/attendance`)
- **Estimate:** 60 min
- **Files (4):** `web/src/components/attendance/SectionAttendanceClient.tsx`, `web/src/app/[locale]/instructor/sections/[id]/attendance/page.tsx`, `web/src/app/[locale]/instructor/sections/page.tsx`, `web/src/components/schedule/ScheduleGrid.tsx`
- **Links:** [PRD §7 Responsive UX](./PRD.md#7-non-functional-requirements-nfrs) · [PLAN M7](./PLAN.md#m7--class-attendance-tracking-v21--week-9)
- **Work:**
  - Build reusable `SectionAttendanceClient.tsx` using shadcn/ui `Card`, `Badge`, `Button`, `Separator` (usable by both Instructor and Admin routes):
    - **Take Roll Call tab:** Date picker (defaulting to `Asia/Phnom_Penh` today), clear **Paused — Holiday** or **Non-Teaching Day** warning banner disabling submission when date is ineligible, bilingual session topic & notes inputs (Zod-validated), one-tap **Mark All Present** action, mobile-friendly student cards (`360px+`) / desktop table (`1280px+`) with 4-state segmented status toggles (`Present` / `Late` / `Absent` / `Excused`) and per-student optional note.
    - **Summary & History tab:** Recorded session list (click any past date to inspect/edit), per-student attendance summary table with `at_risk` badges, and one-click **Export Attendance CSV** button.
  - Build `INSTRUCTOR`-guarded SSR page `/[locale]/instructor/sections/[id]/attendance` and add direct **Attendance** action buttons on `/[locale]/instructor/sections` and Instructor `ScheduleGrid.tsx` cards.
- **Done when:** `instructor@sbu.edu.kh` can open an assigned section's attendance screen on `/en` and `/km`, see holiday dates blocked with a bilingual Holiday Pause banner, record/update roll call on a valid Mon–Sat teaching day, and download the section attendance CSV cleanly, with `typecheck` & `lint` exiting `0`.

---

### [ ] M7-T8: Student Personal Attendance History & Rate UI (`/[locale]/student/attendance`)
- **Estimate:** 55 min
- **Files (2):** `web/src/app/[locale]/student/attendance/page.tsx`, `web/src/components/student/StudentAttendanceClient.tsx`
- **Links:** [PRD §2.1](./PRD.md#21-user-personas) · [PRD §7 Responsive UX](./PRD.md#7-non-functional-requirements-nfrs)
- **Work:**
  - Build `STUDENT`-guarded SSR page `/[locale]/student/attendance` preloading `/api/v1/student/me/attendance` for the active semester (with semester selector).
  - Build mobile-first `StudentAttendanceClient.tsx` using shadcn/ui `Card`, `Badge`, `Separator`:
    - Top KPI cards: Overall Attendance Rate (`%`), Present + Late, Excused, and Unexcused Absences (with clear warning callout if any course is flagged `at_risk`).
    - Per-section attendance breakdown cards (course code, bilingual title, Morning/Afternoon Mon–Sat schedule, percentage bar/badge, counts).
    - Chronological session-by-session attendance history list with localized status badges and instructor notes (e.g., monastic ceremony excuse).
- **Done when:** `student@sbu.edu.kh` can view live attendance percentages and session history in `/en/student/attendance` and `/km/student/attendance` cleanly on mobile (`360px`) and desktop, with `typecheck` & `lint` exiting `0`.

---

### [ ] M7-T9: Admin Absence Alerts Dashboard & Section Attendance Oversight UI (`/[locale]/admin/attendance*`)
- **Estimate:** 60 min
- **Files (4):** `web/src/app/[locale]/admin/attendance/page.tsx`, `web/src/components/admin/AdminAttendanceAlertsClient.tsx`, `web/src/app/[locale]/admin/sections/[id]/attendance/page.tsx`, `web/src/components/admin/SectionsClient.tsx`
- **Links:** [PRD §2.1](./PRD.md#21-user-personas) · [PLAN M7](./PLAN.md#m7--class-attendance-tracking-v21--week-9)
- **Work:**
  - Build `ADMIN`-guarded `/[locale]/admin/attendance` + `AdminAttendanceAlertsClient.tsx` using shadcn/ui primitives:
    - Top KPI cards: Total At-Risk Enrollments, Distinct At-Risk Students, Critical Absences (`≥ 3`), and Active Semester context.
    - Multi-facet filter bar (Semester, Faculty, Study Shift `MORNING`/`AFTERNOON`, Max Attendance Rate `%` threshold, Min Absences, Khmer/English search) + one-click **Export Alerts CSV** button (`/api/v1/exports/attendance/alerts.csv`).
    - Dense registrar desktop table linking directly to each Student profile and Section Attendance oversight sheet.
  - Build `ADMIN`-guarded `/[locale]/admin/sections/[id]/attendance` reusing `SectionAttendanceClient.tsx` (allowing audited Admin attendance entry/corrections including on closed semesters) and add an **Attendance** link in `SectionsClient.tsx`.
- **Done when:** `admin@sbu.edu.kh` can filter at-risk students on `/en/admin/attendance` and `/km/admin/attendance`, export the filtered alerts CSV, and drill into `/admin/sections/[id]/attendance` to record/correct attendance with an immutable audit entry, with `typecheck` & `lint` exiting `0`.

---

### [ ] M7-T10: Role Overview Attendance KPI Integration & Full M7 Exit Demo Verification
- **Estimate:** 55 min
- **Files (6):** `web/src/app/[locale]/admin/page.tsx`, `web/src/components/admin/AdminOverviewView.tsx`, `web/src/app/[locale]/instructor/page.tsx`, `web/src/components/instructor/InstructorOverviewView.tsx`, `web/src/app/[locale]/student/page.tsx`, `web/src/components/student/StudentOverviewView.tsx`
- **Links:** [PLAN M7 Demo](./PLAN.md#m7--class-attendance-tracking-v21--week-9) · [PLAN Definition of Done](./PLAN.md#definition-of-done-applied-to-every-milestone)
- **Work:**
  - Surface live M7 attendance widgets & quick links inside the M6 shadcn/ui Overview dashboards:
    - **Admin Overview:** At-Risk Attendance Alerts count KPI + Attendance quick-action launcher card.
    - **Instructor Overview:** Direct **Take Attendance** action on each assigned Mon–Sat section card.
    - **Student Overview:** Live Overall Attendance Rate (`%`) KPI badge + one-click **View Attendance** link.
  - Run full verification across the entire stack (`docker compose up -d --build`, `alembic upgrade head && alembic check`, `docker compose exec api pytest -v`, `npm --prefix web run check:i18n`, `npm --prefix web run gen:api-types` zero-diff, `npm --prefix web run typecheck`, `npm --prefix web run lint`, `npm --prefix web run build`) and execute the **M7 Milestone Exit Demo** end-to-end.
- **Done when:** All backend tests, OpenAPI parity, i18n parity, frontend checks, and Docker builds pass green, and the complete Instructor → Student → Admin bilingual attendance walkthrough succeeds on mobile and desktop.

---

### M7 Milestone Exit Demo
> **Demo:** Instructor opens a Morning Mon–Sat section on mobile, verifies roll call is automatically blocked on a Cambodian holiday date (e.g., Visak Bochea) with a bilingual Holiday Pause banner, records roll call on a valid teaching day (marking one student Absent), and exports the UTF-8 BOM section attendance matrix CSV; Student opens `/km/student/attendance` to view their live attendance percentage and session log; Admin opens `/en/admin/attendance`, filters at-risk students below 80%, drills into the section to correct an attendance entry with an audit log trail, and confirms all CI gates pass green.
