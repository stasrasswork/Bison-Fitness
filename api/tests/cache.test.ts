import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  admin,
  api,
  baseType,
  bearer,
  closeRedis,
  flushRedis,
  makeClient,
  makeMembership,
  makeWorkout,
  prisma,
  startRedis,
  type TestUser,
} from './helpers.js';
import { getRedis, initRedis, redisStatus } from '../src/cache/redis.js';
import { env } from '../src/config/env.js';
import { cached } from '../src/cache/cache.js';
import { weekLabelOf } from '../src/cache/invalidation.js';
import { minskDateOf, toDateOnly } from '../src/utils/dates.js';

let adminU: TestUser;
let serviceId: number;

beforeAll(async () => {
  await startRedis();
  adminU = await admin();
  serviceId = (await baseType()).serviceId;
});
afterAll(async () => {
  await closeRedis();
});

// The API reads «week» as a Minsk calendar date: a UTC date would fall into another ISO week
// for workouts that start between 21:00 and 24:00 UTC.
const weekQuery = (w: { startTime: Date; trainerId: number }) =>
  `/api/workouts?week=${toDateOnly(minskDateOf(w.startTime))}&trainerId=${w.trainerId}`;

describe('Кэш Redis (этап D)', () => {
  it('первый запрос расписания MISS, повторный HIT, ключ соответствует контракту', async () => {
    await flushRedis();
    const w = await makeWorkout({ startInHours: 24 * 4 });
    const first = await api().get(weekQuery(w));
    expect(first.headers['x-cache']).toBe('MISS');
    const second = await api().get(weekQuery(w));
    expect(second.headers['x-cache']).toBe('HIT');
    expect(second.body.items).toEqual(first.body.items);
    const keys = await getRedis()!.keys('schedule:week:*');
    expect(keys).toContain(`schedule:week:${weekLabelOf(w.startTime)}:all:all:${w.trainerId}`);
    const ttl = await getRedis()!.ttl(
      `schedule:week:${weekLabelOf(w.startTime)}:all:all:${w.trainerId}`,
    );
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(99);
  });

  it('запись на занятие сбрасывает кэш недели: места обновляются сразу', async () => {
    const w = await makeWorkout({ startInHours: 24 * 4, capacity: 3 });
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId);
    await api().get(weekQuery(w));
    expect((await api().get(weekQuery(w))).headers['x-cache']).toBe('HIT');
    const booked = await api().post('/api/bookings').set(bearer(c)).send({ workoutId: w.id });
    expect(booked.status).toBe(201);
    const after = await api().get(weekQuery(w));
    expect(after.headers['x-cache']).toBe('MISS');
    expect(after.body.items[0]).toMatchObject({ booked: 1, free: 2 });
    await api().get(weekQuery(w));
    await api().post(`/api/bookings/${booked.body.id}/cancel`).set(bearer(c));
    const afterCancel = await api().get(weekQuery(w));
    expect(afterCancel.headers['x-cache']).toBe('MISS');
    expect(afterCancel.body.items[0].free).toBe(3);
  });

  it('создание, изменение и отмена занятия сбрасывают кэш недели', async () => {
    const w = await makeWorkout({ startInHours: 24 * 5 });
    await api().get(weekQuery(w));
    expect((await api().get(weekQuery(w))).headers['x-cache']).toBe('HIT');
    const upd = await api()
      .patch(`/api/workouts/${w.id}`)
      .set(bearer(adminU))
      .send({ capacity: 4 });
    expect(upd.status).toBe(200);
    const changed = await api().get(weekQuery(w));
    expect(changed.headers['x-cache']).toBe('MISS');
    expect(changed.body.items[0].capacity).toBe(4);
    await api().get(weekQuery(w));
    await api().post(`/api/workouts/${w.id}/cancel`).set(bearer(adminU));
    const cancelled = await api().get(weekQuery(w));
    expect(cancelled.headers['x-cache']).toBe('MISS');
    expect(cancelled.body.items[0].status).toBe('CANCELLED');
  });

  it('дашборды кэшируются (HIT) и сбрасываются платежом; отток имеет TTL около часа', async () => {
    await flushRedis();
    const url = '/api/analytics/sales?from=2026-01-01&to=2026-12-31';
    expect((await api().get(url).set(bearer(adminU))).headers['x-cache']).toBe('MISS');
    expect((await api().get(url).set(bearer(adminU))).headers['x-cache']).toBe('HIT');
    const c = await makeClient();
    await api()
      .post('/api/payments')
      .set(bearer(adminU))
      .send({ clientId: c.clientId, amount: 10, method: 'CASH' });
    expect((await api().get(url).set(bearer(adminU))).headers['x-cache']).toBe('MISS');

    await api().get('/api/analytics/churn').set(bearer(adminU));
    const churnKey = (await getRedis()!.keys('dash:churn:*'))[0];
    const ttl = await getRedis()!.ttl(churnKey);
    expect(ttl).toBeGreaterThan(3500);
    expect(ttl).toBeLessThanOrEqual(3600 * 1.1);
    const dashTtl = await getRedis()!.ttl((await getRedis()!.keys('dash:sales:*'))[0]);
    expect(dashTtl).toBeLessThanOrEqual(660);
  });

  it('отметка посещения сбрасывает дашборды', async () => {
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, { visitsTotal: 3 });
    const w = await makeWorkout({ startInHours: -2 });
    await prisma.booking.create({
      data: { clientId: c.clientId!, workoutId: w.id, clientMembershipId: cm },
    });
    const url = '/api/analytics/attendance';
    await api().get(url).set(bearer(adminU));
    expect((await api().get(url).set(bearer(adminU))).headers['x-cache']).toBe('HIT');
    await api()
      .put(`/api/workouts/${w.id}/visits/${c.clientId}`)
      .set(bearer(adminU))
      .send({ status: 'ATTENDED' });
    expect((await api().get(url).set(bearer(adminU))).headers['x-cache']).toBe('MISS');
  });

  it('свободные места при записи берутся из БД, а не из устаревшего кэша', async () => {
    const w = await makeWorkout({ startInHours: 24 * 4, capacity: 1 });
    await api().get(weekQuery(w));
    const cached1 = await api().get(weekQuery(w));
    expect(cached1.headers['x-cache']).toBe('HIT');
    expect(cached1.body.items[0].free).toBe(1);

    const filler = await makeClient();
    const fillerCm = await makeMembership(filler.clientId!, serviceId);
    await prisma.booking.create({
      data: { clientId: filler.clientId!, workoutId: w.id, clientMembershipId: fillerCm },
    });
    const stale = await api().get(weekQuery(w));
    expect(stale.headers['x-cache']).toBe('HIT');
    expect(stale.body.items[0].free).toBe(1);

    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId);
    const res = await api().post('/api/bookings').set(bearer(c)).send({ workoutId: w.id });
    expect([res.status, res.body.error.code]).toEqual([409, 'NO_FREE_SEATS']);
    expect((await api().get(`/api/workouts/${w.id}`)).body.free).toBe(0);
  });

  it('защита от stampede: 12 параллельных запросов одного ключа вызывают загрузку один раз', async () => {
    await flushRedis();
    let loads = 0;
    const loader = async () => {
      loads += 1;
      await new Promise((r) => setTimeout(r, 300));
      return { ok: true };
    };
    const results = await Promise.all(
      Array.from({ length: 12 }, () => cached('dash:test:stampede', 60, loader)),
    );
    expect(loads).toBe(1);
    expect(results.filter((r) => r.status === 'MISS')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'HIT')).toHaveLength(11);
  });

  it('отказ Redis: API работает через БД (BYPASS) без ошибок, после возврата кэш возобновляется', async () => {
    const w = await makeWorkout({ startInHours: 24 * 4 });
    await closeRedis();
    const schedule = await api().get(weekQuery(w));
    expect(schedule.status).toBe(200);
    expect(schedule.headers['x-cache']).toBe('BYPASS');
    expect(schedule.body.items).toHaveLength(1);
    const dash = await api().get('/api/analytics/summary').set(bearer(adminU));
    expect([dash.status, dash.headers['x-cache']]).toEqual([200, 'BYPASS']);
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId);
    expect(
      (await api().post('/api/bookings').set(bearer(c)).send({ workoutId: w.id })).status,
    ).toBe(201);
    expect((await api().get('/api/health')).body).toMatchObject({
      status: 'ok',
      redis: 'disabled',
    });
    expect(
      (await api().post('/api/auth/login').send({ email: 'admin@bison.fit', password: 'Demo123!' }))
        .status,
    ).toBe(200);

    await startRedis();
    await api().get(weekQuery(w));
    expect((await api().get(weekQuery(w))).headers['x-cache']).toBe('HIT');
  });

  it('недоступный адрес Redis: запросы выполняются без ошибок, health показывает down', async () => {
    initRedis('redis://127.0.0.1:1');
    const w = await makeWorkout({ startInHours: 24 * 4 });
    const started = Date.now();
    const res = await api().get(weekQuery(w));
    expect(res.status).toBe(200);
    expect(res.headers['x-cache']).toBe('BYPASS');
    expect(Date.now() - started).toBeLessThan(3000);
    expect(await redisStatus()).toBe('down');
    expect((await api().get('/api/health')).body.redis).toBe('down');
    initRedis(env.REDIS_URL);
    await startRedis();
  });

  it('прогрев кэша расписания заполняет ключи текущей и следующей недели', async () => {
    const { warmScheduleCache } = await import('../src/jobs/scheduler.js');
    await flushRedis();
    expect(await warmScheduleCache()).toBe(2);
    expect((await getRedis()!.keys('schedule:week:*')).length).toBe(2);
  });
});
