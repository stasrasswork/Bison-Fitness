-- Ручная миграция 4: представления для аналитики и оттока.
-- Календарные день и час считаются по часовому поясу клуба (Europe/Minsk), а не по поясу сервера.

-- Свободные места по каждому занятию (в том числе по отменённым: у них booked = 0).
CREATE OR REPLACE VIEW "v_workout_free_seats" AS
SELECT
  w."id"                                                             AS workout_id,
  w."capacity"                                                       AS capacity,
  COUNT(b."id") FILTER (WHERE b."status" = 'BOOKED')::integer        AS booked,
  (w."capacity" - COUNT(b."id") FILTER (WHERE b."status" = 'BOOKED'))::integer AS free
FROM "workouts" w
LEFT JOIN "bookings" b ON b."workout_id" = w."id"
GROUP BY w."id", w."capacity";

-- Загрузка залов: по залу, календарному дню и часу начала занятия.
-- booked_seats - занятые места, total_capacity - сумма вместимости занятий, load_pct - процент загрузки.
-- Отменённые занятия не учитываются. Фильтр по периоду задаёт API (WHERE day BETWEEN ...).
CREATE OR REPLACE VIEW "v_hall_load" AS
SELECT
  w."room_id"                                                         AS room_id,
  (w."start_time" AT TIME ZONE 'Europe/Minsk')::date                  AS day,
  EXTRACT(HOUR FROM (w."start_time" AT TIME ZONE 'Europe/Minsk'))::integer AS hour,
  SUM(s.booked)::integer                                              AS booked_seats,
  SUM(s.capacity)::integer                                            AS total_capacity,
  ROUND(100.0 * SUM(s.booked) / NULLIF(SUM(s.capacity), 0), 1)        AS load_pct
FROM "workouts" w
JOIN "v_workout_free_seats" s ON s.workout_id = w."id"
WHERE w."status" <> 'CANCELLED'
GROUP BY w."room_id", (w."start_time" AT TIME ZONE 'Europe/Minsk')::date,
         EXTRACT(HOUR FROM (w."start_time" AT TIME ZONE 'Europe/Minsk'));

-- Загрузка тренеров за всё время по неотменённым занятиям (тренеры без занятий тоже присутствуют, с нулями).
-- Для отчёта за период API использует тот же запрос с условием по workouts.start_time ($queryRaw).
CREATE OR REPLACE VIEW "v_trainer_load" AS
SELECT
  t."id"                                                              AS trainer_id,
  COALESCE(agg.workouts_count, 0)::integer                            AS workouts_count,
  COALESCE(agg.hours, 0)::numeric(10,2)                               AS hours,
  COALESCE(agg.avg_fill_pct, 0)::numeric(5,1)                         AS avg_fill_pct,
  COALESCE(uc.unique_clients, 0)::integer                             AS unique_clients
FROM "trainers" t
LEFT JOIN (
  SELECT
    w."trainer_id",
    COUNT(*)                                                          AS workouts_count,
    SUM(EXTRACT(EPOCH FROM (w."end_time" - w."start_time")) / 3600.0) AS hours,
    AVG(100.0 * s.booked / s.capacity)                                AS avg_fill_pct
  FROM "workouts" w
  JOIN "v_workout_free_seats" s ON s.workout_id = w."id"
  WHERE w."status" <> 'CANCELLED'
  GROUP BY w."trainer_id"
) agg ON agg."trainer_id" = t."id"
LEFT JOIN (
  SELECT w."trainer_id", COUNT(DISTINCT b."client_id") AS unique_clients
  FROM "workouts" w
  JOIN "bookings" b ON b."workout_id" = w."id" AND b."status" = 'BOOKED'
  WHERE w."status" <> 'CANCELLED'
  GROUP BY w."trainer_id"
) uc ON uc."trainer_id" = t."id";

-- Последнее фактическое посещение клиента (для отчёта по оттоку). У клиентов без посещений last_visit_at = NULL.
CREATE OR REPLACE VIEW "v_client_last_visit" AS
SELECT
  c."id"                 AS client_id,
  MAX(v."visited_at")    AS last_visit_at
FROM "clients" c
LEFT JOIN "visits" v ON v."client_id" = c."id" AND v."status" = 'ATTENDED'
GROUP BY c."id";
