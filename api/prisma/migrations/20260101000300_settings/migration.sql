-- Ручная миграция 3: пороги бизнес-правил в таблице settings (менять можно без правки кода).
-- ON CONFLICT DO NOTHING - повторное применение не затирает значения, изменённые администратором.
INSERT INTO "settings" ("key", "value", "description") VALUES
  ('freeze_max_days',        '30', 'Максимальная длительность одной заморозки, дней'),
  ('freeze_max_per_year',    '2',  'Максимум заморозок одного клиента за год (365 дней до начала новой)'),
  ('cancel_min_hours',       '2',  'Отмена записи не позднее чем за N часов до начала занятия'),
  ('churn_days_no_visit',    '30', 'Отток: дней без посещений'),
  ('churn_days_after_expiry','14', 'Отток: дней после окончания абонемента без продления')
ON CONFLICT ("key") DO NOTHING;

-- Вспомогательная функция чтения целочисленной настройки с запасным значением.
-- Используется триггерами и функциями оттока, чтобы пороги не были зашиты в коде.
CREATE OR REPLACE FUNCTION get_setting_int(p_key text, p_default integer)
RETURNS integer
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE((SELECT "value"::integer FROM "settings" WHERE "key" = p_key), p_default);
$$;
