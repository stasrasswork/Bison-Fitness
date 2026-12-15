# Bison Fitness

Web application for the Bison Fitness chain of fitness clubs. Course project for the discipline «Database Management Systems».

Features:

- class and personal training schedule, client bookings (including the last free spot, with protection against race conditions);
- memberships: purchase, renewal, cancellation, freezing;
- attendance and payment tracking (with refunds);
- reference data: services, rooms, workout types, trainers, users, club settings;
- analytics for the manager: room and trainer load, client churn, sales, attendance, orders and discounts; each report can be exported to CSV and to a designed PDF (KPI tiles, bar/line/donut charts, heat map, tables, conclusions);
- personal cabinets for clients and trainers;
- shopping cart: several memberships per order, quantity, promo codes, loyalty discount, payment in BYN/USD/EUR/RUB at NBRB rates (fixed in the order), order history with PDF receipts, refunds by the administrator;
- promo code management (percent or fixed amount, validity period, minimum amount, usage limit) with search, sorting and pagination like every other list;
- real e-mail over SMTP: registration, password change (by the user or an administrator), password reset link, order receipt (PDF attached), refund notice; every letter is recorded in the e-mail log;
- separate sign-in pages for clients/trainers (`/login`) and staff (`/admin/login`);
- data protection: bcrypt, sign-in lockout after N failed attempts, single-use hashed reset tokens, all sessions revoked on password change, audit log, `Cache-Control: no-store` for personal data, DB CHECK constraints;
- multilingual interface (Russian/English); the language is stored in the account and also used for e-mails and PDF documents.

## Stack

- **Frontend** (`web/`): React 19, Vite, React Router, TanStack Query. In the container, static files are served by Nginx, which proxies `/api/` to the backend.
- **Backend** (`api/`): Node.js 22, Express 5, TypeScript, zod (validation), JWT (access and refresh tokens in cookies), bcrypt, node-cron (background jobs), Swagger UI, helmet, express-rate-limit.
- **DB**: PostgreSQL 16. The schema is described in Prisma (`api/prisma/schema.prisma`), but business constraints, indexes, views, triggers and functions are defined by SQL migrations in `api/prisma/migrations/`. Analytics runs via `$queryRaw`.
- **Cache**: Redis 7 (schedule and dashboards). If Redis is unavailable, the API keeps working by reading data from the DB.
- **Infrastructure**: Docker Compose (`postgres`, `redis`, `api`, `web`), Vitest and Supertest tests.

## Requirements

- Docker with Compose v2 (Docker Desktop 4.x or Docker Engine 24+).
- A free port 80, or another port set via `WEB_PORT`.
- To run without Docker: Node.js 22 and npm.

## Quick start

```bash
cp .env.example .env        # optional: without .env, demo values are used
docker compose up --build
```

On first start:

1. the `api` and `web` images are built;
2. the `api` container applies migrations (`prisma migrate deploy`);
3. with `SEED=true` (default), demo data is loaded. Repeated runs do not duplicate anything.

After startup:

- application: http://localhost (or http://localhost:`WEB_PORT`);
- Swagger UI: http://localhost/api/docs, OpenAPI spec: http://localhost/api/openapi.json;
- health check: http://localhost/api/health (returns the DB and Redis status).

## Demo accounts

Password for all: `Demo123!`

| Role          | Login                                       |
| ------------- | ------------------------------------------- |
| Administrator | `admin@bison.fit`                           |
| Manager       | `manager@bison.fit`                         |
| Trainer       | `trainer1@bison.fit` … `trainer7@bison.fit` |
| Client        | `client01@bison.fit` … `client40@bison.fit` |

In the demo data, some clients are intentionally "churning" (no visits for 30+ days while having an active membership), and some classes have one free spot left.

## Ports

| Service     | Container                | Host port                                         |
| ----------- | ------------------------ | ------------------------------------------------- |
| web (Nginx) | `bison-fitness-web`      | 80 (`WEB_PORT`)                                   |
| api         | `bison-fitness-api`      | not published, available through Nginx at `/api/` |
| postgres    | `bison-fitness-postgres` | not published                                     |
| redis       | `bison-fitness-redis`    | not published                                     |

## Managing the stack

```bash
docker compose up --build -d     # start in the background
docker compose ps                # state and healthcheck
docker compose logs -f api       # backend log
docker compose stop              # stop; data is kept in volumes
docker compose down              # remove containers; data is kept
docker compose down -v           # full reset: remove containers and volumes (DB and Redis)
```

After `docker compose down -v`, the next `up --build` creates the DB again and loads the demo data again.

## Environment variables

Variables are set in `.env` in the root (sample: `.env.example`). Default values in `docker-compose.yml` are suitable for demo use only. For a real deployment, replace the DB password and the JWT secrets (`openssl rand -hex 32`).

| Variable                                              | Default                                         | Purpose                                                      |
| ----------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| `WEB_PORT`                                            | `80`                                            | web port on the host                                         |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`   | `bison`, `bison_demo_password`, `bison_fitness` | DB access                                                    |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`             | demo values                                     | JWT secrets, at least 32 characters                          |
| `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`                   | `15m`, `7d`                                     | token lifetime                                               |
| `CORS_ORIGIN`                                         | `http://localhost`                              | site address for CORS                                        |
| `BCRYPT_ROUNDS`                                       | `10`                                            | password hashing cost                                        |
| `RATE_LIMIT_LOGIN_MAX`, `RATE_LIMIT_LOGIN_WINDOW_MIN` | `10`, `15`                                      | login attempt limit                                          |
| `CRON_ENABLED`                                        | `true`                                          | background jobs (subscription expiry, completion of freezes) |
| `LOG_LEVEL`                                           | `info`                                          | log level                                                    |
| `SEED`                                                | `true`                                          | load demo data on startup                                    |
| `APP_URL`                                             | `http://localhost`                              | site address used in e-mail links                            |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`               | `mailpit`, `1025`, `false`                      | SMTP server; in compose the local Mailpit catches all letters |
| `SMTP_REQUIRE_TLS`                                    | `false`                                         | require STARTTLS (empty: required unless `SMTP_SECURE=true`) |
| `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`                 | empty, empty, `Bison Fitness <no-reply@…>`      | SMTP credentials and sender                                  |
| `MAIL_REPLY_TO`                                       | empty                                           | optional Reply-To address                                    |
| `MAILPIT_SMTP_PORT`, `MAILPIT_UI_PORT`                | `1025`, `8025`                                  | host ports of the local mail catcher                         |
| `CURRENCY_SYNC`                                       | `true`                                          | load NBRB exchange rates at start and daily                  |

Additionally, variables that are not in `docker-compose.yml` and `.env.example`:

- `COOKIE_SECURE` (read in `api/src/config/env.ts`, disabled by default). A refresh-token cookie without the Secure flag is sent over HTTP, so a production deployment needs HTTPS and this flag enabled. To set it in the container, add the variable to the `api.environment` section of `docker-compose.yml`.

## Почта (SMTP): отправка на любой адрес

По умолчанию `docker compose up` поднимает **Mailpit** — локальный перехватчик писем: все письма попадают в него и видны на http://localhost:8025, наружу ничего не уходит.

Чтобы письма уходили на реальные адреса, укажите SMTP-сервер в корневом `.env` (образец — `.env.example`):

```
SMTP_HOST=smtp.gmail.com        # SMTP-сервер провайдера
SMTP_PORT=465                   # 465 — SSL; 587 — STARTTLS
SMTP_SECURE=true                # true для порта 465; false для 587
SMTP_REQUIRE_TLS=               # пусто: для 587 STARTTLS обязателен
SMTP_USER=you@gmail.com         # полный адрес ящика
SMTP_PASS=xxxxxxxxxxxxxxxx      # пароль приложения, не пароль от ящика
MAIL_FROM=Bison Fitness <you@gmail.com>
MAIL_REPLY_TO=                  # необязательно: куда направлять ответы
APP_URL=http://localhost        # адрес сайта, он попадает в ссылки из писем
```

Затем примените настройки: `docker compose up -d api` (пересоздаётся только контейнер API, пересборка не нужна).

- **Gmail:** включите двухэтапную аутентификацию и создайте пароль приложения (Аккаунт Google → Безопасность → Пароли приложений). Яндекс и Mail.ru: `smtp.yandex.ru` / `smtp.mail.ru`, порт 465, `SMTP_SECURE=true`, тоже пароль приложения.
- **Порт 587 (STARTTLS):** `SMTP_SECURE=false`, `SMTP_REQUIRE_TLS=true` (или оставьте поле пустым).
- **Получатели:** ограничений в коде нет, письма уходят на любой корректный адрес, в том числе с кириллическим доменом (он кодируется в punycode). Адрес приводится к нижнему регистру и проверяется, символы перевода строки и пробелы отклоняются.
- **Отправитель:** `MAIL_FROM` должен быть адресом, который провайдер разрешает отправлять (обычно тот же, что `SMTP_USER`).
- **Значения с пробелами или `#`** заключайте в кавычки. Пароль Gmail можно вводить без пробелов.
- Временные сбои (ответы 4xx, обрыв связи) повторяются дважды. Каждая попытка записывается в журнал писем со статусом `SENT`, `FAILED` или `SKIPPED`.

Проверка: в разделе **Безопасность → Письма** нажмите «Отправить тестовое письмо себе» (адрес администратора должен быть настоящим; его меняют на странице пользователей). Или зарегистрируйте клиента на свой адрес: придёт письмо «Добро пожаловать в Bison Fitness».

Без `SMTP_HOST` (запуск API вне docker compose) письма не отправляются, а только записываются в журнал со статусом `SKIPPED`. Демо-учётки используют адреса `@bison.fit`, письма на них доставить нельзя.

## Tests

Integration tests run against real PostgreSQL and Redis. By default they expect PostgreSQL on port 5433 and Redis on port 6380 (see `api/.env.example`).

```bash
docker run -d --name bison-test-pg -e POSTGRES_USER=bison -e POSTGRES_PASSWORD=bison -e POSTGRES_DB=bison_fitness -p 5433:5432 postgres:16-alpine
docker run -d --name bison-test-redis -p 6380:6379 redis:7-alpine

cd api
cp .env.example .env
npm ci
npm test       # Vitest: 125 tests (business rules, API by role, races, DB, cache, security, cart/orders/e-mail/PDF)
npm run lint   # type check (tsc with tsconfig.check.json)
```

End-to-end UI scenarios (Playwright) run against a running stack:

```bash
docker compose up -d
cd web
npm run e2e    # node e2e/run.mjs; e2e dependencies are installed separately: cd e2e && npm ci
```

Variables for e2e: `BASE_URL` (default `http://localhost:5173`), `API_URL` (`http://localhost:3000/api`), `DOCS_DIR` (where to save screenshots, default `../../../bison-fitness-aux/docs`). To work with the containers, set `BASE_URL=http://localhost` and `API_URL=http://localhost/api`, and set `DOCS_DIR` explicitly.

## Backup and restore

```bash
scripts/backup.sh                          # pg_dump -Fc into backups/bison_fitness_<date>.dump and a .counts file (record count per table)
scripts/restore.sh backups/<file>.dump     # recreates the DB, runs pg_restore and checks the record counts
```

The scripts work via `docker compose exec`, so the stack must be running. `restore.sh` stops `api` for the duration of the restore and starts it again after the check. Exit code: 0 if the record counts match, 1 if they differ.

To refill the demo data without recreating the DB: `docker compose exec api node_modules/.bin/tsx prisma/seed.ts --reset` (or `SEED_RESET=1`).

## Demo mode

- Payment is a demo: card data is not requested or stored. The result (success or failure) is set in the request, and the payment is saved with status `PAID` or `FAILED`.
- E-mails are sent only when SMTP is configured (see «E-mail»); SMS and push notifications are not sent.
- Exchange rates come from the NBRB API; if it is unreachable, the last saved (or initial) rates are used and can be edited in Settings.
- Club time zone: `Europe/Minsk`. Demo data dates are calculated from the day the seed runs.

## Repository structure

```
docker-compose.yml   services postgres, redis, api, web
.env.example         variables for docker compose
api/                 backend
  src/               app, server; controllers, services (incl. mail/), repositories, routes, middleware, cache, jobs, config, docs (OpenAPI), pdf (PDF reports and receipts), i18n (server texts), utils
  prisma/            schema.prisma, SQL migrations (migrations/), seed.ts
  tests/             Vitest: api, rules, security, race, db, cache, unit, shop
  scripts/           bench-cache.ts (cache benchmark), explain.ts (EXPLAIN for analytical queries)
  docker-entrypoint.sh  migrations, seed (when SEED=true), server start
  Dockerfile
web/                 frontend
  src/               pages, components, api (client and types), auth, styles
  e2e/               Playwright scenarios
  public/            favicon
  nginx.conf         static file serving and the /api/ proxy
  Dockerfile
scripts/             backup.sh, restore.sh, lib.sh (shared functions)
```
