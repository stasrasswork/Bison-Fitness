-- Manual migration 6: visit debiting and automatic membership status transitions.
-- Error codes (SQLSTATE 'P0001'): NO_VISITS_LEFT.

-- (c, part 1) BEFORE trigger on the client membership:
--  * visits_used cannot exceed visits_total (a cross-table analogue of CHECK);
--  * when visits are exhausted, ACTIVE automatically becomes EXPIRED;
--  * if a visit was rolled back (visits_used decreased) and the membership is still valid by date - EXPIRED -> ACTIVE.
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

-- (b) AFTER trigger on visits: only visits with status ATTENDED are counted.
--  INSERT ATTENDED  -> visits_used + 1
--  DELETE ATTENDED  -> visits_used - 1
--  UPDATE           -> roll back the old accounting (if it was ATTENDED) and apply the new one (if it became ATTENDED);
--                      works both for a status change and for a transfer to another membership.
-- The membership is locked (FOR UPDATE), the counter changes in the same transaction as the visit.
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

-- The batch function expire_memberships() is defined in migration 000700 (it first completes expired freezes).
