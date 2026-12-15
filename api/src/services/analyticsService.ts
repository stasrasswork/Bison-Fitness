import { prisma } from '../config/prisma.js';
import { settingsService } from './settingsService.js';
import { cached, TTL, type CacheStatus } from '../cache/cache.js';
import { dashKey } from '../cache/invalidation.js';
import {
  analyticsRepository as repo,
  type ChurnSort,
  type GroupUnit,
  type TrainerSort,
} from '../repositories/analyticsRepository.js';
import { addDays, minskDayStart, parseDateOnly, toDateOnly } from '../utils/dates.js';
import { toCsv } from '../utils/csv.js';

export interface RangeParams {
  from: string;
  to: string;
}

export interface Analysed<T> {
  data: T;
  cache: CacheStatus;
}

const pct = (num: number, den: number): number =>
  den > 0 ? Math.round((1000 * num) / den) / 10 : 0;
const period = (r: RangeParams) => ({
  fromInstant: minskDayStart(parseDateOnly(r.from)),
  toInstant: minskDayStart(addDays(parseDateOnly(r.to), 1)),
});

async function hallLoadData(r: RangeParams, roomId?: number) {
  const cells = await repo.hallCells(period(r), roomId);
  const rooms = await prisma.room.findMany({
    where: roomId ? { id: roomId } : {},
    orderBy: { name: 'asc' },
  });

  const heat = new Map<
    string,
    { weekday: number; hour: number; bookedSeats: number; totalCapacity: number }
  >();
  const perRoom = new Map<
    number,
    { workoutsCount: number; bookedSeats: number; totalCapacity: number }
  >();
  for (const c of cells) {
    const weekday = ((parseDateOnly(c.day).getUTCDay() + 6) % 7) + 1;
    const hk = `${weekday}:${c.hour}`;
    const h = heat.get(hk) ?? { weekday, hour: c.hour, bookedSeats: 0, totalCapacity: 0 };
    h.bookedSeats += c.booked_seats;
    h.totalCapacity += c.total_capacity;
    heat.set(hk, h);
    const pr = perRoom.get(c.room_id) ?? { workoutsCount: 0, bookedSeats: 0, totalCapacity: 0 };
    pr.workoutsCount += c.workouts;
    pr.bookedSeats += c.booked_seats;
    pr.totalCapacity += c.total_capacity;
    perRoom.set(c.room_id, pr);
  }
  return {
    from: r.from,
    to: r.to,
    heatmap: [...heat.values()]
      .sort((a, b) => a.weekday - b.weekday || a.hour - b.hour)
      .map((h) => ({ ...h, loadPct: pct(h.bookedSeats, h.totalCapacity) })),
    days: cells.map((c) => ({
      day: c.day,
      hour: c.hour,
      roomId: c.room_id,
      bookedSeats: c.booked_seats,
      totalCapacity: c.total_capacity,
      loadPct: pct(c.booked_seats, c.total_capacity),
    })),
    rooms: rooms.map((room) => {
      const a = perRoom.get(room.id) ?? { workoutsCount: 0, bookedSeats: 0, totalCapacity: 0 };
      return {
        roomId: room.id,
        roomName: room.name,
        ...a,
        loadPct: pct(a.bookedSeats, a.totalCapacity),
      };
    }),
  };
}

async function trainerLoadData(r: RangeParams, sort: TrainerSort, order: 'asc' | 'desc') {
  const rows = await repo.trainerLoad(period(r), sort, order);
  return {
    from: r.from,
    to: r.to,
    items: rows.map((t) => ({
      trainerId: t.trainer_id,
      fullName: t.full_name,
      workoutsCount: t.workouts_count,
      hours: t.hours,
      avgFillPct: t.avg_fill_pct,
      uniqueClients: t.unique_clients,
    })),
  };
}

async function churnData(asOf: string, months: number, sort: ChurnSort, order: 'asc' | 'desc') {
  const [items, totalClients, byMonth, noVisit, afterExpiry] = await Promise.all([
    repo.churnList(asOf, sort, order),
    repo.churnBase(asOf),
    repo.churnByMonth(asOf, months),
    settingsService.getInt('churn_days_no_visit'),
    settingsService.getInt('churn_days_after_expiry'),
  ]);
  return {
    asOf,
    thresholds: { noVisitDays: noVisit, afterExpiryDays: afterExpiry },
    totalClients,
    churnedCount: items.length,
    churnRatePct: pct(items.length, totalClients),
    items: items.map((c) => ({
      clientId: c.client_id,
      fullName: c.full_name,
      email: c.email,
      phone: c.phone,
      lastVisitAt: c.last_visit_at ? c.last_visit_at.toISOString() : null,
      daysSinceVisit: c.days_since_visit,
      lastMembershipEnd: c.last_membership_end ? toDateOnly(c.last_membership_end) : null,
      lastMembershipName: c.last_membership_name,
      totalPaid: c.total_paid,
      reason: c.reason,
    })),
    byMonth: byMonth.map((m) => ({
      month: m.month,
      asOf: m.as_of,
      churned: m.churned,
      total: m.total,
      ratePct: pct(m.churned, m.total),
    })),
  };
}

async function salesData(r: RangeParams, unit: GroupUnit) {
  const p = period(r);
  const [totals, series, byMembership, byMethod] = await Promise.all([
    repo.salesTotals(p),
    repo.salesSeries(p, unit),
    repo.salesByMembership(p),
    repo.salesByMethod(p),
  ]);
  const t = totals[0];
  return {
    from: r.from,
    to: r.to,
    totals: {
      revenue: t.revenue,
      paymentsCount: t.payments_count,
      refunded: t.refunded,
      refundedAmount: t.refunded_amount,
    },
    series: series.map((s) => ({ period: s.period, revenue: s.revenue, count: s.count })),
    byMembership: byMembership.map((m) => ({
      membershipId: m.membership_id,
      name: m.name,
      count: m.count,
      revenue: m.revenue,
    })),
    byMethod: byMethod.map((m) => ({ method: m.method, count: m.count, revenue: m.revenue })),
  };
}

async function attendanceData(r: RangeParams, unit: GroupUnit) {
  const p = period(r);
  const [series, byType] = await Promise.all([
    repo.attendanceSeries(p, unit),
    repo.attendanceByType(p),
  ]);
  const sum = (key: 'bookings' | 'attended' | 'missed' | 'unmarked') =>
    series.reduce((acc, s) => acc + s[key], 0);
  const attended = sum('attended');
  const missed = sum('missed');
  return {
    from: r.from,
    to: r.to,
    totals: {
      bookings: sum('bookings'),
      attended,
      missed,
      unmarked: sum('unmarked'),
      attendanceRatePct: pct(attended, attended + missed),
    },
    series: series.map((s) => ({
      period: s.period,
      bookings: s.bookings,
      attended: s.attended,
      missed: s.missed,
    })),
    byType: byType.map((t) => ({
      typeId: t.type_id,
      name: t.name,
      bookings: t.bookings,
      attended: t.attended,
      missed: t.missed,
    })),
  };
}

async function summaryData(r: RangeParams, asOf: string) {
  const p = period(r);
  const [counts, sales, attendance, hall, churn] = await Promise.all([
    repo.summaryCounts(p, asOf),
    repo.salesTotals(p),
    attendanceData(r, 'month'),
    hallLoadData(r),
    Promise.all([repo.churnList(asOf, 'daysSinceVisit', 'desc'), repo.churnBase(asOf)]),
  ]);
  const booked = hall.rooms.reduce((a, x) => a + x.bookedSeats, 0);
  const capacity = hall.rooms.reduce((a, x) => a + x.totalCapacity, 0);
  return {
    from: r.from,
    to: r.to,
    kpi: {
      activeClients: counts.active_clients,
      newClients: counts.new_clients,
      salesCount: sales[0].payments_count,
      revenue: sales[0].revenue,
      bookingsCount: attendance.totals.bookings,
      attendedCount: attendance.totals.attended,
      missedCount: attendance.totals.missed,
      attendanceRatePct: attendance.totals.attendanceRatePct,
      avgHallLoadPct: pct(booked, capacity),
      churnedCount: churn[0].length,
      churnRatePct: pct(churn[0].length, churn[1]),
      upcomingWorkouts: counts.upcoming,
    },
  };
}

async function ordersData(r: RangeParams, unit: GroupUnit) {
  const p = period(r);
  const [t, series, byCurrency, promos, topItems, carts] = await Promise.all([
    repo.orderTotals(p),
    repo.orderSeries(p, unit),
    repo.ordersByCurrency(p),
    repo.promoUsage(p),
    repo.topOrderItems(p),
    repo.cartStats(),
  ]);
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    from: r.from,
    to: r.to,
    totals: {
      paidOrders: t.paid,
      failedOrders: t.failed,
      refundedOrders: t.refunded,
      conversionPct: pct(t.paid + t.refunded, t.paid + t.refunded + t.failed),
      revenue: round(t.revenue),
      subtotal: round(t.subtotal),
      loyaltyDiscount: round(t.loyalty),
      promoDiscount: round(t.promo),
      discountSharePct: pct(t.loyalty + t.promo, t.subtotal),
      avgCheck: t.paid > 0 ? round(t.revenue / t.paid) : 0,
      itemsSold: t.items,
      buyers: t.buyers,
    },
    series: series.map((s) => ({
      period: s.period,
      paid: s.paid,
      failed: s.failed,
      revenue: round(s.revenue),
      discounts: round(s.discounts),
    })),
    byCurrency: byCurrency.map((c) => ({
      currency: c.currency,
      orders: c.orders,
      revenue: round(c.revenue),
      amount: round(c.amount),
    })),
    promoCodes: promos.map((x) => ({
      code: x.code,
      uses: x.uses,
      discount: round(x.discount),
      revenue: round(x.revenue),
    })),
    topItems: topItems.map((x) => ({
      name: x.name,
      quantity: x.quantity,
      revenue: round(x.revenue),
    })),
    carts: {
      openCarts: carts.carts,
      units: carts.units,
      value: round(carts.value),
      top: carts.top,
    },
  };
}

export type OrdersAnalytics = Awaited<ReturnType<typeof ordersData>>;
export type SalesAnalytics = Awaited<ReturnType<typeof salesData>>;
export type AttendanceAnalytics = Awaited<ReturnType<typeof attendanceData>>;
export type HallLoadAnalytics = Awaited<ReturnType<typeof hallLoadData>>;
export type TrainerLoadAnalytics = Awaited<ReturnType<typeof trainerLoadData>>;
export type ChurnAnalytics = Awaited<ReturnType<typeof churnData>>;
export type SummaryAnalytics = Awaited<ReturnType<typeof summaryData>>;

export const analyticsService = {
  orders: (r: RangeParams, unit: GroupUnit) =>
    wrap(dashKey('orders', r.from, r.to, unit), TTL.dashboard, () => ordersData(r, unit)),

  hallLoad: (
    r: RangeParams,
    roomId?: number,
  ): Promise<Analysed<Awaited<ReturnType<typeof hallLoadData>>>> =>
    wrap(dashKey('hall-load', r.from, r.to, roomId), TTL.dashboard, () => hallLoadData(r, roomId)),

  trainerLoad: (r: RangeParams, sort: TrainerSort, order: 'asc' | 'desc') =>
    wrap(dashKey('trainer-load', r.from, r.to, sort, order), TTL.dashboard, () =>
      trainerLoadData(r, sort, order),
    ),

  churn: (asOf: string, months: number, sort: ChurnSort, order: 'asc' | 'desc') =>
    wrap(dashKey('churn', asOf, months, sort, order), TTL.churn, () =>
      churnData(asOf, months, sort, order),
    ),

  sales: (r: RangeParams, unit: GroupUnit) =>
    wrap(dashKey('sales', r.from, r.to, unit), TTL.dashboard, () => salesData(r, unit)),

  attendance: (r: RangeParams, unit: GroupUnit) =>
    wrap(dashKey('attendance', r.from, r.to, unit), TTL.dashboard, () => attendanceData(r, unit)),

  summary: (r: RangeParams, asOf: string) =>
    wrap(dashKey('summary', r.from, r.to, asOf), TTL.dashboard, () => summaryData(r, asOf)),
};

async function wrap<T>(key: string, ttl: number, loader: () => Promise<T>): Promise<Analysed<T>> {
  const { value, status } = await cached(key, ttl, loader);
  return { data: value, cache: status };
}

export const csvBuilders = {
  orders(d: OrdersAnalytics): string {
    return toCsv(
      ['period', 'paidOrders', 'failedOrders', 'revenue', 'discounts'],
      d.series.map((s) => [s.period, s.paid, s.failed, s.revenue, s.discounts]),
    );
  },
  hallLoad(d: Awaited<ReturnType<typeof hallLoadData>>, roomNames: Map<number, string>): string {
    return toCsv(
      ['room', 'day', 'hour', 'bookedSeats', 'totalCapacity', 'loadPct'],
      d.days.map((c) => [
        roomNames.get(c.roomId) ?? c.roomId,
        c.day,
        c.hour,
        c.bookedSeats,
        c.totalCapacity,
        c.loadPct,
      ]),
    );
  },
  trainerLoad(d: Awaited<ReturnType<typeof trainerLoadData>>): string {
    return toCsv(
      ['trainer', 'workoutsCount', 'hours', 'avgFillPct', 'uniqueClients'],
      d.items.map((t) => [t.fullName, t.workoutsCount, t.hours, t.avgFillPct, t.uniqueClients]),
    );
  },
  churn(d: Awaited<ReturnType<typeof churnData>>): string {
    return toCsv(
      [
        'clientId',
        'fullName',
        'email',
        'phone',
        'lastVisitAt',
        'daysSinceVisit',
        'lastMembershipEnd',
        'lastMembershipName',
        'totalPaid',
        'reason',
      ],
      d.items.map((c) => [
        c.clientId,
        c.fullName,
        c.email,
        c.phone,
        c.lastVisitAt,
        c.daysSinceVisit,
        c.lastMembershipEnd,
        c.lastMembershipName,
        c.totalPaid,
        c.reason,
      ]),
    );
  },
  sales(d: Awaited<ReturnType<typeof salesData>>): string {
    return toCsv(
      ['period', 'revenue', 'count'],
      d.series.map((s) => [s.period, s.revenue, s.count]),
    );
  },
  attendance(d: Awaited<ReturnType<typeof attendanceData>>): string {
    return toCsv(
      ['period', 'bookings', 'attended', 'missed'],
      d.series.map((s) => [s.period, s.bookings, s.attended, s.missed]),
    );
  },
};
