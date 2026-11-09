#!/usr/bin/env bash
# Restores the Bison Fitness DB from a dump created by backup.sh.
# Usage: scripts/restore.sh path/to/file.dump
# The current DB is dropped and recreated (api is stopped during the restore),
# then pg_restore loads the dump, and the record counts for key tables are compared
# with the values from the .counts file saved at copy time.
set -euo pipefail
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

if [ $# -ne 1 ] || [ ! -s "$1" ]; then
  echo "Использование: scripts/restore.sh путь/к/файлу.dump" >&2
  exit 2
fi
FILE="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
COUNTS="$FILE.counts"
if [ ! -f "$COUNTS" ]; then
  echo "Ошибка: не найден файл с числом записей $COUNTS (создаётся backup.sh)" >&2
  exit 2
fi

require_postgres
DB="$(db_name)"

echo "Остановка api"
dc stop api >/dev/null
# Bring api back up on any exit, including a failed pg_restore.
trap 'dc start api >/dev/null 2>&1 || true' EXIT

echo "Пересоздание базы $DB"
pg_sql postgres "DROP DATABASE IF EXISTS \"$DB\" WITH (FORCE)" >/dev/null
pg_sql postgres "CREATE DATABASE \"$DB\"" >/dev/null

echo "Восстановление из $FILE"
dc exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' < "$FILE"

table_counts "$DB" > "$COUNTS.after"

echo "Запуск api"
dc start api >/dev/null
trap - EXIT

echo "Сравнение числа записей (до копирования / после восстановления):"
status=0
while IFS='=' read -r table before; do
  after="$(grep "^$table=" "$COUNTS.after" | cut -d= -f2)"
  if [ "$before" = "$after" ]; then
    printf '  %-20s %8s %8s  OK\n' "$table" "$before" "$after"
  else
    printf '  %-20s %8s %8s  ОШИБКА\n' "$table" "$before" "${after:-нет}"
    status=1
  fi
done < "$COUNTS"
rm -f "$COUNTS.after"

if [ "$status" -eq 0 ]; then
  echo "Результат: OK, данные восстановлены полностью"
else
  echo "Результат: ОШИБКА, число записей не совпадает" >&2
fi
exit "$status"
