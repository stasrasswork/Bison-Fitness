#!/usr/bin/env bash
# Common functions for backup.sh and restore.sh (included via source).

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
TABLES="users clients trainers rooms services workout_types memberships membership_services client_memberships workouts bookings visits payments freezes settings"

dc() {
  (cd "$ROOT_DIR" && docker compose "$@")
}

# Runs psql inside the postgres container; connection parameters are taken from its environment.
# First argument: database, second: SQL.
pg_sql() {
  local db="$1" sql="$2"
  dc exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$0" -v ON_ERROR_STOP=1 -At -c "$1"' "$db" "$sql"
}

# Prints "table=count" lines for the key tables.
table_counts() {
  local db="$1" t
  for t in $TABLES; do
    printf '%s=%s\n' "$t" "$(pg_sql "$db" "SELECT count(*) FROM $t")"
  done
}

require_postgres() {
  if ! dc exec -T postgres pg_isready -q >/dev/null 2>&1; then
    echo "Ошибка: контейнер bison-fitness-postgres не запущен или не готов (docker compose up -d postgres)" >&2
    exit 1
  fi
}

db_name() {
  dc exec -T postgres sh -c 'printf %s "$POSTGRES_DB"'
}
