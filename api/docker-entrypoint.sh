#!/bin/sh
set -eu

echo "[entrypoint] Применение миграций Prisma"
./node_modules/.bin/prisma migrate deploy

if [ "${SEED:-false}" = "true" ]; then
  echo "[entrypoint] SEED=true: загрузка демонстрационных данных (идемпотентно)"
  ./node_modules/.bin/tsx prisma/seed.ts
fi

echo "[entrypoint] Запуск сервера"
exec node dist/server.js
