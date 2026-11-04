-- Ручная миграция 6: списание посещений и автопереход статусов абонемента.
-- Коды ошибок (SQLSTATE 'P0001'): NO_VISITS_LEFT.

-- (г, часть 1) BEFORE-триггер абонемента клиента:
--  * visits_used не может превышать visits_total (кросс-табличный аналог CHECK);
--  * при исчерпании посещений ACTIVE автоматически становится EXPIRED;
--  * если посещение откатили (visits_used уменьшился) и абонемент по дате ещё действует - EXPIRED -> ACTIVE.
CREATE OR REPLACE FUNCTION trg_client_memberships_status()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_total integer;
BEGIN
  SELECT m."visits_total" INTO v_total FROM "memberships" m WHERE m."id" = NEW."membership_id";

  IF v_total IS NOT NULL AND NEW."visits_used" > v_total THEN
    RAISE EXCEPTION 'NO_VISITS_LEFT' USING ERRCODE = 'P0001',
      DETAIL = format('client_membership_id=%s, visits_total=%s, visits_used=%s', NEW."id", v_total, NEW."visits_used");
  END IF;

  IF v_total IS NOT NULL AND NEW."visits_used" >= v_total AND NEW."status" = 'ACTIVE' THEN
    NEW."status" := 'EXPIRED';
  ELSIF TG_OP = 'UPDATE'
        AND v_total IS NOT NULL
        AND OLD."visits_used" >= v_total AND NEW."visits_used" < v_total
        AND NEW."status" = 'EXPIRED' AND NEW."end_date" >= current_date THEN
    NEW."status" := 'ACTIVE';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_client_memberships_status
BEFORE INSERT OR UPDATE OF "visits_used", "status", "membership_id" ON "client_memberships"
FOR EACH ROW EXECUTE FUNCTION trg_client_memberships_status();

-- (б) AFTER-триггер посещений: учитываются только посещения со статусом ATTENDED.
--  INSERT ATTENDED  -> visits_used + 1
--  DELETE ATTENDED  -> visits_used - 1
--  UPDATE           -> откат старого учёта (если был ATTENDED) и применение нового (если стал ATTENDED);
--                      работает и при смене статуса, и при переносе на другой абонемент.
-- Абонемент блокируется (FOR UPDATE), счётчик меняется в той же транзакции, что и посещение.
CREATE OR REPLACE FUNCTION trg_visits_apply_usage()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD."status" = 'ATTENDED' THEN
    PERFORM 1 FROM "client_memberships" WHERE "id" = OLD."client_membership_id" FOR UPDATE;
    UPDATE "client_memberships" SET "visits_used" = GREATEST("visits_used" - 1, 0)
    WHERE "id" = OLD."client_membership_id";
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW."status" = 'ATTENDED' THEN
    PERFORM 1 FROM "client_memberships" WHERE "id" = NEW."client_membership_id" FOR UPDATE;
    UPDATE "client_memberships" SET "visits_used" = "visits_used" + 1
    WHERE "id" = NEW."client_membership_id";
  END IF;

  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_visits_apply_usage
AFTER INSERT OR UPDATE OF "status", "client_membership_id" OR DELETE ON "visits"
FOR EACH ROW EXECUTE FUNCTION trg_visits_apply_usage();

-- Пакетная функция expire_memberships() определена в миграции 000700 (она сначала завершает истёкшие заморозки).
