-- Manual migration 1: integrity constraints that Prisma cannot express in schema.prisma
-- (CHECK, partial unique index, EXCLUDE). Business invariants are enforced at the DBMS level
-- so they cannot be violated either from the API or from an SQL console.

-- The btree_gist extension is needed to use the "=" operator for int
-- together with the range overlap operator "&&" in EXCLUDE constraints.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------------------
-- Workouts (workouts)
-- ---------------------------------------------------------------------------
-- A workout must end strictly after it starts.
ALTER TABLE "workouts" ADD CONSTRAINT "chk_workouts_time_order" CHECK ("end_time" > "start_time");
-- Workout capacity is positive.
ALTER TABLE "workouts" ADD CONSTRAINT "chk_workouts_capacity_positive" CHECK ("capacity" > 0);

-- ---------------------------------------------------------------------------
-- Rooms (rooms)
-- ---------------------------------------------------------------------------
ALTER TABLE "rooms" ADD CONSTRAINT "chk_rooms_capacity_positive" CHECK ("capacity" > 0);

-- ---------------------------------------------------------------------------
-- Memberships (memberships): price list
-- ---------------------------------------------------------------------------
ALTER TABLE "memberships" ADD CONSTRAINT "chk_memberships_price_nonneg" CHECK ("price" >= 0);
ALTER TABLE "memberships" ADD CONSTRAINT "chk_memberships_duration_positive" CHECK ("duration_days" > 0);
-- NULL means unlimited, otherwise the number of visits must be positive.
ALTER TABLE "memberships" ADD CONSTRAINT "chk_memberships_visits_total_positive"
  CHECK ("visits_total" IS NULL OR "visits_total" > 0);

-- ---------------------------------------------------------------------------
-- Client memberships (client_memberships)
-- ---------------------------------------------------------------------------
-- The number of used visits cannot be negative or exceed the limit.
-- visits_total lives in memberships, so the limit check is implemented in a trigger
-- (migration 000600); only non-negativity and date order are enforced here.
ALTER TABLE "client_memberships" ADD CONSTRAINT "chk_client_memberships_visits_used_nonneg" CHECK ("visits_used" >= 0);
ALTER TABLE "client_memberships" ADD CONSTRAINT "chk_client_memberships_dates" CHECK ("end_date" >= "start_date");

-- ---------------------------------------------------------------------------
-- Freezes (freezes)
-- ---------------------------------------------------------------------------
ALTER TABLE "freezes" ADD CONSTRAINT "chk_freezes_dates" CHECK ("end_date" >= "start_date");
ALTER TABLE "freezes" ADD CONSTRAINT "chk_freezes_days_positive" CHECK ("days" > 0);
-- The number of days must match the interval length (both bounds included).
ALTER TABLE "freezes" ADD CONSTRAINT "chk_freezes_days_match" CHECK ("days" = ("end_date" - "start_date") + 1);

-- ---------------------------------------------------------------------------
-- Payments (payments)
-- ---------------------------------------------------------------------------
ALTER TABLE "payments" ADD CONSTRAINT "chk_payments_amount_nonneg" CHECK ("amount" >= 0);

-- ---------------------------------------------------------------------------
-- Partial unique index: a client cannot have two ACTIVE bookings for the same workout.
-- Cancelled bookings do not block re-booking (history is preserved).
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX "uq_bookings_active_client_workout"
  ON "bookings" ("client_id", "workout_id")
  WHERE "status" = 'BOOKED';

-- ---------------------------------------------------------------------------
-- EXCLUDE: no overlapping workouts for the same trainer or the same room.
-- Cancelled workouts occupy neither the trainer nor the room. The range is half-open [start, end),
-- so workouts 10:00-11:00 and 11:00-12:00 do not conflict.
-- ---------------------------------------------------------------------------
ALTER TABLE "workouts" ADD CONSTRAINT "excl_workouts_trainer_overlap"
  EXCLUDE USING gist ("trainer_id" WITH =, tstzrange("start_time", "end_time") WITH &&)
  WHERE ("status" <> 'CANCELLED');

ALTER TABLE "workouts" ADD CONSTRAINT "excl_workouts_room_overlap"
  EXCLUDE USING gist ("room_id" WITH =, tstzrange("start_time", "end_time") WITH &&)
  WHERE ("status" <> 'CANCELLED');
