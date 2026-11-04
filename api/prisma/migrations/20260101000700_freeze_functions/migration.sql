-- Manual migration 7: membership freezes and batch expiration of memberships.
-- Error codes (SQLSTATE 'P0001'): MEMBERSHIP_NOT_ACTIVE, FREEZE_TOO_LONG, FREEZE_LIMIT_PER_YEAR.
-- Limits are taken from settings: freeze_max_days, freeze_max_per_year.

-- Limit check before creating an active freeze (DBMS-level protection, duplicates the API checks).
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

  -- The client's freezes within 365 days before the start of the new one (cancelled ones are not counted).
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

-- (c) Extension function: an ACTIVE freeze shifts the membership's end_date by days and sets the membership to FROZEN;
-- completion (COMPLETED) returns it to ACTIVE; early cancellation (CANCELLED) returns it to ACTIVE and reduces
-- end_date by the unused freeze days. Used days are the full days up to today
-- (current_date - start_date), capped by the freeze length.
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

  -- Status UPDATE: only the transition from ACTIVE is of interest.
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

-- Automatically completes freezes whose term has expired (for the nightly job). The trigger returns the memberships to ACTIVE.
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

-- (c, part 2) Batch transition ACTIVE -> EXPIRED (nightly node-cron job).
-- First expired freezes are completed, then memberships expire: by end date
-- or by exhausted visits. Memberships with status FROZEN are left untouched. Returns the number of transitioned rows.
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
