# Bison Fitness

Веб-приложение для сети фитнес-клубов Bison Fitness. Курсовой проект по дисциплине «Системы управления базами данных».

Возможности:

- расписание групповых и персональных тренировок, запись клиентов (включая последнее свободное место, с защитой от гонки);
- абонементы: покупка, продление, отмена, заморозка;
- учёт посещаемости и платежей (с возвратом);
- справочники: услуги, залы, типы тренировок, тренеры, пользователи, настройки клуба;
- аналитика для руководителя: загрузка залов и тренеров, отток клиентов, продажи, посещаемость; каждый отчёт экспортируется в CSV;
- личные кабинеты клиента и тренера.

## Стек

- **Frontend** (`web/`): React 19, Vite, React Router, TanStack Query. В контейнере статику раздаёт Nginx, который проксирует `/api/` на backend.
- **Backend** (`api/`): Node.js 22, Express 5, TypeScript, zod (валидация), JWT (access и refresh-токены в cookie), bcrypt, node-cron (фоновые задачи), Swagger UI, helmet, express-rate-limit.
- **БД**: PostgreSQL 16. Схема описана в Prisma (`api/prisma/schema.prisma`), но бизнес-ограничения, индексы, представления, триггеры и функции задаются SQL-миграциями в `api/prisma/migrations/`. Аналитика выполняется через `$queryRaw`.
- **Кэш**: Redis 7 (расписание и дашборды). Если Redis недоступен, API продолжает работать, читая данные из БД.
- **Инфраструктура**: Docker Compose (`postgres`, `redis`, `api`, `web`), тесты Vitest и Supertest.

## Требования

- Docker с Compose v2 (Docker Desktop 4.x или Docker Engine 24+).
- Свободный порт 80 или другой, заданный через `WEB_PORT`.
- Для запуска без Docker: Node.js 22 и npm.

## Быстрый старт

```bash
cp .env.example .env        # необязательно: без .env используются демо-значения
docker compose up --build
```

При первом запуске:

1. собираются образы `api` и `web`;
2. контейнер `api` применяет миграции (`prisma migrate deploy`);
3. при `SEED=true` (по умолчанию) загружаются демо-данные. Повторный запуск ничего не дублирует.

После запуска:

- приложение: http://localhost (или http://localhost:`WEB_PORT`);
- Swagger UI: http://localhost/api/docs, спецификация OpenAPI: http://localhost/api/openapi.json;
- проверка состояния: http://localhost/api/health (возвращает статус БД и Redis).

## Демо-аккаунты

Пароль у всех: `Demo123!`

| Роль | Логин |
|---|---|
| Администратор | `admin@bison.fit` |
| Руководитель | `manager@bison.fit` |
| Тренер | `trainer1@bison.fit` … `trainer7@bison.fit` |
| Клиент | `client01@bison.fit` … `client40@bison.fit` |

В демо-данных часть клиентов намеренно «в оттоке» (нет посещений 30+ дней при действующем абонементе), а у некоторых занятий остаётся одно свободное место.

## Порты

| Сервис | Контейнер | Порт на хосте |
|---|---|---|
| web (Nginx) | `bison-fitness-web` | 80 (`WEB_PORT`) |
| api | `bison-fitness-api` | не публикуется, доступен через Nginx по `/api/` |
| postgres | `bison-fitness-postgres` | не публикуется |
| redis | `bison-fitness-redis` | не публикуется |

## Управление стеком

```bash
docker compose up --build -d     # запуск в фоне
docker compose ps                # состояние и healthcheck
docker compose logs -f api       # журнал backend
docker compose stop              # остановка, данные сохраняются в томах
docker compose down              # удалить контейнеры, данные сохраняются
docker compose down -v           # полный сброс: удалить контейнеры и тома (БД и Redis)
```

После `docker compose down -v` следующий `up --build` создаёт БД заново и снова загружает демо-данные.

## Переменные окружения

Переменные задаются в `.env` в корне (образец: `.env.example`). Значения по умолчанию в `docker-compose.yml` пригодны только для демо. Для реального развёртывания замените пароль БД и JWT-секреты (`openssl rand -hex 32`).

| Переменная | По умолчанию | Назначение |
|---|---|---|
| `WEB_PORT` | `80` | порт web на хосте |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | `bison`, `bison_demo_password`, `bison_fitness` | доступ к БД |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | демо-значения | секреты JWT, не короче 32 символов |
| `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL` | `15m`, `7d` | время жизни токенов |
| `CORS_ORIGIN` | `http://localhost` | адрес сайта для CORS |
| `BCRYPT_ROUNDS` | `10` | стоимость хеширования паролей |
| `RATE_LIMIT_LOGIN_MAX`, `RATE_LIMIT_LOGIN_WINDOW_MIN` | `10`, `15` | ограничение попыток входа |
| `CRON_ENABLED` | `true` | фоновые задачи (истечение абонементов, завершение заморозок) |
| `LOG_LEVEL` | `info` | уровень логов |
| `SEED` | `true` | загружать демо-данные при старте |

Дополнительно, которых нет в `docker-compose.yml` и `.env.example`:

- `COOKIE_SECURE` (читается в `api/src/config/env.ts`, по умолчанию выключен). Cookie refresh-токена без флага Secure передаётся по HTTP, поэтому для боевого развёртывания нужен HTTPS и включение этого флага. Чтобы задать его в контейнере, добавьте переменную в секцию `api.environment` в `docker-compose.yml`.

## Тесты

Интеграционные тесты работают на реальных PostgreSQL и Redis. По умолчанию они ожидают PostgreSQL на порту 5433 и Redis на порту 6380 (см. `api/.env.example`).

```bash
docker run -d --name bison-test-pg -e POSTGRES_USER=bison -e POSTGRES_PASSWORD=bison -e POSTGRES_DB=bison_fitness -p 5433:5432 postgres:16-alpine
docker run -d --name bison-test-redis -p 6380:6379 redis:7-alpine

cd api
cp .env.example .env
npm ci
npm test       # Vitest: 96 тестов (бизнес-правила, API по ролям, гонки, БД, кэш, безопасность)
npm run lint   # проверка типов (tsc по tsconfig.check.json)
```

Сквозные UI-сценарии (Playwright) запускаются против работающего стека:

```bash
docker compose up -d
cd web
npm run e2e    # node e2e/run.mjs; зависимости e2e ставятся отдельно: cd e2e && npm ci
```

Переменные для e2e: `BASE_URL` (по умолчанию `http://localhost:5173`), `API_URL` (`http://localhost:3000/api`), `DOCS_DIR` (куда сохранять скриншоты, по умолчанию `../../../bison-fitness-aux/docs`). Для работы с контейнерами по умолчанию укажите `BASE_URL=http://localhost` и `API_URL=http://localhost/api`, а `DOCS_DIR` задайте явно.

## Резервное копирование и восстановление

```bash
scripts/backup.sh                          # pg_dump -Fc в backups/bison_fitness_<дата>.dump и файл .counts (число записей по таблицам)
scripts/restore.sh backups/<файл>.dump     # пересоздаёт БД, выполняет pg_restore и сверяет число записей
```

Скрипты работают через `docker compose exec`, поэтому стек должен быть запущен. `restore.sh` на время восстановления останавливает `api`, после сверки запускает его снова. Код возврата: 0 при совпадении чисел записей, 1 при расхождении.

Перезаполнить демо-данные без пересоздания БД: `docker compose exec api node_modules/.bin/tsx prisma/seed.ts --reset` (или `SEED_RESET=1`).

## Демо-режим

- Оплата демонстрационная: данные карт не запрашиваются и не хранятся. Результат (успех или отказ) задаётся в запросе, платёж сохраняется со статусом `PAID` или `FAILED`.
- Уведомления (e-mail, SMS, push) не отправляются.
- Часовой пояс клуба: `Europe/Minsk`. Даты демо-данных считаются от дня запуска seed.

## Структура репозитория

```
docker-compose.yml   сервисы postgres, redis, api, web
.env.example         переменные для docker compose
api/                 backend
  src/               app, server; controllers, services, repositories, routes, middleware, cache, jobs, config, docs (OpenAPI), utils
  prisma/            schema.prisma, SQL-миграции (migrations/), seed.ts
  tests/             Vitest: api, rules, security, race, db, cache, unit
  scripts/           bench-cache.ts (замер кэша), explain.ts (EXPLAIN для аналитических запросов)
  docker-entrypoint.sh  миграции, seed (при SEED=true), запуск сервера
  Dockerfile
web/                 frontend
  src/               pages, components, api (клиент и типы), auth, styles
  e2e/               Playwright-сценарии
  public/            favicon
  nginx.conf         раздача статики и прокси /api/
  Dockerfile
scripts/             backup.sh, restore.sh, lib.sh (общие функции)
```
