#!/bin/sh
# Automated PostgreSQL 18 custom-format backup script for SBU Academic Portal.
# Produces /backups/sbu_YYYY-MM-DD.dump (or --output-dir) and prunes archives
# older than BACKUP_RETENTION_DAYS (default: 30).
set -eu

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
BACKUP_DATE="${BACKUP_DATE:-$(date -u +%Y-%m-%d)}"
USE_DOCKER_COMPOSE="${USE_DOCKER_COMPOSE:-auto}"
COMPOSE_FILE="${COMPOSE_FILE:-}"
PGUSER="${PGUSER:-${POSTGRES_USER:-sbu}}"
PGDATABASE="${PGDATABASE:-${POSTGRES_DB:-sbu_portal}}"
PGHOST="${PGHOST:-}"
PGPORT="${PGPORT:-5432}"

usage() {
  cat <<'EOF'
Usage: ops/backup.sh [options]

Options:
  --output-dir DIR        Directory to store backup archives (default: $BACKUP_DIR or ./backups)
  --retention-days N      Delete sbu_*.dump files older than N days (default: 30)
  --date YYYY-MM-DD       Override archive date suffix (default: current UTC date)
  --docker-compose        Force backup via `docker compose exec -T db pg_dump`
  --compose-file FILE     Compose file for docker compose mode (e.g. docker-compose.prod.yml)
  -h, --help              Show this help text
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --output-dir)
      BACKUP_DIR="$2"
      shift 2
      ;;
    --retention-days)
      RETENTION_DAYS="$2"
      shift 2
      ;;
    --date)
      BACKUP_DATE="$2"
      shift 2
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
    *)
      echo "[backup] Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

case "$RETENTION_DAYS" in
  ''|*[!0-9]*)
    echo "[backup] ERROR: --retention-days must be a non-negative integer (got '$RETENTION_DAYS')." >&2
    exit 2
    ;;
esac

mkdir -p "$BACKUP_DIR"

ARCHIVE_PATH="${BACKUP_DIR%/}/sbu_${BACKUP_DATE}.dump"
TMP_PATH="${ARCHIVE_PATH}.tmp"
rm -f "$TMP_PATH"

cleanup_tmp() {
  rm -f "$TMP_PATH"
}
trap cleanup_tmp EXIT

if [ "$USE_DOCKER_COMPOSE" = "auto" ]; then
  if command -v pg_dump >/dev/null 2>&1 && { [ -n "$PGHOST" ] || [ -n "${DATABASE_URL:-}" ]; }; then
    USE_DOCKER_COMPOSE="false"
  elif command -v docker >/dev/null 2>&1; then
    USE_DOCKER_COMPOSE="true"
  elif command -v pg_dump >/dev/null 2>&1; then
    USE_DOCKER_COMPOSE="false"
  else
    echo "[backup] ERROR: Neither pg_dump nor docker is available on PATH." >&2
    exit 1
  fi
fi

echo "[backup] Starting PostgreSQL 18 custom-format backup -> ${ARCHIVE_PATH}"

if [ "$USE_DOCKER_COMPOSE" = "true" ]; then
  if [ -n "$COMPOSE_FILE" ]; then
    docker compose -f "$COMPOSE_FILE" exec -T db pg_dump \
      -U "$PGUSER" \
      -d "$PGDATABASE" \
      -Fc \
      --no-owner \
      --no-privileges \
      > "$TMP_PATH"
  else
    docker compose exec -T db pg_dump \
      -U "$PGUSER" \
      -d "$PGDATABASE" \
      -Fc \
      --no-owner \
      --no-privileges \
      > "$TMP_PATH"
  fi
else
  export PGUSER PGDATABASE PGPORT
  if [ -n "$PGHOST" ]; then
    export PGHOST
  fi
  if [ -n "${POSTGRES_PASSWORD:-}" ] && [ -z "${PGPASSWORD:-}" ]; then
    export PGPASSWORD="$POSTGRES_PASSWORD"
  fi
  pg_dump -Fc --no-owner --no-privileges --file="$TMP_PATH"
fi

if [ ! -s "$TMP_PATH" ]; then
  echo "[backup] ERROR: Backup archive is empty." >&2
  exit 1
fi

MAGIC="$(dd if="$TMP_PATH" bs=5 count=1 2>/dev/null || true)"
if [ "$MAGIC" != "PGDMP" ]; then
  echo "[backup] ERROR: Backup archive does not start with PostgreSQL custom-format header (PGDMP)." >&2
  exit 1
fi

if command -v pg_restore >/dev/null 2>&1; then
  pg_restore --list "$TMP_PATH" >/dev/null
fi

mv "$TMP_PATH" "$ARCHIVE_PATH"
trap - EXIT

SIZE_BYTES="$(wc -c < "$ARCHIVE_PATH" | tr -d ' ')"
echo "[backup] Verified archive: ${ARCHIVE_PATH} (${SIZE_BYTES} bytes)"

if [ "$RETENTION_DAYS" -gt 0 ]; then
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'sbu_*.dump' -mtime "+${RETENTION_DAYS}" -delete
  echo "[backup] Retention check complete (kept archives from the last ${RETENTION_DAYS} days)."
fi
