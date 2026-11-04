#!/usr/bin/env bash
# Общие функции для backup.sh и restore.sh (подключается через source).

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
TABLES="users clients trainers rooms workout_types memberships client_memberships workouts bookings visits payments freezes settings"

dc() {
  (cd "$ROOT_DIR" && docker compose "$@")
}

# Выполняет psql внутри контейнера postgres, параметры подключения берутся из его окружения.
# Первый аргумент: база данных, второй: SQL.
pg_sql() {
  local db="$1" sql="$2"
  dc exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$0" -v ON_ERROR_STOP=1 -At -c "$1"' "$db" "$sql"
}

# Печатает строки "таблица=число" для ключевых таблиц.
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
