#!/bin/sh
set -eu

echo "[entrypoint] Running Alembic migrations..."
alembic upgrade head

echo "[entrypoint] Running idempotent Phnom Penh campus seed..."
python -m app.seed

echo "[entrypoint] Starting Gunicorn on 0.0.0.0:${PORT:-5000}..."
exec gunicorn \
  --bind "0.0.0.0:${PORT:-5000}" \
  --worker-class "${GUNICORN_WORKER_CLASS:-gthread}" \
  --workers "${GUNICORN_WORKERS:-2}" \
  --threads "${GUNICORN_THREADS:-4}" \
  --timeout "${GUNICORN_TIMEOUT:-60}" \
  --graceful-timeout "${GUNICORN_GRACEFUL_TIMEOUT:-30}" \
  --keep-alive "${GUNICORN_KEEP_ALIVE:-5}" \
  --max-requests "${GUNICORN_MAX_REQUESTS:-1000}" \
  --max-requests-jitter "${GUNICORN_MAX_REQUESTS_JITTER:-100}" \
  --access-logfile - \
  --error-logfile - \
  --log-level "${GUNICORN_LOG_LEVEL:-info}" \
  wsgi:app
