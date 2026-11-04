-- Manual migration 2: missing indexes (item B6 of the plan).
-- Already created in the init migration from schema.prisma:
--   idx_workouts_start_room            workouts(start_time, room_id)       - schedule by date/room, heatmap
--   idx_workouts_trainer_start         workouts(trainer_id, start_time)    - trainer schedule, trainer load
--   idx_bookings_workout_status        bookings(workout_id, status)        - count of occupied seats, list of booked clients
--   idx_client_memberships_client_status_end  client_memberships(client_id, status, end_date) - find client's active membership
--   idx_visits_client_visited          visits(client_id, visited_at)       - visit history, last visit, churn
--   idx_payments_client_paid           payments(client_id, paid_at)        - client payment history
--   uq_visits_client_workout           visits(client_id, workout_id)       - one attendance mark per client and workout
-- Below are indexes for the other frequent queries.

-- Client's own bookings (client cabinet), overlap check for client's workouts: WHERE client_id=? AND status='BOOKED'.
CREATE INDEX "idx_bookings_client_status" ON "bookings" ("client_id", "status");

-- Bookings by membership (counting, transfer on membership cancellation): FK client_membership_id.
CREATE INDEX "idx_bookings_client_membership" ON "bookings" ("client_membership_id");

-- List of attendance marks for a workout: WHERE workout_id=? (the unique index starts with client_id).
CREATE INDEX "idx_visits_workout" ON "visits" ("workout_id");

-- Recalculating visits_used and debit triggers: WHERE client_membership_id=?.
CREATE INDEX "idx_visits_client_membership" ON "visits" ("client_membership_id");

-- Sales report: SUM(amount) WHERE status='PAID' AND paid_at BETWEEN ? AND ?.
-- A partial index is more compact: it stores only paid payments.
CREATE INDEX "idx_payments_paid_at" ON "payments" ("paid_at") WHERE "status" = 'PAID';

-- Payments by client membership (FK, membership card).
CREATE INDEX "idx_payments_client_membership" ON "payments" ("client_membership_id");

-- Freeze limits: WHERE client_membership_id=? AND status<>'CANCELLED' AND start_date >= ?.
CREATE INDEX "idx_freezes_membership_status" ON "freezes" ("client_membership_id", "status");

-- Nightly job completing freezes: WHERE status='ACTIVE' AND end_date < current_date.
CREATE INDEX "idx_freezes_active_end" ON "freezes" ("end_date") WHERE "status" = 'ACTIVE';

-- Nightly job expire_memberships(): WHERE status='ACTIVE' AND end_date < current_date;
-- analytics of active memberships. Partial index covering active memberships only.
CREATE INDEX "idx_client_memberships_active_end" ON "client_memberships" ("end_date") WHERE "status" = 'ACTIVE';

-- Workout catalog filtered by workout type: WHERE type_id=? AND start_time >= ?.
CREATE INDEX "idx_workouts_type_start" ON "workouts" ("type_id", "start_time");

-- Workout types of a service (FK, reference data).
CREATE INDEX "idx_workout_types_service" ON "workout_types" ("service_id");

-- Reverse lookup of memberships covering a service (check on booking): WHERE service_id=?.
-- The primary key (membership_id, service_id) does not speed up this query.
CREATE INDEX "idx_membership_services_service" ON "membership_services" ("service_id");

-- Trend of new client registrations in analytics: WHERE registered_at BETWEEN ? AND ?.
CREATE INDEX "idx_clients_registered_at" ON "clients" ("registered_at");
