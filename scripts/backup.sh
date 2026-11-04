#!/usr/bin/env bash
# Резервная копия БД Bison Fitness: pg_dump -Fc (custom-формат) через docker compose exec.
# Использование: scripts/backup.sh [путь/к/файлу.dump]
# Рядом с дампом сохраняется файл .counts с числом записей по ключевым таблицам (для проверки при восстановлении).
set -euo pipefail
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

require_postgres
DB="$(db_name)"
mkdir -p "$BACKUP_DIR"
FILE="${1:-$BACKUP_DIR/bison_fitness_$(date +%Y%m%d_%H%M%S).dump}"

table_counts "$DB" > "$FILE.counts"
dc exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$FILE"

if [ ! -s "$FILE" ]; then
  echo "Ошибка: файл резервной копии пуст" >&2
  exit 1
fi

echo "Резервная копия создана: $FILE ($(wc -c < "$FILE" | tr -d ' ') байт)"
echo "Число записей на момент копирования:"
sed 's/^/  /' "$FILE.counts"
