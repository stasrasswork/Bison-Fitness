import { afterAll, describe, expect, it } from 'vitest';
import {
  baseType,
  freeSeats,
  makeClient,
  makeMembership,
  makeTrainer,
  makeWorkout,
  prisma,
} from './helpers.js';

afterAll(async () => {
  await prisma.$disconnect();
});

async function dbError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'OK';
  } catch (e) {
    const err = e as Error & { code?: string; meta?: { message?: string } };
    const text =
      err.message.slice(
        err.message.indexOf('Error occurred') >= 0 ? err.message.indexOf('Error occurred') : 0,
      ) + (err.meta?.message ?? '');
    const m = /code: "(\w+)", message: "([^"]+)"/.exec(text);
    return m ? `${m[1]}:${m[2]}` : `${err.code ?? ''}:${text.slice(0, 200)}`;
  }
}

describe('Тесты БД: триггеры', () => {
  it('trg_bookings_check_seats: запись на заполненное занятие отклоняется NO_FREE_SEATS', async () => {
    const { serviceId } = await baseType();
    const w = await makeWorkout({ capacity: 1 });
    const a = await makeClient();
    const b = await makeClient();
    const cmA = await makeMembership(a.clientId!, serviceId);
    const cmB = await makeMembership(b.clientId!, serviceId);
    await prisma.booking.create({
      data: { clientId: a.clientId!, workoutId: w.id, clientMembershipId: cmA },
    });
    expect(
      await dbError(
        prisma.booking.create({
          data: { clientId: b.clientId!, workoutId: w.id, clientMembershipId: cmB },
        }),
      ),
    ).toBe('P0001:NO_FREE_SEATS');
    expect(await freeSeats(w.id)).toBe(0);
  });

  it('trg_bookings_check_seats: абонемент другого клиента и отменённое занятие', async () => {
    const { serviceId } = await baseType();
    const a = await makeClient();
    const b = await makeClient();
    const cmA = await makeMembership(a.clientId!, serviceId);
    const w = await makeWorkout();
    expect(
      await dbError(
        prisma.booking.create({
          data: { clientId: b.clientId!, workoutId: w.id, clientMembershipId: cmA },
        }),
      ),
    ).toBe('P0001:MEMBERSHIP_CLIENT_MISMATCH');
    const cancelled = await makeWorkout();
    await prisma.workout.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED' } });
    expect(
      await dbError(
        prisma.booking.create({
          data: { clientId: a.clientId!, workoutId: cancelled.id, clientMembershipId: cmA },
        }),
      ),
    ).toBe('P0001:WORKOUT_NOT_BOOKABLE');
  });

  it('частичный UNIQUE: вторая активная запись клиента на занятие запрещена, после отмены можно', async () => {
    const { serviceId } = await baseType();
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId);
    const w = await makeWorkout();
    const first = await prisma.booking.create({
      data: { clientId: c.clientId!, workoutId: w.id, clientMembershipId: cm },
    });
    expect(
      await dbError(
        prisma.booking.create({
          data: { clientId: c.clientId!, workoutId: w.id, clientMembershipId: cm },
        }),
      ),
    ).toMatch(/^P2002/);
    await prisma.booking.update({ where: { id: first.id }, data: { status: 'CANCELLED' } });
    await prisma.booking.create({
      data: { clientId: c.clientId!, workoutId: w.id, clientMembershipId: cm },
    });
  });

  it('trg_workouts_cancel_bookings: отмена занятия отменяет активные записи', async () => {
    const { serviceId } = await baseType();
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId);
    const w = await makeWorkout();
    await prisma.booking.create({
      data: { clientId: c.clientId!, workoutId: w.id, clientMembershipId: cm },
    });
    await prisma.workout.update({ where: { id: w.id }, data: { status: 'CANCELLED' } });
    expect((await prisma.booking.findFirstOrThrow({ where: { workoutId: w.id } })).status).toBe(
      'CANCELLED',
    );
  });

  it('trg_workouts_check_capacity: вместимость занятия не больше зала и не меньше числа записанных', async () => {
    const { serviceId } = await baseType();
    const w = await makeWorkout({ capacity: 3 });
    expect(
      await dbError(prisma.workout.update({ where: { id: w.id }, data: { capacity: 4 } })),
    ).toBe('P0001:CAPACITY_EXCEEDS_ROOM');
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId);
    const d = await makeClient();
    const cmD = await makeMembership(d.clientId!, serviceId);
    await prisma.booking.create({
      data: { clientId: c.clientId!, workoutId: w.id, clientMembershipId: cm },
    });
    await prisma.booking.create({
      data: { clientId: d.clientId!, workoutId: w.id, clientMembershipId: cmD },
    });
    expect(
      await dbError(prisma.workout.update({ where: { id: w.id }, data: { capacity: 1 } })),
    ).toBe('P0001:CAPACITY_BELOW_BOOKED');
  });

  it('trg_visits_apply_usage: ATTENDED списывает посещение, MISSED и удаление возвращают, исчерпание -> EXPIRED', async () => {
    const { serviceId } = await baseType();
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, { visitsTotal: 1 });
    const w = await makeWorkout({ startInHours: -3 });
    const b = await prisma.booking.create({
      data: { clientId: c.clientId!, workoutId: w.id, clientMembershipId: cm },
    });
    const v = await prisma.visit.create({
      data: {
        clientId: c.clientId!,
        workoutId: w.id,
        bookingId: b.id,
        clientMembershipId: cm,
        status: 'ATTENDED',
      },
    });
    let row = await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } });
    expect([row.visitsUsed, row.status]).toEqual([1, 'EXPIRED']);
    await prisma.visit.update({ where: { id: v.id }, data: { status: 'MISSED' } });
    row = await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } });
    expect([row.visitsUsed, row.status]).toEqual([0, 'ACTIVE']);
    await prisma.visit.update({ where: { id: v.id }, data: { status: 'ATTENDED' } });
    await prisma.visit.delete({ where: { id: v.id } });
    expect(
      (await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } })).visitsUsed,
    ).toBe(0);
  });

  it('trg_client_memberships_status: visits_used не может превысить visits_total', async () => {
    const { serviceId } = await baseType();
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, { visitsTotal: 2 });
    expect(
      await dbError(prisma.clientMembership.update({ where: { id: cm }, data: { visitsUsed: 3 } })),
    ).toBe('P0001:NO_VISITS_LEFT');
  });

  it('триггеры заморозки: end_date сдвигается, лимиты 30 дней и 2 в год, отмена возвращает дни', async () => {
    const { serviceId } = await baseType();
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, { endOffsetDays: 50 });
    const before = await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } });
    const day = 86_400_000;
    const today = new Date(Math.floor(Date.now() / day) * day);
    const mk = (days: number) => ({
      clientMembershipId: cm,
      startDate: today,
      endDate: new Date(today.getTime() + (days - 1) * day),
      days,
    });
    expect(await dbError(prisma.freeze.create({ data: mk(31) }))).toBe('P0001:FREEZE_TOO_LONG');
    const f = await prisma.freeze.create({ data: mk(10) });
    const frozen = await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } });
    expect(frozen.status).toBe('FROZEN');
    expect(frozen.endDate.getTime() - before.endDate.getTime()).toBe(10 * day);
    expect(await dbError(prisma.freeze.create({ data: mk(5) }))).toBe(
      'P0001:MEMBERSHIP_NOT_ACTIVE',
    );
    await prisma.freeze.update({ where: { id: f.id }, data: { status: 'COMPLETED' } });
    expect((await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } })).status).toBe(
      'ACTIVE',
    );
    await prisma.freeze.create({ data: mk(2) });
    await prisma.freeze.updateMany({
      where: { clientMembershipId: cm, status: 'ACTIVE' },
      data: { status: 'COMPLETED' },
    });
    expect(await dbError(prisma.freeze.create({ data: mk(2) }))).toBe(
      'P0001:FREEZE_LIMIT_PER_YEAR',
    );
  });

  it('expire_memberships(): истёкшие абонементы и заморозки переводятся пакетно', async () => {
    const { serviceId } = await baseType();
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, {
      startOffsetDays: -40,
      endOffsetDays: -2,
    });
    const before = await prisma.$queryRaw<
      Array<{ n: number }>
    >`SELECT expire_memberships()::int AS n`;
    expect(before[0].n).toBeGreaterThanOrEqual(1);
    expect((await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } })).status).toBe(
      'EXPIRED',
    );
  });
});

describe('Тесты БД: CHECK и EXCLUDE', () => {
  it('CHECK: окончание после начала, положительная вместимость, неотрицательная цена', async () => {
    const w = await makeWorkout();
    expect(
      await dbError(
        prisma.workout.update({
          where: { id: w.id },
          data: { endTime: new Date(w.startTime.getTime() - 1000) },
        }),
      ),
    ).toMatch(/23514|chk_workouts_time_order/);
    expect(
      await dbError(prisma.room.create({ data: { name: `r${Date.now()}`, capacity: 0 } })),
    ).toMatch(/23514|chk_rooms_capacity_positive/);
    expect(
      await dbError(
        prisma.membership.create({ data: { name: `m${Date.now()}`, price: -1, durationDays: 10 } }),
      ),
    ).toMatch(/23514|chk_memberships_price_nonneg/);
    expect(
      await dbError(
        prisma.membership.create({ data: { name: `m2${Date.now()}`, price: 1, durationDays: 0 } }),
      ),
    ).toMatch(/23514|chk_memberships_duration_positive/);
  });

  it('EXCLUDE: пересечение занятий в зале и у тренера запрещено, смежные интервалы допустимы', async () => {
    const w = await makeWorkout({ startInHours: 200 });
    const { typeId } = await baseType();
    const otherTrainer = await makeTrainer();
    const otherRoom = await prisma.room.create({
      data: { name: `Зал ${Date.now()}`, capacity: 5 },
    });
    const overlap = (offsetMin: number) => ({
      startTime: new Date(w.startTime.getTime() + offsetMin * 60_000),
      endTime: new Date(w.endTime.getTime() + offsetMin * 60_000),
    });
    expect(
      await dbError(
        prisma.workout.create({
          data: {
            typeId,
            roomId: w.roomId,
            trainerId: otherTrainer.trainerId!,
            capacity: 5,
            ...overlap(30),
          },
        }),
      ),
    ).toMatch(/23P01|excl_workouts_room_overlap/);
    expect(
      await dbError(
        prisma.workout.create({
          data: {
            typeId,
            roomId: otherRoom.id,
            trainerId: w.trainerId,
            capacity: 5,
            ...overlap(30),
          },
        }),
      ),
    ).toMatch(/23P01|excl_workouts_trainer_overlap/);
    expect(
      await dbError(
        prisma.workout.create({
          data: {
            typeId,
            roomId: w.roomId,
            trainerId: otherTrainer.trainerId!,
            capacity: 5,
            ...overlap(60),
          },
        }),
      ),
    ).toBe('OK');
    await prisma.workout.update({ where: { id: w.id }, data: { status: 'CANCELLED' } });
    expect(
      await dbError(
        prisma.workout.create({
          data: { typeId, roomId: w.roomId, trainerId: w.trainerId, capacity: 5, ...overlap(0) },
        }),
      ),
    ).toBe('OK');
  });
});

describe('Тесты БД: представления и функции', () => {
  it('v_workout_free_seats совпадает с ручным подсчётом, отменённые записи не занимают места', async () => {
    const { serviceId } = await baseType();
    const w = await makeWorkout({ capacity: 4 });
    const cs = await Promise.all([makeClient(), makeClient(), makeClient()]);
    const bookings = [];
    for (const c of cs) {
      const cm = await makeMembership(c.clientId!, serviceId);
      bookings.push(
        await prisma.booking.create({
          data: { clientId: c.clientId!, workoutId: w.id, clientMembershipId: cm },
        }),
      );
    }
    await prisma.booking.update({ where: { id: bookings[0].id }, data: { status: 'CANCELLED' } });
    const rows = await prisma.$queryRaw<
      Array<{ capacity: number; booked: number; free: number }>
    >`SELECT capacity, booked, free FROM v_workout_free_seats WHERE workout_id = ${w.id}`;
    expect(rows[0]).toEqual({ capacity: 4, booked: 2, free: 2 });
  });

  it('v_hall_load и v_trainer_load согласованы с данными занятий', async () => {
    const w = await makeWorkout({ capacity: 5, startInHours: 24 * 20 });
    const hall = await prisma.$queryRaw<
      Array<{ total_capacity: number; booked_seats: number; load_pct: number | null }>
    >`
      SELECT total_capacity, booked_seats, load_pct FROM v_hall_load WHERE room_id = ${w.roomId}`;
    expect(hall).toHaveLength(1);
    expect(hall[0].total_capacity).toBe(5);
    expect(hall[0].booked_seats).toBe(0);
    const tl = await prisma.$queryRaw<
      Array<{ workouts_count: number; hours: number }>
    >`SELECT workouts_count, hours::float8 AS hours FROM v_trainer_load WHERE trainer_id = ${w.trainerId}`;
    expect(tl[0]).toEqual({ workouts_count: 1, hours: 1 });
  });

  it('v_client_last_visit и churn_clients(): сидовый клиент в оттоке, клиент без посещений имеет NULL', async () => {
    const c = await makeClient();
    const last = await prisma.$queryRaw<
      Array<{ last_visit_at: Date | null }>
    >`SELECT last_visit_at FROM v_client_last_visit WHERE client_id = ${c.clientId}`;
    expect(last[0].last_visit_at).toBeNull();
    const seeded = await prisma.$queryRaw<Array<{ reason: string }>>`
      SELECT cc.reason FROM churn_clients(current_date) cc JOIN clients cl ON cl.id = cc.client_id JOIN users u ON u.id = cl.user_id WHERE u.email = 'client01@bison.fit'`;
    expect(seeded[0].reason).toBe('NO_VISITS');
    const flag = await prisma.$queryRaw<
      Array<{ f: boolean }>
    >`SELECT is_churned(${c.clientId}::int) AS f`;
    expect(flag[0].f).toBe(false);
  });
});
