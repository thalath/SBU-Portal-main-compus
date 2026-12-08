# Staging & Production Deployment Guide (Managed Docker PaaS)

This guide covers deploying the **SBU Academic Portal** (`db` + `api` + `web`) to a Managed Docker PaaS (**Render**, **Railway**, or **Fly.io**) over HTTPS.

> **Same-origin API routing on PaaS:** Unlike local Docker Compose (which uses `nginx/nginx.conf`), managed PaaS deployments expose `sbu-web` directly over HTTPS. `web/next.config.ts` rewrites `/api/v1/:path*` → `${INTERNAL_API_URL}/api/v1/:path*`, keeping browser requests and `HttpOnly` auth cookies strictly same-origin without needing a separate Nginx container.

---

## 1. Environment Variables

### `sbu-api` (Flask + Alembic + WeasyPrint)
| Variable | Required | Default | Notes |
| :--- | :---: | :--- | :--- |
| `DATABASE_URL` | Yes | — | PostgreSQL 18 connection string. Both `postgresql://` / `postgres://` (PaaS default) and `postgresql+psycopg://` are accepted and normalized automatically to `psycopg` v3 in `api/app/config.py`. |
| `FLASK_ENV` | No | `development` | Set to `production` on staging/production. |
| `PORT` | No | `5000` | Injected automatically by Render/Railway/Fly.io; `api/entrypoint.sh` binds Gunicorn to `0.0.0.0:${PORT:-5000}`. |
| `GUNICORN_WORKERS` | No | `2` | Adjust based on container RAM/CPU. |

On container startup, `api/entrypoint.sh` automatically runs:
1. `alembic upgrade head`
2. `python -m app.seed` (idempotent `PP-MAIN` upsert)
3. `exec gunicorn --bind 0.0.0.0:${PORT:-5000} ... wsgi:app`

### `sbu-web` (Next.js Standalone)
| Variable | Required | Default | Notes |
| :--- | :---: | :--- | :--- |
| `INTERNAL_API_URL` | Yes | `http://api:5000` | Internal or HTTPS base URL of `sbu-api` (e.g., `http://sbu-api:10000`, `http://sbu-api.railway.internal:5000`, or `https://sbu-api.onrender.com`). Schemeless `host:port` values automatically default to `http://`. **Provide at both build time and runtime** so Next.js `rewrites()` and SSR fetches both target `sbu-api`. |
| `PORT` | No | `3000` | Injected automatically by the PaaS; Next.js standalone `server.js` honors `PORT`. |

> **Region recommendation:** Choose **Singapore** (`singapore` on Render, `ap-southeast` on Railway, `sin` on Fly.io) for low latency from Phnom Penh.

---

## 2. Option A — Render (Recommended Blueprint)

The repository includes a ready-to-use [`render.yaml`](../render.yaml) Blueprint wiring `sbu-db` (PostgreSQL 18), `sbu-api`, and `sbu-web`.

1. Push the repository to GitHub (`main` branch).
2. In the Render Dashboard, click **New + → Blueprint** and connect your GitHub repository.
3. Render detects `render.yaml` and proposes:
   - `sbu-db` (PostgreSQL 18, `sbu_portal`, Singapore region)
   - `sbu-api` (`api/Dockerfile`, health check `/api/v1/health`)
   - `sbu-web` (`web/Dockerfile`, `INTERNAL_API_URL` wired to `sbu-api`, health check `/en`)
4. Click **Apply** and wait for `sbu-db` → `sbu-api` → `sbu-web` to finish building.
5. Open the public HTTPS URL assigned to `sbu-web` and run the verification steps in §5.

> **Note:** On Render, verify that `INTERNAL_API_URL` is available during `sbu-web`'s Docker build (Render passes `envVars` into Docker builds when declared as `ARG` in `web/Dockerfile`, which is already configured). If `sbu-api` runs on the free tier and sleeps between requests, use `https://<sbu-api-host>.onrender.com` for `INTERNAL_API_URL` if private `hostport` access is restricted on your plan.

---

## 3. Option B — Railway

1. Create a new Railway project from your GitHub repository.
2. Add a **PostgreSQL 18** database service (verify `SELECT version(), uuidv7();` in the Railway Data tab).
3. Add **`sbu-api`** service from the same repo:
   - **Root Directory:** `api`
   - **Builder:** Dockerfile (`api/Dockerfile`)
   - **Variables:**
     - `DATABASE_URL=${{Postgres.DATABASE_URL}}`
     - `FLASK_ENV=production`
   - **Healthcheck Path:** `/api/v1/health`
4. Add **`sbu-web`** service from the same repo:
   - **Root Directory:** `web`
   - **Builder:** Dockerfile (`web/Dockerfile`)
   - **Variables (shared at build & runtime):**
     - `INTERNAL_API_URL=http://${{sbu-api.RAILWAY_PRIVATE_DOMAIN}}:${{sbu-api.PORT}}`
   - **Networking:** Generate a public HTTPS domain on `sbu-web`.
5. Trigger deploy and run the verification steps in §5.

---

## 4. Option C — Fly.io

1. Install `flyctl` and sign in (`fly auth login`).
2. Provision PostgreSQL 18 in Singapore (`sin`):
   ```bash
   fly postgres create --name sbu-db --region sin --image-ref postgres:18-alpine
   ```
3. Deploy `sbu-api` (`api/Dockerfile`) in `sin` and attach `sbu-db`:
   ```bash
   fly launch --name sbu-api --region sin --dockerfile api/Dockerfile --no-deploy api/
   fly postgres attach sbu-db --app sbu-api
   fly secrets set FLASK_ENV=production --app sbu-api
   fly deploy --app sbu-api --dockerfile api/Dockerfile api/
   ```
4. Deploy `sbu-web` (`web/Dockerfile`) in `sin` pointing `INTERNAL_API_URL` at Fly private networking:
   ```bash
   fly launch --name sbu-web --region sin --dockerfile web/Dockerfile --no-deploy web/
   fly secrets set INTERNAL_API_URL=http://sbu-api.internal:5000 --app sbu-web
   fly deploy --app sbu-web --dockerfile web/Dockerfile \
     --build-arg INTERNAL_API_URL=http://sbu-api.internal:5000 web/
   ```
5. Run the verification steps in §5 against `https://sbu-web.fly.dev`.

---

## 5. Live Staging Verification Checklist

Replace `<staging-url>` with the public HTTPS domain of `sbu-web`:

```bash
# 1. Verify API + PostgreSQL 18 health through same-origin rewrite
curl -sf https://<staging-url>/api/v1/health
# Expected: HTTP 200 with "status":"ok", "db":"ok", "code":"PP-MAIN",
# and "ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ"

# 2. Verify root redirect to Khmer default locale
curl -sSI https://<staging-url>/ | grep -iE "^(HTTP/|location:)"
# Expected: HTTP 307 -> /km
```

3. Open `https://<staging-url>/km` and `https://<staging-url>/en` in a browser:
   - Confirm *Preah Sīhanouk Rāja Buddhist University* + `DB: ok` + `PP-MAIN` on `/en`.
   - Click `ខ្មែរ` in the top navigation bar and confirm `/km` renders *ពុទ្ធិកសាកលវិទ្យាល័យព្រះសីហនុរាជ* with unclipped Khmer subscripts (*ជើងអក្សរ*).
   - Confirm zero browser console or failed network requests in DevTools.

---

## 6. Production Docker Compose & Security Hardening Checklist

For self-hosted VPS or campus-server deployments, use [`docker-compose.prod.yml`](../docker-compose.prod.yml) paired with a production `.env` file (never committed to Git).

### Mandatory Production Environment Hardening
- **`POSTGRES_PASSWORD`**: Strong unique database password (required by `docker-compose.prod.yml`).
- **`JWT_SECRET_KEY`**: Cryptographically random string of **at least 32 characters** (`openssl rand -hex 32`). Flask refuses to start in `FLASK_ENV=production` if unset, shorter than 32 chars, or left at the dev default.
- **`COOKIE_SECURE=true`**: Enforces `Secure` cookies over HTTPS/TLS.
- **`FLASK_ENV=production`**: Enables production cookie defaults and strict secret validation.
- **Login rate limiting**: `LOGIN_RATE_LIMIT_ENABLED=true`, `LOGIN_RATE_LIMIT_MAX_ATTEMPTS=10`, `LOGIN_RATE_LIMIT_WINDOW_SECONDS=300`.
- **Gunicorn tuning**: `GUNICORN_WORKERS=2`, `GUNICORN_THREADS=4`, `GUNICORN_TIMEOUT=60`, `GUNICORN_GRACEFUL_TIMEOUT=30`.
- **Nginx security headers (`nginx/nginx.conf`)**: Strips `X-Powered-By`, hides `server_tokens`, and sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Content-Security-Policy` on every response (`always`).

```bash
# Validate production compose config before starting
docker compose -f docker-compose.prod.yml config --quiet

# Build and start all production services (db, api, web, proxy, db-backup)
docker compose -f docker-compose.prod.yml up -d --build

# Verify live Nginx security headers
curl -sSI http://localhost/api/v1/health
```

---

## 7. Automated Daily `pg_dump` Backups & Verified Restore Drill

`docker-compose.prod.yml` runs a dedicated `db-backup` (`postgres:18-alpine`) cron service storing compressed custom-format PostgreSQL 18 dumps **outside the database container** in `${BACKUP_HOST_DIR:-./backups}/sbu_YYYY-MM-DD.dump` with **30-day automatic retention** (`BACKUP_RETENTION_DAYS=30`, RPO ≤ 24h, RTO ≤ 4h).

### Manual On-Demand Backup
```bash
# Host shell (auto-detects Docker Compose or direct pg_dump)
./ops/backup.sh --output-dir ./backups

# Or inside the production stack directly
docker compose -f docker-compose.prod.yml exec db-backup sh /ops/backup.sh
```

### Safe Verification Restore Drill (Non-Destructive)
Test backup recoverability against a temporary clean database (`sbu_restore_verify`) without modifying the live `sbu_portal` database:

```bash
# 1. Create a fresh backup archive
./ops/backup.sh --output-dir ./backups

# 2. Restore into a clean verification database (--create-target-db + --yes)
./ops/restore.sh \
  --target-db sbu_restore_verify \
  --create-target-db \
  --yes \
  ./backups/sbu_$(date -u +%Y-%m-%d).dump

# 3. Drop the temporary verification database after confirming row counts
docker compose exec -T db psql -U sbu -d postgres -c "DROP DATABASE sbu_restore_verify;"
```

### Production Recovery (Destructive Overwrite)
When recovering `sbu_portal` during an incident, stop `api` first so active sessions disconnect cleanly, then run `ops/restore.sh` (confirming interactively or passing `--yes`):

```bash
docker compose -f docker-compose.prod.yml stop api
./ops/restore.sh --compose-file docker-compose.prod.yml --target-db sbu_portal ./backups/sbu_YYYY-MM-DD.dump
docker compose -f docker-compose.prod.yml start api
```

