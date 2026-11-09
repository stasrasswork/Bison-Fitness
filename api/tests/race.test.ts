import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  api,
  baseType,
  bearer,
  closeRedis,
  flushRedis,
  freeSeats,
  makeClient,
  makeMembership,
  makeWorkout,
  prisma,
  startRedis,
} from './helpers.js';

let serviceId: number;
beforeAll(async () => {
  await startRedis();
  await flushRedis();
  serviceId = (await baseType()).serviceId;
});
afterAll(async () => {
  await closeRedis();
});

describe('Гонка за последнее место (НФТ-5)', () => {
  it('20 параллельных записей разных клиентов на единственное место: ровно 1 успех, остальные 409', async () => {
    const w = await makeWorkout({ capacity: 1 });
    const clients = await Promise.all(Array.from({ length: 20 }, () => makeClient()));
    await Promise.all(clients.map((c) => makeMembership(c.clientId!, serviceId)));

    const responses = await Promise.all(
      clients.map((c) => api().post('/api/bookings').set(bearer(c)).send({ workoutId: w.id })),
    );
    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(19);
    expect(statuses.filter((s) => s !== 201 && s !== 409)).toHaveLength(0);
    const codes = new Set(responses.filter((r) => r.status === 409).map((r) => r.body.error.code));
    expect([...codes].every((c) => ['NO_FREE_SEATS', 'CONFLICT'].includes(c as string))).toBe(true);

    expect(await prisma.booking.count({ where: { workoutId: w.id, status: 'BOOKED' } })).toBe(1);
    expect(await freeSeats(w.id)).toBe(0);
  });

  it('15 параллельных записей на 3 места: занято ровно 3', async () => {
    const w = await makeWorkout({ capacity: 3 });
    const clients = await Promise.all(Array.from({ length: 15 }, () => makeClient()));
    await Promise.all(clients.map((c) => makeMembership(c.clientId!, serviceId)));
    const responses = await Promise.all(
      clients.map((c) => api().post('/api/bookings').set(bearer(c)).send({ workoutId: w.id })),
    );
    expect(responses.filter((r) => r.status === 201)).toHaveLength(3);
    expect(await prisma.booking.count({ where: { workoutId: w.id, status: 'BOOKED' } })).toBe(3);
  });

  it('параллельные дубли одного клиента на одно занятие: одна запись', async () => {
    const w = await makeWorkout({ capacity: 5 });
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId);
    const responses = await Promise.all(
      Array.from({ length: 8 }, () =>
        api().post('/api/bookings').set(bearer(c)).send({ workoutId: w.id }),
      ),
    );
    expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
    expect(
      await prisma.booking.count({
        where: { workoutId: w.id, clientId: c.clientId!, status: 'BOOKED' },
      }),
    ).toBe(1);
  });

  it('параллельные записи одного клиента на разные занятия с одним посещением: не больше одной', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId, { visitsTotal: 1 });
    const workouts = await Promise.all(
      [30, 60, 90, 120].map((h) => makeWorkout({ startInHours: h })),
    );
    const responses = await Promise.all(
      workouts.map((w) => api().post('/api/bookings').set(bearer(c)).send({ workoutId: w.id })),
    );
    expect(responses.filter((r) => r.status === 201).length).toBe(1);
  });
});
