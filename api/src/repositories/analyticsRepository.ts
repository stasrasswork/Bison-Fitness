import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';

const TRAINER_SORT = {
  workoutsCount: Prisma.raw('workouts_count'),
  hours: Prisma.raw('hours'),
  avgFillPct: Prisma.raw('avg_fill_pct'),
  uniqueClients: Prisma.raw('unique_clients'),
  fullName: Prisma.raw('full_name'),
} as const;
export type TrainerSort = keyof typeof TRAINER_SORT;

const CHURN_SORT = {
  daysSinceVisit: Prisma.raw('cc.days_since_visit'),
  fullName: Prisma.raw('u.full_name'),
  lastMembershipEnd: Prisma.raw('cc.last_membership_end'),
  totalPaid: Prisma.raw('total_paid'),
} as const;
export type ChurnSort = keyof typeof CHURN_SORT;

export const GROUP_UNITS = ['day', 'week', 'month'] as const;
export type GroupUnit = (typeof GROUP_UNITS)[number];

const direction = (order: 'asc' | 'desc') =>
  order === 'desc' ? Prisma.raw('DESC') : Prisma.raw('ASC');

interface Period {
  fromInstant: Date;
  toInstant: Date;
}

interface HallCellRow {
  room_id: number;
  day: string;
  hour: number;
  workouts: number;
  booked_seats: number;
  total_capacity: number;
}

export const analyticsRepository = {
  hallCells(p: Period, roomId?: number): Promise<HallCellRow[]> {
    const roomCond = roomId ? Prisma.sql`AND w."room_id" = ${roomId}` : Prisma.empty;
    return prisma.$queryRaw<HallCellRow[]>(Prisma.sql`
      SELECT x.room_id,
             to_char(x.local_start::date, 'YYYY-MM-DD') AS day,
             EXTRACT(HOUR FROM x.local_start)::int AS hour,
             COUNT(*)::int AS workouts,
             SUM(x.booked)::int AS booked_seats,
             SUM(x.capacity)::int AS total_capacity
      FROM (
        SELECT w."room_id", w."capacity",
               (w."start_time" AT TIME ZONE 'Europe/Minsk') AS local_start,
               (SELECT COUNT(*) FROM "bookings" b WHERE b."workout_id" = w."id" AND b."status" = 'BOOKED') AS booked
        FROM "workouts" w
        WHERE w."status" <> 'CANCELLED' AND w."start_time" >= ${p.fromInstant} AND w."start_time" < ${p.toInstant} ${roomCond}
      ) x
      GROUP BY x.room_id, x.local_start::date, EXTRACT(HOUR FROM x.local_start)
      ORDER BY day, hour, x.room_id`);
  },

  trainerLoad(p: Period, sort: TrainerSort, order: 'asc' | 'desc') {
    return prisma.$queryRaw<
      Array<{
        trainer_id: number;
        full_name: string;
        workouts_count: number;
        hours: number;
        avg_fill_pct: number;
        unique_clients: number;
      }>
    >(Prisma.sql`
      WITH wk AS (
        SELECT w."id", w."trainer_id", w."capacity",
               EXTRACT(EPOCH FROM (w."end_time" - w."start_time")) / 3600.0 AS hrs,
               (SELECT COUNT(*) FROM "bookings" b WHERE b."workout_id" = w."id" AND b."status" = 'BOOKED') AS booked
        FROM "workouts" w
        WHERE w."status" <> 'CANCELLED' AND w."start_time" >= ${p.fromInstant} AND w."start_time" < ${p.toInstant}
      ),
      agg AS (
        SELECT trainer_id, COUNT(*) AS n, SUM(hrs) AS hours, AVG(100.0 * booked / capacity) AS fill
        FROM wk GROUP BY trainer_id
      ),
      uc AS (
        SELECT wk.trainer_id, COUNT(DISTINCT b."client_id") AS clients
        FROM wk JOIN "bookings" b ON b."workout_id" = wk."id" AND b."status" = 'BOOKED'
        GROUP BY wk.trainer_id
      )
      SELECT t."id" AS trainer_id, u."full_name",
             COALESCE(agg.n, 0)::int AS workouts_count,
             ROUND(COALESCE(agg.hours, 0)::numeric, 2)::float8 AS hours,
             ROUND(COALESCE(agg.fill, 0)::numeric, 1)::float8 AS avg_fill_pct,
             COALESCE(uc.clients, 0)::int AS unique_clients
      FROM "trainers" t
      JOIN "users" u ON u."id" = t."user_id"
      LEFT JOIN agg ON agg.trainer_id = t."id"
      LEFT JOIN uc ON uc.trainer_id = t."id"
      ORDER BY ${TRAINER_SORT[sort]} ${direction(order)}, t."id"`);
  },

  churnList(asOf: string, sort: ChurnSort, order: 'asc' | 'desc') {
    return prisma.$queryRaw<
      Array<{
        client_id: number;
        full_name: string;
        email: string;
        phone: string | null;
        last_visit_at: Date | null;
        days_since_visit: number | null;
        last_membership_end: Date | null;
        reason: string;
        last_membership_name: string | null;
        total_paid: number;
      }>
    >(Prisma.sql`
      SELECT cc.client_id, u."full_name", u."email", u."phone", cc.last_visit_at, cc.days_since_visit,
             cc.last_membership_end, cc.reason,
             (SELECT m."name" FROM "client_memberships" cm JOIN "memberships" m ON m."id" = cm."membership_id"
               WHERE cm."client_id" = cc.client_id AND cm."status" <> 'CANCELLED' AND cm."start_date" <= ${asOf}::date
               ORDER BY cm."end_date" DESC, cm."id" DESC LIMIT 1) AS last_membership_name,
             COALESCE((SELECT SUM(p."amount") FROM "payments" p WHERE p."client_id" = cc.client_id AND p."status" = 'PAID'), 0)::float8 AS total_paid
      FROM churn_clients(${asOf}::date) cc
      JOIN "clients" c ON c."id" = cc.client_id
      JOIN "users" u ON u."id" = c."user_id"
      ORDER BY ${CHURN_SORT[sort]} ${direction(order)} NULLS LAST, cc.client_id`);
  },

  async churnBase(asOf: string): Promise<number> {
    const rows = await prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
      SELECT COUNT(*)::int AS total
      FROM "clients" c JOIN "users" u ON u."id" = c."user_id" AND u."is_active"
      WHERE EXISTS (SELECT 1 FROM "client_memberships" cm
                    WHERE cm."client_id" = c."id" AND cm."status" <> 'CANCELLED' AND cm."start_date" <= ${asOf}::date)`);
    return rows[0]?.total ?? 0;
  },

  churnByMonth(asOf: string, months: number) {
    return prisma.$queryRaw<
      Array<{ month: string; as_of: string; churned: number; total: number }>
    >(Prisma.sql`
      WITH m AS (
        SELECT LEAST(${asOf}::date,
                     (date_trunc('month', ${asOf}::date) + make_interval(months => g + 1) - interval '1 day')::date) AS d
        FROM generate_series(-(${months}::int - 1), 0) AS g
      )
      SELECT to_char(m.d, 'YYYY-MM') AS month,
             to_char(m.d, 'YYYY-MM-DD') AS as_of,
             (SELECT COUNT(*) FROM churn_clients(m.d))::int AS churned,
             (SELECT COUNT(*) FROM "clients" c JOIN "users" u ON u."id" = c."user_id" AND u."is_active"
               WHERE EXISTS (SELECT 1 FROM "client_memberships" cm
                             WHERE cm."client_id" = c."id" AND cm."status" <> 'CANCELLED' AND cm."start_date" <= m.d))::int AS total
      FROM m ORDER BY m.d`);
  },

  salesTotals(p: Period) {
    return prisma.$queryRaw<
      Array<{ revenue: number; payments_count: number; refunded: number; refunded_amount: number }>
    >(Prisma.sql`
      SELECT COALESCE(SUM("amount") FILTER (WHERE "status" = 'PAID'), 0)::float8 AS revenue,
             COUNT(*) FILTER (WHERE "status" = 'PAID')::int AS payments_count,
             COUNT(*) FILTER (WHERE "status" = 'REFUNDED')::int AS refunded,
             COALESCE(SUM("amount") FILTER (WHERE "status" = 'REFUNDED'), 0)::float8 AS refunded_amount
      FROM "payments"
      WHERE "status" IN ('PAID', 'REFUNDED') AND "paid_at" >= ${p.fromInstant} AND "paid_at" < ${p.toInstant}`);
  },

  salesSeries(p: Period, unit: GroupUnit) {
    return prisma.$queryRaw<Array<{ period: string; revenue: number; count: number }>>(Prisma.sql`
      SELECT to_char(date_trunc(${unit}, "paid_at" AT TIME ZONE 'Europe/Minsk'), 'YYYY-MM-DD') AS period,
             SUM("amount")::float8 AS revenue, COUNT(*)::int AS count
      FROM "payments"
      WHERE "status" = 'PAID' AND "paid_at" >= ${p.fromInstant} AND "paid_at" < ${p.toInstant}
      GROUP BY 1 ORDER BY 1`);
  },

  salesByMembership(p: Period) {
    return prisma.$queryRaw<
      Array<{ membership_id: number | null; name: string; count: number; revenue: number }>
    >(Prisma.sql`
      SELECT m."id" AS membership_id, COALESCE(m."name", 'Без абонемента') AS name,
             COUNT(*)::int AS count, SUM(p."amount")::float8 AS revenue
      FROM "payments" p
      LEFT JOIN "client_memberships" cm ON cm."id" = p."client_membership_id"
      LEFT JOIN "memberships" m ON m."id" = cm."membership_id"
      WHERE p."status" = 'PAID' AND p."paid_at" >= ${p.fromInstant} AND p."paid_at" < ${p.toInstant}
      GROUP BY m."id", m."name" ORDER BY revenue DESC`);
  },

  salesByMethod(p: Period) {
    return prisma.$queryRaw<Array<{ method: string; count: number; revenue: number }>>(Prisma.sql`
      SELECT "method"::text AS method, COUNT(*)::int AS count, SUM("amount")::float8 AS revenue
      FROM "payments"
      WHERE "status" = 'PAID' AND "paid_at" >= ${p.fromInstant} AND "paid_at" < ${p.toInstant}
      GROUP BY "method" ORDER BY revenue DESC`);
  },

  attendanceSeries(p: Period, unit: GroupUnit) {
    return prisma.$queryRaw<
      Array<{
        period: string;
        bookings: number;
        attended: number;
        missed: number;
        unmarked: number;
      }>
    >(Prisma.sql`
      SELECT to_char(date_trunc(${unit}, x.local_start), 'YYYY-MM-DD') AS period,
             SUM(x.bookings)::int AS bookings, SUM(x.attended)::int AS attended,
             SUM(x.missed)::int AS missed, SUM(x.unmarked)::int AS unmarked
      FROM (${this.attendanceBase(p)}) x
      GROUP BY 1 ORDER BY 1`);
  },

  attendanceByType(p: Period) {
    return prisma.$queryRaw<
      Array<{ type_id: number; name: string; bookings: number; attended: number; missed: number }>
    >(Prisma.sql`
      SELECT t."id" AS type_id, t."name",
             SUM(x.bookings)::int AS bookings, SUM(x.attended)::int AS attended, SUM(x.missed)::int AS missed
      FROM (${this.attendanceBase(p)}) x
      JOIN "workout_types" t ON t."id" = x.type_id
      GROUP BY t."id", t."name" ORDER BY bookings DESC, t."name"`);
  },

  attendanceBase(p: Period): Prisma.Sql {
    return Prisma.sql`
      SELECT w."type_id", (w."start_time" AT TIME ZONE 'Europe/Minsk') AS local_start,
             (SELECT COUNT(*) FROM "bookings" b WHERE b."workout_id" = w."id" AND b."status" = 'BOOKED') AS bookings,
             (SELECT COUNT(*) FROM "visits" v WHERE v."workout_id" = w."id" AND v."status" = 'ATTENDED') AS attended,
             (SELECT COUNT(*) FROM "visits" v WHERE v."workout_id" = w."id" AND v."status" = 'MISSED') AS missed,
             (SELECT COUNT(*) FROM "bookings" b
               WHERE b."workout_id" = w."id" AND b."status" = 'BOOKED' AND w."start_time" < now()
                 AND NOT EXISTS (SELECT 1 FROM "visits" v WHERE v."workout_id" = b."workout_id" AND v."client_id" = b."client_id")) AS unmarked
      FROM "workouts" w
      WHERE w."status" <> 'CANCELLED' AND w."start_time" >= ${p.fromInstant} AND w."start_time" < ${p.toInstant}`;
  },

  async summaryCounts(p: Period, asOf: string) {
    const rows = await prisma.$queryRaw<
      Array<{ active_clients: number; new_clients: number; upcoming: number }>
    >(Prisma.sql`
      SELECT
        (SELECT COUNT(DISTINCT cm."client_id") FROM "client_memberships" cm
          WHERE cm."status" IN ('ACTIVE', 'FROZEN') AND cm."start_date" <= ${asOf}::date AND cm."end_date" >= ${asOf}::date)::int AS active_clients,
        (SELECT COUNT(*) FROM "clients" c WHERE c."registered_at" >= ${p.fromInstant} AND c."registered_at" < ${p.toInstant})::int AS new_clients,
        (SELECT COUNT(*) FROM "workouts" w WHERE w."status" = 'SCHEDULED' AND w."start_time" >= now() AND w."start_time" < now() + interval '7 days')::int AS upcoming`);
    return rows[0];
  },

  async orderTotals(p: Period) {
    const rows = await prisma.$queryRaw<
      Array<{
        paid: number;
        failed: number;
        refunded: number;
        revenue: number;
        subtotal: number;
        loyalty: number;
        promo: number;
        items: number;
        buyers: number;
      }>
    >(Prisma.sql`
      SELECT COUNT(*) FILTER (WHERE o."status" = 'PAID')::int AS paid,
             COUNT(*) FILTER (WHERE o."status" = 'FAILED')::int AS failed,
             COUNT(*) FILTER (WHERE o."status" = 'REFUNDED')::int AS refunded,
             COALESCE(SUM(o."total") FILTER (WHERE o."status" = 'PAID'), 0)::float8 AS revenue,
             COALESCE(SUM(o."subtotal") FILTER (WHERE o."status" = 'PAID'), 0)::float8 AS subtotal,
             COALESCE(SUM(o."loyalty_discount") FILTER (WHERE o."status" = 'PAID'), 0)::float8 AS loyalty,
             COALESCE(SUM(o."promo_discount") FILTER (WHERE o."status" = 'PAID'), 0)::float8 AS promo,
             COALESCE((SELECT SUM(i."quantity") FROM "order_items" i JOIN "orders" o2 ON o2."id" = i."order_id"
                        WHERE o2."status" = 'PAID' AND o2."created_at" >= ${p.fromInstant} AND o2."created_at" < ${p.toInstant}), 0)::int AS items,
             COUNT(DISTINCT o."client_id") FILTER (WHERE o."status" = 'PAID')::int AS buyers
      FROM "orders" o
      WHERE o."created_at" >= ${p.fromInstant} AND o."created_at" < ${p.toInstant}`);
    return rows[0];
  },

  orderSeries(p: Period, unit: GroupUnit) {
    return prisma.$queryRaw<
      Array<{ period: string; paid: number; failed: number; revenue: number; discounts: number }>
    >(Prisma.sql`
      SELECT to_char(date_trunc(${unit}, o."created_at" AT TIME ZONE 'Europe/Minsk'), 'YYYY-MM-DD') AS period,
             COUNT(*) FILTER (WHERE o."status" = 'PAID')::int AS paid,
             COUNT(*) FILTER (WHERE o."status" = 'FAILED')::int AS failed,
             COALESCE(SUM(o."total") FILTER (WHERE o."status" = 'PAID'), 0)::float8 AS revenue,
             COALESCE(SUM(o."loyalty_discount" + o."promo_discount") FILTER (WHERE o."status" = 'PAID'), 0)::float8 AS discounts
      FROM "orders" o
      WHERE o."created_at" >= ${p.fromInstant} AND o."created_at" < ${p.toInstant}
      GROUP BY 1 ORDER BY 1`);
  },

  ordersByCurrency(p: Period) {
    return prisma.$queryRaw<
      Array<{ currency: string; orders: number; revenue: number; amount: number }>
    >(Prisma.sql`
      SELECT o."currency"::text AS currency, COUNT(*)::int AS orders,
             SUM(o."total")::float8 AS revenue, SUM(o."total_in_currency")::float8 AS amount
      FROM "orders" o
      WHERE o."status" = 'PAID' AND o."created_at" >= ${p.fromInstant} AND o."created_at" < ${p.toInstant}
      GROUP BY o."currency" ORDER BY revenue DESC`);
  },

  promoUsage(p: Period) {
    return prisma.$queryRaw<
      Array<{ code: string; uses: number; discount: number; revenue: number }>
    >(Prisma.sql`
      SELECT o."promo_code" AS code, COUNT(*)::int AS uses,
             SUM(o."promo_discount")::float8 AS discount, SUM(o."total")::float8 AS revenue
      FROM "orders" o
      WHERE o."status" = 'PAID' AND o."promo_code" IS NOT NULL
        AND o."created_at" >= ${p.fromInstant} AND o."created_at" < ${p.toInstant}
      GROUP BY o."promo_code" ORDER BY uses DESC, code LIMIT 20`);
  },

  topOrderItems(p: Period) {
    return prisma.$queryRaw<Array<{ name: string; quantity: number; revenue: number }>>(Prisma.sql`
      SELECT i."name", SUM(i."quantity")::int AS quantity, SUM(i."line_total")::float8 AS revenue
      FROM "order_items" i JOIN "orders" o ON o."id" = i."order_id"
      WHERE o."status" = 'PAID' AND o."created_at" >= ${p.fromInstant} AND o."created_at" < ${p.toInstant}
      GROUP BY i."name" ORDER BY quantity DESC, revenue DESC LIMIT 10`);
  },

  async cartStats() {
    const rows = await prisma.$queryRaw<
      Array<{ carts: number; units: number; value: number }>
    >(Prisma.sql`
      SELECT COUNT(DISTINCT c."client_id")::int AS carts,
             COALESCE(SUM(c."quantity"), 0)::int AS units,
             COALESCE(SUM(c."quantity" * m."price"), 0)::float8 AS value
      FROM "cart_items" c JOIN "memberships" m ON m."id" = c."membership_id"`);
    const top = await prisma.$queryRaw<Array<{ name: string; units: number }>>(Prisma.sql`
      SELECT m."name", SUM(c."quantity")::int AS units
      FROM "cart_items" c JOIN "memberships" m ON m."id" = c."membership_id"
      GROUP BY m."name" ORDER BY units DESC, m."name" LIMIT 5`);
    return { ...rows[0], top };
  },
};
