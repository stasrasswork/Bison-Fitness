-- Ручная миграция 1: ограничения целостности, которые Prisma не умеет описывать в schema.prisma
-- (CHECK, частичный уникальный индекс, EXCLUDE). Бизнес-инварианты защищаются на уровне СУБД,
-- чтобы их нельзя было нарушить ни из API, ни из SQL-консоли.

-- Расширение btree_gist нужно, чтобы в EXCLUDE-ограничениях использовать оператор "=" для int
-- вместе с оператором пересечения диапазонов "&&".
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------------------
-- Занятия (workouts)
-- ---------------------------------------------------------------------------
-- Занятие должно заканчиваться строго после начала.
ALTER TABLE "workouts" ADD CONSTRAINT "chk_workouts_time_order" CHECK ("end_time" > "start_time");
-- Вместимость занятия положительна.
ALTER TABLE "workouts" ADD CONSTRAINT "chk_workouts_capacity_positive" CHECK ("capacity" > 0);

-- ---------------------------------------------------------------------------
-- Залы (rooms)
-- ---------------------------------------------------------------------------
ALTER TABLE "rooms" ADD CONSTRAINT "chk_rooms_capacity_positive" CHECK ("capacity" > 0);

-- ---------------------------------------------------------------------------
-- Абонементы (memberships): прайс-лист
-- ---------------------------------------------------------------------------
ALTER TABLE "memberships" ADD CONSTRAINT "chk_memberships_price_nonneg" CHECK ("price" >= 0);
ALTER TABLE "memberships" ADD CONSTRAINT "chk_memberships_duration_positive" CHECK ("duration_days" > 0);
-- NULL означает безлимит, иначе число посещений должно быть положительным.
ALTER TABLE "memberships" ADD CONSTRAINT "chk_memberships_visits_total_positive"
  CHECK ("visits_total" IS NULL OR "visits_total" > 0);

-- ---------------------------------------------------------------------------
-- Абонементы клиентов (client_memberships)
-- ---------------------------------------------------------------------------
-- Использованных посещений не может быть отрицательное число и больше, чем лимит.
-- visits_total лежит в memberships, поэтому ограничение на лимит реализовано в триггере
-- (миграция 000600); здесь - только неотрицательность и порядок дат.
ALTER TABLE "client_memberships" ADD CONSTRAINT "chk_client_memberships_visits_used_nonneg" CHECK ("visits_used" >= 0);
ALTER TABLE "client_memberships" ADD CONSTRAINT "chk_client_memberships_dates" CHECK ("end_date" >= "start_date");

-- ---------------------------------------------------------------------------
-- Заморозки (freezes)
-- ---------------------------------------------------------------------------
ALTER TABLE "freezes" ADD CONSTRAINT "chk_freezes_dates" CHECK ("end_date" >= "start_date");
ALTER TABLE "freezes" ADD CONSTRAINT "chk_freezes_days_positive" CHECK ("days" > 0);
-- Число дней обязано совпадать с длиной интервала (включая обе границы).
ALTER TABLE "freezes" ADD CONSTRAINT "chk_freezes_days_match" CHECK ("days" = ("end_date" - "start_date") + 1);

-- ---------------------------------------------------------------------------
-- Платежи (payments)
-- ---------------------------------------------------------------------------
ALTER TABLE "payments" ADD CONSTRAINT "chk_payments_amount_nonneg" CHECK ("amount" >= 0);

-- ---------------------------------------------------------------------------
-- Частичный уникальный индекс: клиент не может иметь две АКТИВНЫЕ записи на одно занятие.
-- Отменённые записи не мешают повторной записи (история сохраняется).
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX "uq_bookings_active_client_workout"
  ON "bookings" ("client_id", "workout_id")
  WHERE "status" = 'BOOKED';

-- ---------------------------------------------------------------------------
-- EXCLUDE: нет пересечений занятий у одного тренера и в одном зале.
-- Отменённые занятия не занимают ни тренера, ни зал. Диапазон полуоткрытый [start, end),
-- поэтому занятие 10:00-11:00 и 11:00-12:00 не конфликтуют.
-- ---------------------------------------------------------------------------
ALTER TABLE "workouts" ADD CONSTRAINT "excl_workouts_trainer_overlap"
  EXCLUDE USING gist ("trainer_id" WITH =, tstzrange("start_time", "end_time") WITH &&)
  WHERE ("status" <> 'CANCELLED');

ALTER TABLE "workouts" ADD CONSTRAINT "excl_workouts_room_overlap"
  EXCLUDE USING gist ("room_id" WITH =, tstzrange("start_time", "end_time") WITH &&)
  WHERE ("status" <> 'CANCELLED');
