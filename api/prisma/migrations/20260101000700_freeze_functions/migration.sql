-- Ручная миграция 7: заморозки абонементов и пакетное истечение абонементов.
-- Коды ошибок (SQLSTATE 'P0001'): MEMBERSHIP_NOT_ACTIVE, FREEZE_TOO_LONG, FREEZE_LIMIT_PER_YEAR.
-- Лимиты берутся из settings: freeze_max_days, freeze_max_per_year.

-- Проверка лимитов перед созданием активной заморозки (защита на уровне СУБД, дублирует проверки API).
CREATE OR REPLACE FUNCTION trg_freezes_check_limits()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_status "MembershipStatus";
  v_client integer;
  v_count  integer;
BEGIN
  IF NEW."status" <> 'ACTIVE' THEN
    RETURN NEW;
  END IF;

  SELECT cm."status", cm."client_id" INTO v_status, v_client
  FROM "client_memberships" cm WHERE cm."id" = NEW."client_membership_id" FOR UPDATE;

  IF v_status IS DISTINCT FROM 'ACTIVE' THEN
    RAISE EXCEPTION 'MEMBERSHIP_NOT_ACTIVE' USING ERRCODE = 'P0001',
      DETAIL = format('client_membership_id=%s, status=%s', NEW."client_membership_id", v_status);
  END IF;

  IF NEW."days" > get_setting_int('freeze_max_days', 30) THEN
    RAISE EXCEPTION 'FREEZE_TOO_LONG' USING ERRCODE = 'P0001',
      DETAIL = format('days=%s, max=%s', NEW."days", get_setting_int('freeze_max_days', 30));
  END IF;

  -- Заморозки клиента за 365 дней до начала новой (отменённые не считаются).
  SELECT COUNT(*) INTO v_count
  FROM "freezes" f
  JOIN "client_memberships" cm ON cm."id" = f."client_membership_id"
  WHERE cm."client_id" = v_client
    AND f."status" <> 'CANCELLED'
    AND f."start_date" > NEW."start_date" - 365
    AND f."start_date" <= NEW."start_date";
  IF v_count >= get_setting_int('freeze_max_per_year', 2) THEN
    RAISE EXCEPTION 'FREEZE_LIMIT_PER_YEAR' USING ERRCODE = 'P0001',
      DETAIL = format('already=%s, max=%s', v_count, get_setting_int('freeze_max_per_year', 2));
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_freezes_check_limits
BEFORE INSERT ON "freezes"
FOR EACH ROW EXECUTE FUNCTION trg_freezes_check_limits();

-- (в) Функция продления: заморозка ACTIVE сдвигает end_date абонемента на days и переводит абонемент в FROZEN;
-- завершение (COMPLETED) возвращает ACTIVE; досрочная отмена (CANCELLED) возвращает ACTIVE и уменьшает
-- end_date на неиспользованные дни заморозки. Использованными считаются полные дни до сегодняшнего
-- (current_date - start_date), ограниченные длиной заморозки.
CREATE OR REPLACE FUNCTION extend_membership_on_freeze()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_used   integer;
  v_unused integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" = 'ACTIVE' THEN
      UPDATE "client_memberships"
      SET "end_date" = "end_date" + NEW."days", "status" = 'FROZEN'
      WHERE "id" = NEW."client_membership_id";
    END IF;
    RETURN NULL;
  END IF;

  -- UPDATE статуса: интересует только переход из ACTIVE.
  IF OLD."status" = 'ACTIVE' AND NEW."status" = 'COMPLETED' THEN
    UPDATE "client_memberships" SET "status" = 'ACTIVE'
    WHERE "id" = NEW."client_membership_id" AND "status" = 'FROZEN';

  ELSIF OLD."status" = 'ACTIVE' AND NEW."status" = 'CANCELLED' THEN
    v_used   := LEAST(GREATEST(current_date - NEW."start_date", 0), NEW."days");
    v_unused := NEW."days" - v_used;
    UPDATE "client_memberships"
    SET "end_date" = GREATEST("end_date" - v_unused, "start_date"),
        "status"   = CASE WHEN "status" = 'FROZEN' THEN 'ACTIVE'::"MembershipStatus" ELSE "status" END
    WHERE "id" = NEW."client_membership_id";
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_freezes_extend_insert
AFTER INSERT ON "freezes"
FOR EACH ROW EXECUTE FUNCTION extend_membership_on_freeze();

CREATE TRIGGER trg_freezes_extend_status
AFTER UPDATE OF "status" ON "freezes"
FOR EACH ROW
WHEN (OLD."status" IS DISTINCT FROM NEW."status")
EXECUTE FUNCTION extend_membership_on_freeze();

-- Автозавершение заморозок, срок которых истёк (для ночного задания). Триггер вернёт абонементы в ACTIVE.
CREATE OR REPLACE FUNCTION complete_expired_freezes()
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  v_count integer;
BEGIN
  UPDATE "freezes" SET "status" = 'COMPLETED'
  WHERE "status" = 'ACTIVE' AND "end_date" < current_date;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- (г, часть 2) Пакетный перевод ACTIVE -> EXPIRED (ночное задание node-cron).
-- Сначала завершаются истёкшие заморозки, затем истекают абонементы: по дате окончания
-- или исчерпанию посещений. Абонементы в статусе FROZEN не трогаем. Возвращает число переведённых.
CREATE OR REPLACE FUNCTION expire_memberships()
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  v_count integer;
BEGIN
  PERFORM complete_expired_freezes();
  UPDATE "client_memberships" cm SET "status" = 'EXPIRED'
  FROM "memberships" m
  WHERE m."id" = cm."membership_id"
    AND cm."status" = 'ACTIVE'
    AND (cm."end_date" < current_date
         OR (m."visits_total" IS NOT NULL AND cm."visits_used" >= m."visits_total"));
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
