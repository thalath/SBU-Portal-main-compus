#!/bin/sh
# Safe PostgreSQL 18 restore script for SBU Academic Portal custom-format (.dump) archives.
# Requires interactive confirmation or explicit --yes flag before restoring.
set -eu

DUMP_FILE=""
TARGET_DB="${PGDATABASE:-${POSTGRES_DB:-sbu_portal}}"
CREATE_TARGET_DB="false"
ASSUME_YES="false"
USE_DOCKER_COMPOSE="${USE_DOCKER_COMPOSE:-auto}"
COMPOSE_FILE="${COMPOSE_FILE:-}"
PGUSER="${PGUSER:-${POSTGRES_USER:-sbu}}"
PGHOST="${PGHOST:-}"
PGPORT="${PGPORT:-5432}"

usage() {
  cat <<'EOF'
Usage: ops/restore.sh [options] <backup-file.dump>

Options:
  -f, --file PATH         Path to PostgreSQL custom-format .dump archive
  --target-db NAME        Target database name (default: $POSTGRES_DB or sbu_portal)
  --create-target-db      Create target database if it does not exist (recommended for drills)
  --yes                   Skip interactive confirmation prompt (required in non-interactive shells)
  --docker-compose        Force restore via `docker compose exec -T db`
  --compose-file FILE     Compose file for docker compose mode (e.g. docker-compose.prod.yml)
  -h, --help              Show this help text
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    -f|--file)
      DUMP_FILE="$2"
      shift 2
      ;;
    --target-db)
      TARGET_DB="$2"
      shift 2
      ;;
    --create-target-db)
      CREATE_TARGET_DB="true"
      shift
      ;;
    --yes)
      ASSUME_YES="true"
      shift
      ;;
    --docker-compose)
      USE_DOCKER_COMPOSE="true"
      shift
      ;;
    --compose-file)
      COMPOSE_FILE="$2"
      USE_DOCKER_COMPOSE="true"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "[restore] Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
    *)
      if [ -z "$DUMP_FILE" ]; then
        DUMP_FILE="$1"
        shift
      else
        echo "[restore] Unexpected positional argument: $1" >&2
        usage >&2
        exit 2
      fi
      ;;
  esac
done

if [ -z "$DUMP_FILE" ]; then
  echo "[restore] ERROR: Backup archive path is required." >&2
  usage >&2
  exit 2
fi

if [ ! -f "$DUMP_FILE" ] || [ ! -s "$DUMP_FILE" ]; then
  echo "[restore] ERROR: Backup archive not found or empty: ${DUMP_FILE}" >&2
  exit 1
fi

MAGIC="$(dd if="$DUMP_FILE" bs=5 count=1 2>/dev/null || true)"
if [ "$MAGIC" != "PGDMP" ]; then
  echo "[restore] ERROR: File is not a PostgreSQL custom-format (.dump) archive: ${DUMP_FILE}" >&2
  exit 1
fi

# Validate SQL identifier strictly to prevent injection when creating a verification DB.
case "$TARGET_DB" in
  ''|[0-9]*|*[!A-Za-z0-9_]*)
    echo "[restore] ERROR: Invalid target database name '${TARGET_DB}' (must match [A-Za-z_][A-Za-z0-9_]*)." >&2
    exit 2
    ;;
esac

if [ "$ASSUME_YES" != "true" ]; then
  if [ ! -t 0 ]; then
    echo "[restore] ERROR: Refusing to restore into '${TARGET_DB}' non-interactively without --yes." >&2
    exit 1
  fi
  echo "WARNING: Restoring '${DUMP_FILE}' into database '${TARGET_DB}' will overwrite existing objects."
  printf "Type 'RESTORE %s' to confirm: " "$TARGET_DB"
  read -r CONFIRMATION
  if [ "$CONFIRMATION" != "RESTORE ${TARGET_DB}" ]; then
    echo "[restore] Aborted by operator." >&2
    exit 1
  fi
fi

if [ "$USE_DOCKER_COMPOSE" = "auto" ]; then
  if command -v pg_restore >/dev/null 2>&1 && { [ -n "$PGHOST" ] || [ -n "${DATABASE_URL:-}" ]; }; then
    USE_DOCKER_COMPOSE="false"
  elif command -v docker >/dev/null 2>&1; then
    USE_DOCKER_COMPOSE="true"
  elif command -v pg_restore >/dev/null 2>&1; then
    USE_DOCKER_COMPOSE="false"
  else
    echo "[restore] ERROR: Neither pg_restore nor docker is available on PATH." >&2
    exit 1
  fi
fi

run_psql() {
  DB_NAME="$1"
  SQL="$2"
  if [ "$USE_DOCKER_COMPOSE" = "true" ]; then
    if [ -n "$COMPOSE_FILE" ]; then
      docker compose -f "$COMPOSE_FILE" exec -T db psql -v ON_ERROR_STOP=1 -U "$PGUSER" -d "$DB_NAME" -tAc "$SQL"
    else
      docker compose exec -T db psql -v ON_ERROR_STOP=1 -U "$PGUSER" -d "$DB_NAME" -tAc "$SQL"
    fi
  else
    psql -v ON_ERROR_STOP=1 -U "$PGUSER" -d "$DB_NAME" -tAc "$SQL"
  fi
}

if [ "$USE_DOCKER_COMPOSE" = "false" ]; then
  export PGUSER PGPORT
  if [ -n "$PGHOST" ]; then
    export PGHOST
  fi
  if [ -n "${POSTGRES_PASSWORD:-}" ] && [ -z "${PGPASSWORD:-}" ]; then
    export PGPASSWORD="$POSTGRES_PASSWORD"
  fi
fi

if [ "$CREATE_TARGET_DB" = "true" ]; then
  DB_EXISTS="$(run_psql postgres "SELECT 1 FROM pg_database WHERE datname = '${TARGET_DB}';" | tr -d '[:space:]')"
  if [ "$DB_EXISTS" != "1" ]; then
    echo "[restore] Creating target database '${TARGET_DB}' (UTF8)..."
    run_psql postgres "CREATE DATABASE \"${TARGET_DB}\" ENCODING 'UTF8';" >/dev/null
  fi
fi

echo "[restore] Restoring ${DUMP_FILE} into '${TARGET_DB}'..."

if [ "$USE_DOCKER_COMPOSE" = "true" ]; then
  if [ -n "$COMPOSE_FILE" ]; then
    docker compose -f "$COMPOSE_FILE" exec -T db pg_restore \
      -U "$PGUSER" \
      -d "$TARGET_DB" \
      --clean \
      --if-exists \
      --no-owner \
      --no-privileges \
      --exit-on-error \
      < "$DUMP_FILE"
  else
    docker compose exec -T db pg_restore \
      -U "$PGUSER" \
      -d "$TARGET_DB" \
      --clean \
      --if-exists \
      --no-owner \
      --no-privileges \
      --exit-on-error \
      < "$DUMP_FILE"
  fi
else
  pg_restore \
    -U "$PGUSER" \
    -d "$TARGET_DB" \
    --clean \
    --if-exists \
    --no-owner \
    --no-privileges \
    --exit-on-error \
    "$DUMP_FILE"
fi

echo "[restore] Restore complete. Verifying restored tables and Phnom Penh campus records..."
TABLE_COUNT="$(run_psql "$TARGET_DB" "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';" | tr -d '[:space:]')"
CAMPUS_ROW="$(run_psql "$TARGET_DB" "SELECT code || ' | ' || name_kh FROM campuses WHERE code = 'PP-MAIN' LIMIT 1;")"
USER_COUNT="$(run_psql "$TARGET_DB" "SELECT count(*) FROM users;" | tr -d '[:space:]')"
FACULTY_COUNT="$(run_psql "$TARGET_DB" "SELECT count(*) FROM faculties;" | tr -d '[:space:]')"
STUDENT_COUNT="$(run_psql "$TARGET_DB" "SELECT count(*) FROM students;" | tr -d '[:space:]')"

echo "[restore] Verified '${TARGET_DB}': tables=${TABLE_COUNT}, campus='${CAMPUS_ROW}', faculties=${FACULTY_COUNT}, users=${USER_COUNT}, students=${STUDENT_COUNT}"
