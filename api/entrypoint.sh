#!/bin/sh
set -eu

echo "[entrypoint] Running Alembic migrations..."
alembic upgrade head

echo "[entrypoint] Running idempotent Phnom Penh campus seed..."
python -m app.seed

echo "[entrypoint] Starting Gunicorn on 0.0.0.0:${PORT:-5000}..."
exec gunicorn \
  --bind "0.0.0.0:${PORT:-5000}" \
  --workers "${GUNICORN_WORKERS:-2}" \
  --access-logfile - \
  wsgi:app
