# AGENTS.md — SBU Academic Portal

**Project:** SBU Academic Portal — Preah Sīhanouk Rāja Buddhist University (*ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ*, Phnom Penh Main Campus)  
**Source of Truth:** [docs/PRD.md](./docs/PRD.md) · [docs/DESIGN.md](./docs/DESIGN.md) · [docs/PLAN.md](./docs/PLAN.md) · [docs/TASKS.md](./docs/TASKS.md)

## Commands
- **Run stack:** `docker compose up -d`
- **Migrate & seed:** `docker compose exec api alembic upgrade head` · `docker compose exec api python -m app.seed`
- **Backend test:** `docker compose exec api pytest`
- **Frontend check:** `npm --prefix web run gen:api-types && npm --prefix web run lint && npm --prefix web run typecheck`

## Stack (don't change without asking)
- **Frontend:** Next.js (App Router) · TypeScript · Tailwind CSS · `next-intl` (`en`/`km`) · Zod
- **Backend:** Plain Python Flask · `pip` + `requirements.txt` · SQLAlchemy 2.x · Alembic · WeasyPrint · manual `api/openapi.yaml`
- **Database & Infra:** PostgreSQL 18 (`UTF8`, `uuidv7()`, `pg_trgm`) · Nginx (local) · Docker Compose · GitHub Actions CI · Managed Docker PaaS

## Conventions
- **GPA & credits use `Decimal` / `NUMERIC`** (never binary floats; `0.1 + 0.2 != 0.3`), half-up rounded to 2 decimals. Follow the 4.0 scale (`A`–`F` with `+/-`), exclude `W`/`I` from GPA, and count only the chronologically latest GPA-bearing attempt on retakes.
- **Validate every input:** Validate all Flask request payloads and Next.js forms (Zod); keep `api/openapi.yaml` synced with `web/src/lib/api-types.d.ts`.
- **Enforce `campus_id` & RBAC in Flask:** Scope all institutional tables/queries by `campus_id`; enforce `ADMIN`/`INSTRUCTOR`/`STUDENT` ownership checks server-side (never rely on UI hiding).
- **SBU academic rules:** Shifts are strictly `MORNING` or `AFTERNOON`; teaching days are `MON`–`SAT` (never Sunday); pause classes on `holidays`; support both `MONK_NOVICE` (monastic title + pagoda) and `LAY` student profiles.
- **Bilingual Khmer & English:** Store paired `*_kh` / `*_en` fields; keep `web/messages/en.json` and `web/messages/km.json` in parity; decode CSV imports as `utf-8-sig` + Unicode `NFC`; export CSVs with UTF-8 BOM (`\xef\xbb\xbf`) and escape formula prefixes (`=`, `+`, `-`, `@`); render PDF transcripts with WeasyPrint + bundled Khmer fonts.
- **Audit everything sensitive:** Record all student, enrollment, import, and grade/override mutations in append-only `audit_logs` (post-lock grade overrides require a non-empty `reason`).

## Workflow
- Work **one task from `docs/TASKS.md` at a time** and verify its **"Done when"** check before moving on.
- Unclear? Ask me with options (recommended first). Don't guess.

## Never
- Add a dependency (`api/requirements.txt` or `web/package.json`) without asking.
- Modify or weaken tests to make them pass.
- Commit secrets, `.env` files, or real student PII/spreadsheets.
- Update/delete `audit_logs`, expose unpublished grades to students, or bypass `DRAFT` → `SUBMITTED` → `PUBLISHED_LOCKED`.
