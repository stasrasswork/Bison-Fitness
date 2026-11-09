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
  makeTrainer,
  makeWorkout,
  manager,
  prisma,
  seededUser,
  startRedis,
  uid,
  hoursFromNow,
  type TestUser,
} from './helpers.js';

let adminU: TestUser;
let managerU: TestUser;
let serviceId: number;

beforeAll(async () => {
  await startRedis();
  await flushRedis();
  adminU = await admin();
  managerU = await manager();
  serviceId = (await baseType()).serviceId;
});
afterAll(async () => {
  await closeRedis();
});

describe('Доступ по ролям: 401 / 403 / 404', () => {
  it('гость: публичные маршруты открыты, защищённые дают 401 в едином формате', async () => {
    expect((await api().get('/api/health')).body).toMatchObject({
      status: 'ok',
      db: 'up',
      redis: 'up',
    });
    expect((await api().get('/api/workouts')).status).toBe(200);
    expect((await api().get('/api/memberships')).status).toBe(200);
    const res = await api().get('/api/my/memberships');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({ code: 'UNAUTHORIZED' });
    expect(typeof res.body.error.message).toBe('string');
    expect((await api().get('/api/analytics/summary')).status).toBe(401);
    expect(
      (await api().get('/api/my/memberships').set('Authorization', 'Bearer garbage')).status,
    ).toBe(401);
  });

  it('клиент: админские и тренерские маршруты дают 403', async () => {
    const c = await makeClient();
    expect(
      (await api().post('/api/rooms').set(bearer(c)).send({ name: 'X', capacity: 5 })).status,
    ).toBe(403);
    expect((await api().get('/api/analytics/summary').set(bearer(c))).status).toBe(403);
    expect((await api().get('/api/users').set(bearer(c))).status).toBe(403);
    expect((await api().get('/api/trainer/workouts').set(bearer(c))).status).toBe(403);
    expect((await api().get('/api/settings').set(bearer(c))).status).toBe(403);
  });

  it('тренер: аналитика и клиентские операции недоступны', async () => {
    const t = await makeTrainer();
    expect((await api().get('/api/analytics/hall-load').set(bearer(t))).status).toBe(403);
    expect((await api().post('/api/bookings').set(bearer(t)).send({ workoutId: 1 })).status).toBe(
      403,
    );
    expect((await api().get('/api/my/memberships').set(bearer(t))).status).toBe(403);
    expect((await api().get('/api/trainer/workouts').set(bearer(t))).status).toBe(200);
  });

  it('руководитель читает аналитику, но не может менять данные', async () => {
    for (const path of ['summary', 'hall-load', 'trainer-load', 'churn', 'sales', 'attendance']) {
      expect((await api().get(`/api/analytics/${path}`).set(bearer(managerU))).status, path).toBe(
        200,
      );
    }
    expect((await api().get('/api/settings').set(bearer(managerU))).status).toBe(200);
    expect(
      (await api().post('/api/rooms').set(bearer(managerU)).send({ name: 'Z', capacity: 3 }))
        .status,
    ).toBe(403);
    expect(
      (await api().post('/api/bookings').set(bearer(managerU)).send({ workoutId: 1, clientId: 1 }))
        .status,
    ).toBe(403);
    expect(
      (
        await api()
          .patch('/api/settings/cancel_min_hours')
          .set(bearer(managerU))
          .send({ value: '3' })
      ).status,
    ).toBe(403);
    expect(
      (
        await api()
          .post('/api/payments')
          .set(bearer(managerU))
          .send({ clientId: 1, amount: 1, method: 'CASH' })
      ).status,
    ).toBe(403);
  });

  it('404 для несуществующих ресурсов и маршрутов', async () => {
    const res = await api().get('/api/workouts/99999999');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect((await api().get('/api/no-such-route')).status).toBe(404);
    expect((await api().get('/api/clients/99999999').set(bearer(adminU))).status).toBe(404);
    expect((await api().get('/api/workouts/abc')).status).toBe(422);
  });

  it('чужие данные недоступны: клиент не видит чужой абонемент и не отменяет чужую запись', async () => {
    const a = await makeClient();
    const b = await makeClient();
    const cm = await makeMembership(a.clientId!, serviceId);
    expect(
      (await api().post(`/api/client-memberships/${cm}/freezes`).set(bearer(b)).send({ days: 3 }))
        .status,
    ).toBe(403);
    expect((await api().get(`/api/client-memberships/${cm}/freezes`).set(bearer(b))).status).toBe(
      403,
    );
    const w = await makeWorkout();
    const booked = await api().post('/api/bookings').set(bearer(a)).send({ workoutId: w.id });
    expect(booked.status).toBe(201);
    expect((await api().post(`/api/bookings/${booked.body.id}/cancel`).set(bearer(b))).status).toBe(
      403,
    );
    const mine = await api().get('/api/bookings/my').set(bearer(b));
    expect(mine.body.items).toHaveLength(0);
  });
});

describe('Аутентификация (ФТ-1)', () => {
  it('регистрация, вход, me, refresh с ротацией и logout', async () => {
    const email = `reg_${uid()}@test.fit`;
    const reg = await api().post('/api/auth/register').send({
      email,
      password: 'Secret123',
      fullName: 'Иван Тестов',
      phone: '+375291112233',
      role: 'ADMIN',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.role).toBe('CLIENT');
    expect(reg.body.user.clientId).toBeTypeOf('number');
    expect(reg.headers['set-cookie']?.[0]).toMatch(/bf_refresh=.*HttpOnly/i);

    const login = await api().post('/api/auth/login').send({ email, password: 'Secret123' });
    expect(login.status).toBe(200);
    const me = await api()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`);
    expect(me.body.email).toBe(email);

    const refreshed = await api()
      .post('/api/auth/refresh')
      .send({ refreshToken: login.body.refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.refreshToken).not.toBe(login.body.refreshToken);
    const replay = await api()
      .post('/api/auth/refresh')
      .send({ refreshToken: login.body.refreshToken });
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('TOKEN_REVOKED');

    expect(
      (await api().post('/api/auth/logout').send({ refreshToken: refreshed.body.refreshToken }))
        .status,
    ).toBe(204);
    expect(
      (await api().post('/api/auth/refresh').send({ refreshToken: refreshed.body.refreshToken }))
        .status,
    ).toBe(401);
  });

  it('refresh из httpOnly cookie', async () => {
    const email = `ck_${uid()}@test.fit`;
    await api()
      .post('/api/auth/register')
      .send({ email, password: 'Secret123', fullName: 'Кук Тестов' });
    const agent = api();
    const login = await agent.post('/api/auth/login').send({ email, password: 'Secret123' });
    const cookie = login.headers['set-cookie'];
    const res = await api().post('/api/auth/refresh').set('Cookie', cookie).send();
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTypeOf('string');
  });

  it('ошибки входа и регистрации: e-mail занят, слабый пароль, неверный пароль, деактивация', async () => {
    const dup = await api()
      .post('/api/auth/register')
      .send({ email: 'admin@bison.fit', password: 'Secret123', fullName: 'Двойник' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');
    const weak = await api()
      .post('/api/auth/register')
      .send({ email: `w_${uid()}@test.fit`, password: 'short', fullName: 'Слабый' });
    expect(weak.status).toBe(422);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(weak.body.error.details)).toBe(true);
    const bad = await api()
      .post('/api/auth/login')
      .send({ email: 'admin@bison.fit', password: 'wrong' });
    expect([bad.status, bad.body.error.code]).toEqual([401, 'INVALID_CREDENTIALS']);

    const c = await makeClient();
    await prisma.user.update({ where: { id: c.userId }, data: { isActive: false } });
    const disabled = await api()
      .post('/api/auth/login')
      .send({ email: c.email, password: 'Demo123!' });
    expect([disabled.status, disabled.body.error.code]).toEqual([403, 'ACCOUNT_DISABLED']);
  });

  it('смена профиля и пароля', async () => {
    const c = await makeClient();
    const upd = await api()
      .patch('/api/auth/me')
      .set(bearer(c))
      .send({ fullName: 'Новое Имя', phone: '+375290000000', birthDate: '1990-05-05' });
    expect(upd.body).toMatchObject({ fullName: 'Новое Имя', phone: '+375290000000' });
    expect(
      (
        await api()
          .post('/api/auth/change-password')
          .set(bearer(c))
          .send({ currentPassword: 'bad', newPassword: 'Another123' })
      ).status,
    ).toBe(401);
    expect(
      (
        await api()
          .post('/api/auth/change-password')
          .set(bearer(c))
          .send({ currentPassword: 'Demo123!', newPassword: 'Another123' })
      ).status,
    ).toBe(204);
    expect(
      (await api().post('/api/auth/login').send({ email: c.email, password: 'Another123' })).status,
    ).toBe(200);
  });
});

describe('Справочники и расписание (ADMIN)', () => {
  it('CRUD залов: создание, дубль названия, изменение, удаление, удаление используемого', async () => {
    const name = `Зал ${uid()}`;
    const created = await api().post('/api/rooms').set(bearer(adminU)).send({ name, capacity: 8 });
    expect(created.status).toBe(201);
    expect(
      (await api().post('/api/rooms').set(bearer(adminU)).send({ name, capacity: 8 })).body.error
        .code,
    ).toBe('NAME_TAKEN');
    expect(
      (await api().patch(`/api/rooms/${created.body.id}`).set(bearer(adminU)).send({ capacity: 9 }))
        .body.capacity,
    ).toBe(9);
    expect(
      (await api().post('/api/rooms').set(bearer(adminU)).send({ name: 'x', capacity: 0 })).status,
    ).toBe(422);
    expect((await api().delete(`/api/rooms/${created.body.id}`).set(bearer(adminU))).status).toBe(
      204,
    );
    const w = await makeWorkout();
    const inUse = await api().delete(`/api/rooms/${w.roomId}`).set(bearer(adminU));
    expect([inUse.status, inUse.body.error.code]).toEqual([409, 'RESOURCE_IN_USE']);
  });

  it('создание тренера, типа тренировки и абонемента с составом услуг', async () => {
    const tr = await api()
      .post('/api/trainers')
      .set(bearer(adminU))
      .send({
        email: `nt_${uid()}@test.fit`,
        password: 'Secret123',
        fullName: 'Новый Тренер',
        specialization: 'Йога',
      });
    expect(tr.status).toBe(201);
    const pub = await api().get(`/api/trainers/${tr.body.id}`);
    expect(pub.body.email).toBeUndefined();
    const type = await api()
      .post('/api/workout-types')
      .set(bearer(adminU))
      .send({ serviceId, name: `Тип ${uid()}`, isPersonal: false });
    expect(type.status).toBe(201);
    expect(type.body.serviceName).toBeTypeOf('string');
    const m = await api()
      .post('/api/memberships')
      .set(bearer(adminU))
      .send({
        name: `Абон ${uid()}`,
        price: 55.5,
        durationDays: 30,
        visitsTotal: null,
        serviceIds: [serviceId],
      });
    expect(m.status).toBe(201);
    expect(m.body).toMatchObject({ price: '55.50', visitsTotal: null });
    expect(m.body.services).toHaveLength(1);
    const upd = await api()
      .patch(`/api/memberships/${m.body.id}`)
      .set(bearer(adminU))
      .send({ visitsTotal: 12 });
    expect(upd.body.visitsTotal).toBe(12);
  });

  it('занятия: пересечение зала и тренера (EXCLUDE) даёт 409 с понятным текстом', async () => {
    const w = await makeWorkout({ startInHours: 100, durationMin: 60 });
    const { typeId } = await baseType();
    const otherTrainer = await makeTrainer();
    const roomBusy = await api()
      .post('/api/workouts')
      .set(bearer(adminU))
      .send({
        typeId,
        roomId: w.roomId,
        trainerId: otherTrainer.trainerId,
        startTime: new Date(w.startTime.getTime() + 15 * 60_000).toISOString(),
        endTime: new Date(w.endTime.getTime() + 15 * 60_000).toISOString(),
      });
    expect([roomBusy.status, roomBusy.body.error.code]).toEqual([409, 'ROOM_BUSY']);
    expect(roomBusy.body.error.message).toMatch(/зал/i);
    const room2 = await prisma.room.create({ data: { name: `Зал ${uid()}`, capacity: 10 } });
    const trainerBusy = await api().post('/api/workouts').set(bearer(adminU)).send({
      typeId,
      roomId: room2.id,
      trainerId: w.trainerId,
      startTime: w.startTime.toISOString(),
      endTime: w.endTime.toISOString(),
    });
    expect([trainerBusy.status, trainerBusy.body.error.code]).toEqual([409, 'TRAINER_BUSY']);
    const tooBig = await api()
      .post('/api/workouts')
      .set(bearer(adminU))
      .send({
        typeId,
        roomId: room2.id,
        trainerId: otherTrainer.trainerId,
        startTime: hoursFromNow(300).toISOString(),
        endTime: hoursFromNow(301).toISOString(),
        capacity: 99,
      });
    expect([tooBig.status, tooBig.body.error.code]).toEqual([422, 'CAPACITY_EXCEEDS_ROOM']);
    const ok = await api()
      .post('/api/workouts')
      .set(bearer(adminU))
      .send({
        typeId,
        roomId: room2.id,
        trainerId: otherTrainer.trainerId,
        startTime: hoursFromNow(300).toISOString(),
        endTime: hoursFromNow(301).toISOString(),
      });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ capacity: 10, booked: 0, free: 10 });
  });

  it('отмена занятия отменяет записи, удаление занятия с записями запрещено', async () => {
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId);
    const w = await makeWorkout();
    await api().post('/api/bookings').set(bearer(c)).send({ workoutId: w.id });
    expect((await api().delete(`/api/workouts/${w.id}`).set(bearer(adminU))).body.error.code).toBe(
      'RESOURCE_IN_USE',
    );
    const cancelled = await api().post(`/api/workouts/${w.id}/cancel`).set(bearer(adminU));
    expect(cancelled.body).toMatchObject({ status: 'CANCELLED', free: 0 });
    const mine = await api().get('/api/bookings/my').set(bearer(c));
    expect(mine.body.items[0].status).toBe('CANCELLED');
    expect(
      (await api().post(`/api/workouts/${w.id}/cancel`).set(bearer(adminU))).body.error.code,
    ).toBe('ALREADY_CANCELLED');
  });

  it('фильтры расписания: тип, тренер, зал, дата, только со свободными местами', async () => {
    const w = await makeWorkout({ startInHours: 24 * 3, capacity: 1 });
    const date = w.startTime.toISOString().slice(0, 10);
    const q = `week=${date}&trainerId=${w.trainerId}`;
    const all = await api().get(`/api/workouts?${q}`);
    expect(all.body.items.map((x: { id: number }) => x.id)).toEqual([w.id]);
    expect(
      (await api().get(`/api/workouts?${q}&roomId=${w.roomId}&typeId=${w.typeId}`)).body.items,
    ).toHaveLength(1);
    expect((await api().get(`/api/workouts?${q}&typeId=999999`)).body.items).toHaveLength(0);
    const c = await makeClient();
    await makeMembership(c.clientId!, serviceId);
    await api().post('/api/bookings').set(bearer(c)).send({ workoutId: w.id });
    expect((await api().get(`/api/workouts?${q}&onlyFree=true`)).body.items).toHaveLength(0);
    const card = await api().get(`/api/workouts/${w.id}`);
    expect(card.body).toMatchObject({ booked: 1, free: 0 });
    const range = await api().get(
      `/api/workouts?from=${w.startTime.toISOString()}&to=${new Date(w.endTime.getTime() + 1000).toISOString()}&trainerId=${w.trainerId}`,
    );
    expect(range.headers['x-cache']).toBe('BYPASS');
    expect(range.body.items).toHaveLength(1);
  });
});

describe('Абонементы, записи, посещения, платежи через API', () => {
  it('клиент покупает абонемент с демо-оплатой, оплата отклонена -> 402', async () => {
    const c = await makeClient();
    const plan = await prisma.membership.findFirstOrThrow({
      where: { isActive: true, visitsTotal: null },
    });
    const ok = await api()
      .post('/api/my/memberships')
      .set(bearer(c))
      .send({ membershipId: plan.id, payment: { simulate: 'success' } });
    expect(ok.status).toBe(201);
    expect(ok.body.payment).toMatchObject({
      status: 'PAID',
      method: 'CARD_DEMO',
      purpose: 'PURCHASE',
    });
    expect(ok.body.clientMembership).toMatchObject({ status: 'ACTIVE', visitsLeft: null });
    const fail = await api()
      .post('/api/my/memberships')
      .set(bearer(c))
      .send({ membershipId: plan.id, payment: { simulate: 'fail' } });
    expect([fail.status, fail.body.error.code]).toEqual([402, 'PAYMENT_FAILED']);
    const history = await api().get('/api/payments/my').set(bearer(c));
    expect(history.body.items.map((p: { status: string }) => p.status).sort()).toEqual([
      'FAILED',
      'PAID',
    ]);
    const renew = await api()
      .post(`/api/my/memberships/${ok.body.clientMembership.id}/renew`)
      .set(bearer(c))
      .send({ payment: { simulate: 'success' } });
    expect(renew.status).toBe(201);
    expect(renew.body.payment.purpose).toBe('RENEWAL');
  });

  it('администратор оформляет абонемент и записывает от имени клиента, затем отменяет', async () => {
    const c = await makeClient();
    const plan = await prisma.membership.findFirstOrThrow({
      where: { isActive: true, services: { some: { serviceId } } },
    });
    const buy = await api()
      .post(`/api/clients/${c.clientId}/memberships`)
      .set(bearer(adminU))
      .send({ membershipId: plan.id, method: 'CASH' });
    expect(buy.status).toBe(201);
    expect(buy.body.payment.method).toBe('CASH');
    const w = await makeWorkout();
    const noClient = await api()
      .post('/api/bookings')
      .set(bearer(adminU))
      .send({ workoutId: w.id });
    expect(noClient.status).toBe(422);
    const booked = await api()
      .post('/api/bookings')
      .set(bearer(adminU))
      .send({ workoutId: w.id, clientId: c.clientId });
    expect(booked.status).toBe(201);
    const cancel = await api().post(`/api/bookings/${booked.body.id}/cancel`).set(bearer(adminU));
    expect(cancel.body.status).toBe('CANCELLED');
    const list = await api()
      .get(`/api/bookings?clientId=${c.clientId}&sort=createdAt&order=desc`)
      .set(bearer(adminU));
    expect(list.body.meta.total).toBe(1);
  });

  it('тренер отмечает посещаемость только на своих занятиях, ATTENDED списывает посещение', async () => {
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, { visitsTotal: 5 });
    const w = await makeWorkout({ startInHours: -2 });
    const trainerUserRow = await prisma.trainer.findUniqueOrThrow({ where: { id: w.trainerId } });
    const trainerU = await seededUser(
      (await prisma.user.findUniqueOrThrow({ where: { id: trainerUserRow.userId } })).email,
    );
    const other = await makeTrainer();
    await prisma.booking.create({
      data: { clientId: c.clientId!, workoutId: w.id, clientMembershipId: cm },
    });

    expect(
      (
        await api()
          .put(`/api/workouts/${w.id}/visits/${c.clientId}`)
          .set(bearer(other))
          .send({ status: 'ATTENDED' })
      ).status,
    ).toBe(403);
    const ok = await api()
      .put(`/api/workouts/${w.id}/visits/${c.clientId}`)
      .set(bearer(trainerU))
      .send({ status: 'ATTENDED' });
    expect(ok.status).toBe(200);
    expect(
      (await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } })).visitsUsed,
    ).toBe(1);
    const missed = await api()
      .put(`/api/workouts/${w.id}/visits/${c.clientId}`)
      .set(bearer(adminU))
      .send({ status: 'MISSED' });
    expect(missed.body.status).toBe('MISSED');
    expect(
      (await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } })).visitsUsed,
    ).toBe(0);
    expect(
      (await api().delete(`/api/workouts/${w.id}/visits/${c.clientId}`).set(bearer(trainerU)))
        .status,
    ).toBe(204);
    const roster = await api().get(`/api/workouts/${w.id}/roster`).set(bearer(trainerU));
    expect(roster.body.items[0]).toMatchObject({ clientId: c.clientId, visit: null });
    expect((await api().get(`/api/workouts/${w.id}/roster`).set(bearer(other))).status).toBe(403);

    const future = await makeWorkout({ startInHours: 5 });
    const early = await api()
      .put(`/api/workouts/${future.id}/visits/${c.clientId}`)
      .set(bearer(adminU))
      .send({ status: 'ATTENDED' });
    expect([early.status, early.body.error.code]).toEqual([422, 'WORKOUT_NOT_STARTED']);
  });

  it('ручной платёж и возврат: абонемент отменяется, повторный возврат запрещён', async () => {
    const c = await makeClient();
    const plan = await prisma.membership.findFirstOrThrow({ where: { isActive: true } });
    const buy = await api()
      .post(`/api/clients/${c.clientId}/memberships`)
      .set(bearer(adminU))
      .send({ membershipId: plan.id, method: 'TRANSFER' });
    const refund = await api()
      .post(`/api/payments/${buy.body.payment.id}/refund`)
      .set(bearer(adminU));
    expect(refund.body.status).toBe('REFUNDED');
    const cmRow = await prisma.clientMembership.findUniqueOrThrow({
      where: { id: buy.body.clientMembership.id },
    });
    expect(cmRow.status).toBe('CANCELLED');
    const again = await api()
      .post(`/api/payments/${buy.body.payment.id}/refund`)
      .set(bearer(adminU));
    expect([again.status, again.body.error.code]).toEqual([422, 'REFUND_NOT_ALLOWED']);
    const manual = await api()
      .post('/api/payments')
      .set(bearer(adminU))
      .send({ clientId: c.clientId, amount: 15, method: 'CASH' });
    expect(manual.body).toMatchObject({ status: 'PAID', amount: '15.00', method: 'CASH' });
    const list = await api()
      .get(`/api/payments?clientId=${c.clientId}&sort=amount&order=asc`)
      .set(bearer(adminU));
    expect(list.body.meta.total).toBe(2);
  });

  it('заморозка через API: лимит дней и ответ', async () => {
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, { endOffsetDays: 90 });
    expect(
      (await api().post(`/api/client-memberships/${cm}/freezes`).set(bearer(c)).send({ days: 45 }))
        .body.error.code,
    ).toBe('FREEZE_TOO_LONG');
    const ok = await api()
      .post(`/api/client-memberships/${cm}/freezes`)
      .set(bearer(c))
      .send({ days: 7 });
    expect(ok.status).toBe(201);
    const mine = await api().get('/api/my/memberships').set(bearer(c));
    expect(mine.body[0]).toMatchObject({ status: 'FROZEN' });
    expect(mine.body[0].activeFreeze.days).toBe(7);
    const un = await api().post(`/api/freezes/${ok.body.id}/cancel`).set(bearer(c));
    expect(un.body.status).toBe('CANCELLED');
  });

  it('настройки: администратор меняет порог, значение валидируется', async () => {
    const ok = await api()
      .patch('/api/settings/freeze_max_days')
      .set(bearer(adminU))
      .send({ value: '30' });
    expect(ok.body.value).toBe('30');
    expect(
      (
        await api()
          .patch('/api/settings/freeze_max_days')
          .set(bearer(adminU))
          .send({ value: 'abc' })
      ).status,
    ).toBe(422);
    expect(
      (await api().patch('/api/settings/nope').set(bearer(adminU)).send({ value: '1' })).status,
    ).toBe(404);
  });

  it('пользователи: деактивация, смена роли, запрет самодеактивации', async () => {
    const c = await makeClient();
    const off = await api()
      .patch(`/api/users/${c.userId}`)
      .set(bearer(adminU))
      .send({ isActive: false });
    expect(off.body.isActive).toBe(false);
    expect(
      (
        await api()
          .patch(`/api/users/${adminU.userId}`)
          .set(bearer(adminU))
          .send({ isActive: false })
      ).status,
    ).toBe(422);
    const list = await api().get('/api/clients?search=Тестовый&pageSize=5').set(bearer(adminU));
    expect(list.status).toBe(200);
    expect(list.body.meta.pageSize).toBe(5);
    const role = await api()
      .patch(`/api/users/${c.userId}`)
      .set(bearer(adminU))
      .send({ role: 'MANAGER' });
    expect(role.body.role).toBe('MANAGER');
  });
});

describe('Аналитика (ФТ-14..16)', () => {
  it('отток: сидовые клиенты в списке, churn rate = число / база, динамика по месяцам', async () => {
    const res = await api().get('/api/analytics/churn?months=4').set(bearer(adminU));
    expect(res.status).toBe(200);
    expect(res.body.churnedCount).toBe(res.body.items.length);
    expect(res.body.churnRatePct).toBeCloseTo(
      (100 * res.body.churnedCount) / res.body.totalClients,
      0,
    );
    const emails = res.body.items.map((i: { email: string }) => i.email);
    expect(emails).toEqual(
      expect.arrayContaining(['client01@bison.fit', 'client05@bison.fit', 'client08@bison.fit']),
    );
    expect(emails).not.toContain('client10@bison.fit');
    expect(res.body.byMonth).toHaveLength(4);
    const reasons = new Set(res.body.items.map((i: { reason: string }) => i.reason));
    expect(
      [...reasons].every((r) => ['NO_VISITS', 'MEMBERSHIP_EXPIRED', 'BOTH'].includes(r as string)),
    ).toBe(true);
  });

  it('загрузка залов, тренеров, продажи, посещаемость, summary возвращают данные seed', async () => {
    const hall = await api().get('/api/analytics/hall-load').set(bearer(adminU));
    expect(hall.body.heatmap.length).toBeGreaterThan(0);
    expect(hall.body.rooms.length).toBeGreaterThanOrEqual(5);
    const heatBooked = hall.body.heatmap.reduce(
      (s: number, h: { bookedSeats: number }) => s + h.bookedSeats,
      0,
    );
    const roomBooked = hall.body.rooms.reduce(
      (s: number, r: { bookedSeats: number }) => s + r.bookedSeats,
      0,
    );
    expect(heatBooked).toBe(roomBooked);
    const trainers = await api()
      .get('/api/analytics/trainer-load?sort=hours&order=desc')
      .set(bearer(adminU));
    expect(trainers.body.items.length).toBeGreaterThanOrEqual(7);
    const sales = await api()
      .get('/api/analytics/sales?groupBy=week&from=2026-01-01&to=2026-12-31')
      .set(bearer(adminU));
    expect(sales.body.totals.revenue).toBeGreaterThan(0);
    const att = await api().get('/api/analytics/attendance').set(bearer(adminU));
    expect(att.body.totals.attendanceRatePct).toBeGreaterThan(0);
    const sum = await api().get('/api/analytics/summary').set(bearer(adminU));
    expect(sum.body.kpi.activeClients).toBeGreaterThan(0);
    expect(
      (await api().get('/api/analytics/sales?from=2026-12-01&to=2026-01-01').set(bearer(adminU)))
        .status,
    ).toBe(422);
  });

  it('экспорт CSV: заголовки, BOM, строки', async () => {
    const res = await api().get('/api/analytics/churn/export.csv').set(bearer(managerU));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toMatch(/attachment/);
    expect(res.text.startsWith('﻿clientId,fullName,email')).toBe(true);
    expect(res.text.split('\r\n').length).toBeGreaterThan(5);
    expect(
      (await api().get('/api/analytics/hall-load/export.csv').set(bearer(adminU))).text,
    ).toContain('room,day,hour');
  });
});
