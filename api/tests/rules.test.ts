import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bookingService } from '../src/services/bookingService.js';
import { freezeService } from '../src/services/freezeService.js';
import { clientMembershipService } from '../src/services/clientMembershipService.js';
import type { AuthUser } from '../src/types.js';
import {
  baseType,
  freeSeats,
  hoursFromNow,
  makeClient,
  makeMembership,
  makeWorkout,
  otherServiceId,
  prisma,
  dateOnly,
  type TestUser,
} from './helpers.js';

const asClient = (u: TestUser): AuthUser => ({
  id: u.userId,
  role: 'CLIENT',
  clientId: u.clientId,
  trainerId: null,
});
const asAdmin: AuthUser = { id: 1, role: 'ADMIN', clientId: null, trainerId: null };

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return (e as { code?: string }).code ?? String(e);
  }
}

let serviceId: number;
beforeAll(async () => {
  serviceId = (await baseType()).serviceId;
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe('Правила записи (ФТ-7)', () => {
  it('успешная запись занимает место и выбирает абонемент автоматически', async () => {
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, { visitsTotal: 5 });
    const w = await makeWorkout({ capacity: 3 });
    const booking = await bookingService.book({ actor: asClient(c), workoutId: w.id });
    expect(booking.status).toBe('BOOKED');
    expect(booking.clientMembershipId).toBe(cm);
    expect(await freeSeats(w.id)).toBe(2);
  });

  it('без абонемента запись невозможна (NO_ACTIVE_MEMBERSHIP)', async () => {
    const c = await makeClient();
    const w = await makeWorkout();
    expect(await codeOf(bookingService.book({ actor: asClient(c), workoutId: w.id }))).toBe(
      'NO_ACTIVE_MEMBERSHIP',
    );
  });

  it('абонемент не покрывает услугу занятия (MEMBERSHIP_NOT_COVERED)', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, await otherServiceId(serviceId));
    const w = await makeWorkout();
    expect(await codeOf(bookingService.book({ actor: asClient(c), workoutId: w.id }))).toBe(
      'MEMBERSHIP_NOT_COVERED',
    );
  });

  it('замороженный абонемент блокирует запись (MEMBERSHIP_FROZEN)', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId, { status: 'FROZEN' });
    const w = await makeWorkout();
    expect(await codeOf(bookingService.book({ actor: asClient(c), workoutId: w.id }))).toBe(
      'MEMBERSHIP_FROZEN',
    );
  });

  it('занятие вне срока действия абонемента (MEMBERSHIP_NOT_COVERED)', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId, { endOffsetDays: 1 });
    const w = await makeWorkout({ startInHours: 24 * 10 });
    expect(await codeOf(bookingService.book({ actor: asClient(c), workoutId: w.id }))).toBe(
      'MEMBERSHIP_NOT_COVERED',
    );
  });

  it('истёкший абонемент (MEMBERSHIP_NOT_ACTIVE)', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId, {
      status: 'EXPIRED',
      startOffsetDays: -40,
      endOffsetDays: -10,
    });
    const w = await makeWorkout();
    expect(await codeOf(bookingService.book({ actor: asClient(c), workoutId: w.id }))).toBe(
      'MEMBERSHIP_NOT_ACTIVE',
    );
  });

  it('остаток посещений учитывает активные записи (NO_VISITS_LEFT)', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId, { visitsTotal: 1 });
    const w1 = await makeWorkout({ startInHours: 30 });
    const w2 = await makeWorkout({ startInHours: 70 });
    await bookingService.book({ actor: asClient(c), workoutId: w1.id });
    expect(await codeOf(bookingService.book({ actor: asClient(c), workoutId: w2.id }))).toBe(
      'NO_VISITS_LEFT',
    );
  });

  it('пересечение по времени у клиента (BOOKING_TIME_CONFLICT)', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId);
    const w1 = await makeWorkout({ startInHours: 40 });
    const w2 = await makeWorkout({ startInHours: 40.5 });
    await bookingService.book({ actor: asClient(c), workoutId: w1.id });
    expect(await codeOf(bookingService.book({ actor: asClient(c), workoutId: w2.id }))).toBe(
      'BOOKING_TIME_CONFLICT',
    );
  });

  it('дубль записи (ALREADY_BOOKED), прошедшее и отменённое занятие', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId);
    const w = await makeWorkout();
    await bookingService.book({ actor: asClient(c), workoutId: w.id });
    expect(await codeOf(bookingService.book({ actor: asClient(c), workoutId: w.id }))).toBe(
      'ALREADY_BOOKED',
    );
    const past = await makeWorkout({ startInHours: -5 });
    expect(await codeOf(bookingService.book({ actor: asClient(c), workoutId: past.id }))).toBe(
      'WORKOUT_IN_PAST',
    );
    const cancelled = await makeWorkout({ startInHours: 100 });
    await prisma.workout.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED' } });
    expect(await codeOf(bookingService.book({ actor: asClient(c), workoutId: cancelled.id }))).toBe(
      'WORKOUT_NOT_BOOKABLE',
    );
  });

  it('клиент не может записать другого, администратор может от имени клиента', async () => {
    const a = await makeClient();
    const b = await makeClient();
    await makeMembership(b.clientId!, serviceId);
    const w = await makeWorkout();
    expect(
      await codeOf(
        bookingService.book({ actor: asClient(a), workoutId: w.id, clientId: b.clientId! }),
      ),
    ).toBe('FORBIDDEN');
    const booking = await bookingService.book({
      actor: asAdmin,
      workoutId: w.id,
      clientId: b.clientId!,
    });
    expect(booking.clientId).toBe(b.clientId);
  });
});

describe('Правило отмены (ФТ-8, 2 часа)', () => {
  it('клиент отменяет не позднее чем за 2 часа, место освобождается', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId);
    const w = await makeWorkout({ startInHours: 3 });
    const b = await bookingService.book({ actor: asClient(c), workoutId: w.id });
    expect(await freeSeats(w.id)).toBe(w.capacity - 1);
    const cancelled = await bookingService.cancel(asClient(c), b.id);
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.cancelledAt).not.toBeNull();
    expect(await freeSeats(w.id)).toBe(w.capacity);
  });

  it('позднее чем за 2 часа клиент не может отменить (CANCEL_TOO_LATE), администратор может', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId);
    const w = await makeWorkout({ startInHours: 1.5 });
    const b = await bookingService.book({ actor: asClient(c), workoutId: w.id });
    expect(await codeOf(bookingService.cancel(asClient(c), b.id))).toBe('CANCEL_TOO_LATE');
    expect((await bookingService.cancel(asAdmin, b.id)).status).toBe('CANCELLED');
    expect(await codeOf(bookingService.cancel(asAdmin, b.id))).toBe('ALREADY_CANCELLED');
  });

  it('порог отмены берётся из settings', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId);
    const w = await makeWorkout({ startInHours: 3 });
    const b = await bookingService.book({ actor: asClient(c), workoutId: w.id });
    await prisma.setting.update({ where: { key: 'cancel_min_hours' }, data: { value: '5' } });
    try {
      expect(await codeOf(bookingService.cancel(asClient(c), b.id))).toBe('CANCEL_TOO_LATE');
    } finally {
      await prisma.setting.update({ where: { key: 'cancel_min_hours' }, data: { value: '2' } });
    }
  });
});

describe('Заморозка (ФТ-11)', () => {
  it('заморозка продлевает end_date на число дней и переводит абонемент в FROZEN', async () => {
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, { endOffsetDays: 20 });
    const before = await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } });
    const freeze = await freezeService.create(asClient(c), cm, 10);
    expect(freeze.days).toBe(10);
    const after = await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } });
    expect(after.status).toBe('FROZEN');
    expect(dateOnly(after.endDate)).toBe(
      dateOnly(new Date(before.endDate.getTime() + 10 * 86_400_000)),
    );
  });

  it('лимиты: длиннее 30 дней и третья заморозка за год', async () => {
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, { endOffsetDays: 200 });
    expect(await codeOf(freezeService.create(asClient(c), cm, 31))).toBe('FREEZE_TOO_LONG');
    for (let i = 0; i < 2; i += 1) {
      const f = await freezeService.create(asClient(c), cm, 3);
      await freezeService.cancel(asClient(c), f.id);
      await prisma.freeze.update({ where: { id: f.id }, data: { status: 'COMPLETED' } });
    }
    expect(await codeOf(freezeService.create(asClient(c), cm, 3))).toBe('FREEZE_LIMIT_PER_YEAR');
  });

  it('досрочная разморозка возвращает неиспользованные дни, повторная отмена запрещена', async () => {
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, { endOffsetDays: 20 });
    const before = await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } });
    const f = await freezeService.create(asClient(c), cm, 10);
    await freezeService.cancel(asClient(c), f.id);
    const after = await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } });
    expect(after.status).toBe('ACTIVE');
    expect(dateOnly(after.endDate)).toBe(dateOnly(before.endDate));
    expect(await codeOf(freezeService.cancel(asClient(c), f.id))).toBe('ALREADY_CANCELLED');
  });

  it('при заморозке активные записи на период отменяются, запись в период заморозки запрещена', async () => {
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, { endOffsetDays: 40 });
    const w = await makeWorkout({ startInHours: 30 });
    const booking = await bookingService.book({ actor: asClient(c), workoutId: w.id });
    await freezeService.create(asClient(c), cm, 10);
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(row.status).toBe('CANCELLED');
    const w2 = await makeWorkout({ startInHours: 60 });
    expect(await codeOf(bookingService.book({ actor: asClient(c), workoutId: w2.id }))).toBe(
      'MEMBERSHIP_FROZEN',
    );
  });
});

describe('Оформление и продление (ФТ-6)', () => {
  it('продление создаёт новую запись, начало после окончания текущей, платёж RENEWAL', async () => {
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, { endOffsetDays: 10 });
    const current = await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } });
    const res = await clientMembershipService.purchase({
      clientId: c.clientId!,
      membershipId: current.membershipId,
      renewOfId: cm,
      pay: { method: 'CARD_DEMO', simulate: 'success' },
    });
    expect(res.clientMembership.startDate).toBe(
      dateOnly(new Date(current.endDate.getTime() + 86_400_000)),
    );
    expect(res.clientMembership.id).not.toBe(cm);
    expect(res.payment.purpose).toBe('RENEWAL');
    expect(res.payment.status).toBe('PAID');
    expect(await prisma.clientMembership.count({ where: { clientId: c.clientId! } })).toBe(2);
  });

  it('продление истёкшего абонемента начинается сегодня', async () => {
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, {
      status: 'EXPIRED',
      startOffsetDays: -60,
      endOffsetDays: -30,
    });
    const plan = (await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } }))
      .membershipId;
    const res = await clientMembershipService.purchase({
      clientId: c.clientId!,
      membershipId: plan,
      renewOfId: cm,
      pay: { method: 'CASH', amount: 99 },
    });
    expect(res.clientMembership.startDate).toBe(dateOnly(new Date()));
    expect(res.payment.amount).toBe('99.00');
  });

  it('неуспешная демо-оплата не создаёт абонемент, но сохраняет платёж FAILED', async () => {
    const c = await makeClient();
    const plan = await prisma.membership.findFirstOrThrow({ where: { isActive: true } });
    expect(
      await codeOf(
        clientMembershipService.purchase({
          clientId: c.clientId!,
          membershipId: plan.id,
          pay: { method: 'CARD_DEMO', simulate: 'fail' },
        }),
      ),
    ).toBe('PAYMENT_FAILED');
    expect(await prisma.clientMembership.count({ where: { clientId: c.clientId! } })).toBe(0);
    expect(
      (await prisma.payment.findMany({ where: { clientId: c.clientId! } })).map((p) => p.status),
    ).toEqual(['FAILED']);
  });
});

describe('Признак оттока (churn_reason)', () => {
  async function reason(clientId: number): Promise<string | null> {
    const rows = await prisma.$queryRaw<
      Array<{ r: string | null }>
    >`SELECT churn_reason(${clientId}::int, current_date) AS r`;
    return rows[0].r;
  }

  it('клиент без абонементов и клиент с действующим свежим абонементом - не отток', async () => {
    const none = await makeClient();
    expect(await reason(none.clientId!)).toBeNull();
    const fresh = await makeClient();
    await makeMembership(fresh.clientId!, serviceId, { startOffsetDays: -5, endOffsetDays: 25 });
    expect(await reason(fresh.clientId!)).toBeNull();
  });

  it('NO_VISITS: действующий абонемент, 30 дней без посещений', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId, { startOffsetDays: -45, endOffsetDays: 200 });
    expect(await reason(c.clientId!)).toBe('NO_VISITS');
  });

  it('MEMBERSHIP_EXPIRED и граница 14 дней', async () => {
    const c13 = await makeClient();
    await makeMembership(c13.clientId!, serviceId, {
      status: 'EXPIRED',
      startOffsetDays: -20,
      endOffsetDays: -13,
    });
    expect(await reason(c13.clientId!)).toBeNull();
    const c14 = await makeClient();
    await makeMembership(c14.clientId!, serviceId, {
      status: 'EXPIRED',
      startOffsetDays: -20,
      endOffsetDays: -14,
    });
    expect(await reason(c14.clientId!)).toBe('MEMBERSHIP_EXPIRED');
  });

  it('BOTH: абонемент закончился давно и посещений нет', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId, {
      status: 'EXPIRED',
      startOffsetDays: -90,
      endOffsetDays: -60,
    });
    expect(await reason(c.clientId!)).toBe('BOTH');
  });

  it('заморозка не считается оттоком', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId, {
      status: 'FROZEN',
      startOffsetDays: -60,
      endOffsetDays: 20,
    });
    expect(await reason(c.clientId!)).toBeNull();
  });
});
