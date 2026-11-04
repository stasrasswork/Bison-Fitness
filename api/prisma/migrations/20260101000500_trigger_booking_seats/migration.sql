-- Manual migration 5: seat control on booking and workout consistency.
-- Business rule errors are raised as RAISE EXCEPTION with SQLSTATE 'P0001' (raise_exception)
-- and a stable code in MESSAGE, by which the API distinguishes the cause:
--   NO_FREE_SEATS, WORKOUT_NOT_BOOKABLE, MEMBERSHIP_CLIENT_MISMATCH,
--   CAPACITY_EXCEEDS_ROOM, CAPACITY_BELOW_BOOKED.

-- (a) Trigger for booking a workout.
-- First lock the workout row (SELECT ... FOR UPDATE): parallel bookings for the same workout
-- are queued, each sees the result of the previous one, so a race for the last seat is impossible.
CREATE OR REPLACE FUNCTION trg_bookings_check_seats()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_capacity integer;
  v_status   "WorkoutStatus";
  v_booked   integer;
  v_owner    integer;
BEGIN
  -- The membership must belong to the same client as the booking.
  SELECT cm."client_id" INTO v_owner FROM "client_memberships" cm WHERE cm."id" = NEW."client_membership_id";
  IF v_owner IS DISTINCT FROM NEW."client_id" THEN
    RAISE EXCEPTION 'MEMBERSHIP_CLIENT_MISMATCH' USING ERRCODE = 'P0001',
      DETAIL = format('client_id=%s, client_membership_id=%s', NEW."client_id", NEW."client_membership_id");
  END IF;

  -- Seat checks are needed only for an active booking.
  IF NEW."status" <> 'BOOKED' THEN
    RETURN NEW;
  END IF;

  -- An update that changes neither the workout nor the status (e.g. a membership change) does not take a seat.
  IF TG_OP = 'UPDATE' AND OLD."status" = 'BOOKED' AND OLD."workout_id" = NEW."workout_id" THEN
    RETURN NEW;
  END IF;

  SELECT w."capacity", w."status" INTO v_capacity, v_status
  FROM "workouts" w WHERE w."id" = NEW."workout_id" FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'WORKOUT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_status <> 'SCHEDULED' THEN
    RAISE EXCEPTION 'WORKOUT_NOT_BOOKABLE' USING ERRCODE = 'P0001',
      DETAIL = format('workout_id=%s, status=%s', NEW."workout_id", v_status);
  END IF;

  SELECT COUNT(*) INTO v_booked FROM "bookings" b
  WHERE b."workout_id" = NEW."workout_id" AND b."status" = 'BOOKED'
    AND b."id" IS DISTINCT FROM NEW."id";

  IF v_booked >= v_capacity THEN
    RAISE EXCEPTION 'NO_FREE_SEATS' USING ERRCODE = 'P0001',
      DETAIL = format('workout_id=%s, capacity=%s, booked=%s', NEW."workout_id", v_capacity, v_booked);
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_bookings_check_seats
BEFORE INSERT OR UPDATE OF "status", "workout_id", "client_membership_id" ON "bookings"
FOR EACH ROW EXECUTE FUNCTION trg_bookings_check_seats();

-- If a workout is cancelled, all its active bookings are automatically cancelled.
CREATE OR REPLACE FUNCTION trg_workouts_cancel_bookings()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE "bookings" SET "status" = 'CANCELLED', "cancelled_at" = now()
  WHERE "workout_id" = NEW."id" AND "status" = 'BOOKED';
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_workouts_cancel_bookings
AFTER UPDATE OF "status" ON "workouts"
FOR EACH ROW
WHEN (NEW."status" = 'CANCELLED' AND OLD."status" <> 'CANCELLED')
EXECUTE FUNCTION trg_workouts_cancel_bookings();

-- Workout capacity cannot exceed the room capacity or be less than the number of already booked clients.
CREATE OR REPLACE FUNCTION trg_workouts_check_capacity()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_room_capacity integer;
  v_booked        integer;
BEGIN
  SELECT r."capacity" INTO v_room_capacity FROM "rooms" r WHERE r."id" = NEW."room_id";
  IF NEW."capacity" > v_room_capacity THEN
    RAISE EXCEPTION 'CAPACITY_EXCEEDS_ROOM' USING ERRCODE = 'P0001',
      DETAIL = format('workout capacity=%s, room capacity=%s', NEW."capacity", v_room_capacity);
  END IF;

  IF TG_OP = 'UPDATE' AND NEW."capacity" < OLD."capacity" THEN
    SELECT COUNT(*) INTO v_booked FROM "bookings" b WHERE b."workout_id" = NEW."id" AND b."status" = 'BOOKED';
    IF NEW."capacity" < v_booked THEN
      RAISE EXCEPTION 'CAPACITY_BELOW_BOOKED' USING ERRCODE = 'P0001',
        DETAIL = format('capacity=%s, booked=%s', NEW."capacity", v_booked);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_workouts_check_capacity
BEFORE INSERT OR UPDATE OF "capacity", "room_id" ON "workouts"
FOR EACH ROW EXECUTE FUNCTION trg_workouts_check_capacity();
