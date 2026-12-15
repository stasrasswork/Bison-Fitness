import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  admin,
  api,
  bearer,
  closeRedis,
  flushRedis,
  makeClient,
  manager,
  prisma,
  startRedis,
  uid,
  type TestUser,
} from './helpers.js';
import { flushMail } from '../src/services/mail/mailService.js';
import { allocate } from '../src/services/cartService.js';

let adminU: TestUser;
let managerU: TestUser;

async function plan(price: number, opts: { isActive?: boolean; durationDays?: number } = {}) {
  const service = await prisma.service.findFirstOrThrow();
  return prisma.membership.create({
    data: {
      name: `Магазин ${uid()}`,
      price,
      durationDays: opts.durationDays ?? 30,
      isActive: opts.isActive ?? true,
      services: { create: [{ serviceId: service.id }] },
    },
  });
}

async function promo(
  data: Partial<{
    type: 'PERCENT' | 'FIXED';
    value: number;
    minAmount: number;
    maxUses: number | null;
  }> = {},
) {
  const code = `T${uid().toUpperCase()}`.slice(0, 20);
  const res = await api()
    .post('/api/discounts')
    .set(bearer(adminU))
    .send({
      code,
      type: data.type ?? 'PERCENT',
      value: data.value ?? 10,
      minAmount: data.minAmount,
      maxUses: data.maxUses,
    });
  expect(res.status).toBe(201);
  return res.body as { id: number; code: string };
}

const lastMail = async (to: string, template: string) => {
  await flushMail();
  return prisma.emailLog.findFirst({ where: { toEmail: to, template }, orderBy: { id: 'desc' } });
};

beforeAll(async () => {
  await startRedis();
  await flushRedis();
  adminU = await admin();
  managerU = await manager();
});
afterAll(async () => {
  await flushMail();
  await closeRedis();
});

describe('Корзина', () => {
  it('добавление, увеличение количества, изменение, удаление, очистка', async () => {
    const c = await makeClient();
    const p1 = await plan(100);
    const p2 = await plan(55.5);
    expect((await api().get('/api/my/cart').set(bearer(c))).body).toMatchObject({
      items: [],
      count: 0,
    });

    let res = await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: p1.id });
    expect(res.status).toBe(201);
    res = await api()
      .post('/api/my/cart/items')
      .set(bearer(c))
      .send({ membershipId: p1.id, quantity: 2 });
    res = await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: p2.id });
    expect(res.body.count).toBe(4);
    expect(res.body.pricing).toMatchObject({
      subtotal: '355.50',
      total: '355.50',
      currency: 'BYN',
    });

    res = await api().patch(`/api/my/cart/items/${p1.id}`).set(bearer(c)).send({ quantity: 1 });
    expect(res.body.pricing.subtotal).toBe('155.50');
    expect(
      (await api().patch(`/api/my/cart/items/${p1.id}`).set(bearer(c)).send({ quantity: 13 }))
        .status,
    ).toBe(422);
    expect(
      (
        await api()
          .post('/api/my/cart/items')
          .set(bearer(c))
          .send({ membershipId: p1.id, quantity: 12 })
      ).body.error.code,
    ).toBe('CART_QUANTITY_LIMIT');

    res = await api().delete(`/api/my/cart/items/${p2.id}`).set(bearer(c));
    expect(res.body.items).toHaveLength(1);
    expect((await api().delete(`/api/my/cart/items/${p2.id}`).set(bearer(c))).status).toBe(404);
    expect((await api().delete('/api/my/cart').set(bearer(c))).status).toBe(204);
    expect((await api().get('/api/my/cart').set(bearer(c))).body.count).toBe(0);
  });

  it('снятый с продажи абонемент нельзя добавить и нельзя оформить', async () => {
    const c = await makeClient();
    const off = await plan(10, { isActive: false });
    expect(
      (await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: off.id })).status,
    ).toBe(422);
    const p = await plan(10);
    await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: p.id });
    await prisma.membership.update({ where: { id: p.id }, data: { isActive: false } });
    const res = await api()
      .post('/api/my/cart/checkout')
      .set(bearer(c))
      .send({ payment: { simulate: 'success' } });
    expect([res.status, res.body.error.code]).toEqual([422, 'CART_ITEM_UNAVAILABLE']);
  });

  it('корзина доступна только клиенту', async () => {
    expect((await api().get('/api/my/cart')).status).toBe(401);
    expect((await api().get('/api/my/cart').set(bearer(adminU))).status).toBe(403);
  });
});

describe('Скидки, валюты и оформление заказа', () => {
  it('промокод: проценты, фиксированная сумма, минимальная сумма, ошибки', async () => {
    const c = await makeClient();
    const p = await plan(200);
    await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: p.id });
    const pct = await promo({ value: 15 });
    let res = await api()
      .post('/api/my/cart/quote')
      .set(bearer(c))
      .send({ promoCode: pct.code.toLowerCase() });
    expect(res.body.pricing).toMatchObject({
      promoCode: pct.code,
      promoDiscount: '30.00',
      total: '170.00',
    });

    const fixed = await promo({ type: 'FIXED', value: 25, minAmount: 150 });
    res = await api().post('/api/my/cart/quote').set(bearer(c)).send({ promoCode: fixed.code });
    expect(res.body.pricing.total).toBe('175.00');
    const big = await promo({ type: 'FIXED', value: 25, minAmount: 500 });
    res = await api().post('/api/my/cart/quote').set(bearer(c)).send({ promoCode: big.code });
    expect([res.status, res.body.error.code]).toEqual([422, 'PROMO_MIN_AMOUNT']);
    res = await api().post('/api/my/cart/quote').set(bearer(c)).send({ promoCode: 'NOPE404' });
    expect(res.body.error.code).toBe('PROMO_INVALID');
    res = await api().post('/api/my/cart/quote').set(bearer(c)).send({ promoCode: "x' OR 1=1" });
    expect(res.status).toBe(422);
  });

  it('оформление: заказ, абонементы подряд, платежи, скидка, валюта, письмо с квитанцией', async () => {
    const c = await makeClient();
    const p1 = await plan(100, { durationDays: 30 });
    const p2 = await plan(50);
    const code = await promo({ value: 10, maxUses: 5 });
    await prisma.currencyRate.update({ where: { code: 'USD' }, data: { rate: 3.2 } });
    await api()
      .post('/api/my/cart/items')
      .set(bearer(c))
      .send({ membershipId: p1.id, quantity: 2 });
    await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: p2.id });

    const res = await api()
      .post('/api/my/cart/checkout')
      .set(bearer(c))
      .send({ promoCode: code.code, currency: 'USD', payment: { simulate: 'success' } });
    expect(res.status).toBe(201);
    const order = res.body;
    expect(order).toMatchObject({
      status: 'PAID',
      subtotal: '250.00',
      promoDiscount: '25.00',
      total: '225.00',
      currency: 'USD',
      exchangeRate: 3.2,
      totalInCurrency: '70.31',
      itemsCount: 3,
    });
    expect(order.memberships).toHaveLength(3);
    const ofP1 = order.memberships.filter((m: { name: string }) => m.name === p1.name);
    expect(ofP1[1].startDate > ofP1[0].endDate).toBe(true);
    const payments = await prisma.payment.findMany({ where: { orderId: order.id } });
    expect(payments.reduce((a, p) => a + Number(p.amount), 0)).toBeCloseTo(225, 2);
    expect((await api().get('/api/my/cart').set(bearer(c))).body.count).toBe(0);
    expect((await prisma.discount.findUniqueOrThrow({ where: { id: code.id } })).usedCount).toBe(1);

    const mail = await lastMail(c.email, 'order_paid');
    expect(mail).toMatchObject({ status: 'SKIPPED' });

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'ORDER_PAID', entityId: order.id },
    });
    expect(audit).not.toBeNull();
  });

  it('отказ оплаты: заказ FAILED, корзина сохраняется, абонементы не создаются', async () => {
    const c = await makeClient();
    const p = await plan(80);
    await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: p.id });
    const res = await api()
      .post('/api/my/cart/checkout')
      .set(bearer(c))
      .send({ payment: { simulate: 'fail' } });
    expect([res.status, res.body.error.code]).toEqual([402, 'PAYMENT_FAILED']);
    const order = await prisma.order.findUniqueOrThrow({
      where: { id: res.body.error.details.orderId },
    });
    expect(order.status).toBe('FAILED');
    expect((await api().get('/api/my/cart').set(bearer(c))).body.count).toBe(1);
    expect(await prisma.clientMembership.count({ where: { clientId: c.clientId! } })).toBe(0);
    expect(
      (
        await api()
          .post('/api/my/cart/checkout')
          .set(bearer(await makeClient()))
          .send({ payment: { simulate: 'success' } })
      ).body.error.code,
    ).toBe('CART_EMPTY');
  });

  it('скидка постоянного клиента применяется после порога оплат', async () => {
    const c = await makeClient();
    await prisma.payment.create({
      data: {
        clientId: c.clientId!,
        amount: 600,
        method: 'CASH',
        status: 'PAID',
        paidAt: new Date(),
      },
    });
    const p = await plan(100);
    const res = await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: p.id });
    expect(res.body.pricing).toMatchObject({
      loyaltyPct: 5,
      loyaltyDiscount: '5.00',
      total: '95.00',
      loyaltyLeft: null,
    });
  });

  it('лимит промокода не превышается', async () => {
    const code = await promo({ value: 5, maxUses: 1 });
    const p = await plan(30);
    const buy = async () => {
      const c = await makeClient();
      await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: p.id });
      return api()
        .post('/api/my/cart/checkout')
        .set(bearer(c))
        .send({ promoCode: code.code, payment: { simulate: 'success' } });
    };
    expect((await buy()).status).toBe(201);
    const second = await buy();
    expect(second.body.error.code).toBe('PROMO_EXHAUSTED');
  });

  it('распределение суммы заказа по абонементам без потери копеек', () => {
    expect(allocate([10000, 10000, 5000], 22500)).toEqual([9000, 9000, 4500]);
    const parts = allocate([3333, 3333, 3334], 9001);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(9001);
  });
});

describe('История заказов и квитанции', () => {
  it('клиент видит только свои заказы, сортировка и фильтр, PDF-квитанция', async () => {
    const c = await makeClient();
    const other = await makeClient();
    const p = await plan(40);
    for (const sim of ['success', 'fail', 'success'] as const) {
      await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: p.id });
      await api()
        .post('/api/my/cart/checkout')
        .set(bearer(c))
        .send({ payment: { simulate: sim } });
      if (sim === 'fail') await api().delete('/api/my/cart').set(bearer(c));
    }
    const list = await api().get('/api/my/orders').set(bearer(c));
    expect(list.body.meta.total).toBe(3);
    expect(new Date(list.body.items[0].createdAt) >= new Date(list.body.items[1].createdAt)).toBe(
      true,
    );
    const paid = await api().get('/api/my/orders?status=PAID&sort=total&order=asc').set(bearer(c));
    expect(paid.body.items.every((o: { status: string }) => o.status === 'PAID')).toBe(true);
    const id = paid.body.items[0].id;
    expect((await api().get(`/api/my/orders/${id}`).set(bearer(other))).status).toBe(404);

    const pdf = await api()
      .get(`/api/my/orders/${id}/receipt.pdf?lang=en`)
      .set(bearer(c))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (d: Buffer) => chunks.push(d));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    expect((await api().get(`/api/my/orders/${id}/receipt.pdf`).set(bearer(other))).status).toBe(
      404,
    );
  });

  it('администратор: поиск, фильтр, возврат заказа отменяет абонементы', async () => {
    const c = await makeClient(`Покупатель ${uid()}`);
    const p = await plan(70);
    await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: p.id });
    const order = (
      await api()
        .post('/api/my/cart/checkout')
        .set(bearer(c))
        .send({ payment: { simulate: 'success' } })
    ).body;
    const found = await api().get('/api/orders').query({ search: c.email }).set(bearer(adminU));
    expect(found.body.items.map((o: { id: number }) => o.id)).toContain(order.id);
    expect(
      (
        await api()
          .get('/api/orders')
          .query({ search: String(order.id) })
          .set(bearer(managerU))
      ).body.items[0].id,
    ).toBe(order.id);
    expect((await api().get('/api/orders').set(bearer(c))).status).toBe(403);
    expect((await api().post(`/api/orders/${order.id}/refund`).set(bearer(managerU))).status).toBe(
      403,
    );

    const refunded = await api().post(`/api/orders/${order.id}/refund`).set(bearer(adminU));
    expect(refunded.body.status).toBe('REFUNDED');
    expect(refunded.body.memberships[0]).toMatchObject({
      status: 'CANCELLED',
      paymentStatus: 'REFUNDED',
    });
    expect((await api().post(`/api/orders/${order.id}/refund`).set(bearer(adminU))).status).toBe(
      422,
    );
    expect(await lastMail(c.email, 'order_refunded')).not.toBeNull();
  });

  it('возврат платежа заказа через /payments: заказ REFUNDED и одно письмо о возврате', async () => {
    const c = await makeClient();
    const p = await plan(40);
    await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: p.id });
    const order = (
      await api()
        .post('/api/my/cart/checkout')
        .set(bearer(c))
        .send({ payment: { simulate: 'success' } })
    ).body;
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } });

    const res = await api().post(`/api/payments/${payment.id}/refund`).set(bearer(adminU));
    expect(res.status).toBe(200);
    expect(res.body.orderId).toBe(order.id);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      'REFUNDED',
    );
    await flushMail();
    expect(
      await prisma.emailLog.count({
        where: { toEmail: c.email, template: 'order_refunded' },
      }),
    ).toBe(1);
  });
});

describe('Промокоды (CRUD администратора)', () => {
  it('создание, дубль, валидация, изменение, удаление использованного запрещено', async () => {
    const code = `CRUD${uid().toUpperCase()}`.slice(0, 20);
    const created = await api()
      .post('/api/discounts')
      .set(bearer(adminU))
      .send({ code, type: 'PERCENT', value: 20, validFrom: '2026-01-01', validTo: '2027-01-01' });
    expect(created.status).toBe(201);
    expect(
      (
        await api()
          .post('/api/discounts')
          .set(bearer(adminU))
          .send({ code, type: 'PERCENT', value: 5 })
      ).status,
    ).toBe(409);
    expect(
      (
        await api()
          .post('/api/discounts')
          .set(bearer(adminU))
          .send({ code: 'X1Y', type: 'PERCENT', value: 95 })
      ).status,
    ).toBe(422);
    expect(
      (
        await api()
          .post('/api/discounts')
          .set(bearer(adminU))
          .send({ code: 'bad code!', type: 'FIXED', value: 5 })
      ).status,
    ).toBe(422);
    expect(
      (
        await api()
          .patch(`/api/discounts/${created.body.id}`)
          .set(bearer(adminU))
          .send({ validTo: '2025-01-01' })
      ).status,
    ).toBe(422);
    const upd = await api()
      .patch(`/api/discounts/${created.body.id}`)
      .set(bearer(adminU))
      .send({ isActive: false });
    expect(upd.body.isActive).toBe(false);
    const list = await api()
      .get('/api/discounts')
      .query({ search: code, sort: 'code' })
      .set(bearer(adminU));
    expect(list.body.items).toHaveLength(1);
    expect(
      (await api().delete(`/api/discounts/${created.body.id}`).set(bearer(adminU))).status,
    ).toBe(204);

    const used = await promo({ value: 5 });
    const c = await makeClient();
    const p = await plan(20);
    await api().post('/api/my/cart/items').set(bearer(c)).send({ membershipId: p.id });
    await api()
      .post('/api/my/cart/checkout')
      .set(bearer(c))
      .send({ promoCode: used.code, payment: { simulate: 'success' } });
    expect(
      (await api().delete(`/api/discounts/${used.id}`).set(bearer(adminU))).body.error.code,
    ).toBe('RESOURCE_IN_USE');
  });
});

describe('Курсы валют', () => {
  it('публичный список и ручная установка курса администратором', async () => {
    const res = await api().get('/api/currency/rates');
    expect(res.body.base).toBe('BYN');
    expect(res.body.rates.map((r: { code: string }) => r.code)).toEqual([
      'BYN',
      'USD',
      'EUR',
      'RUB',
    ]);
    const set = await api().put('/api/currency/rates/EUR').set(bearer(adminU)).send({ rate: 3.61 });
    expect(set.body).toMatchObject({ code: 'EUR', rate: 3.61, source: 'manual' });
    expect(
      (await api().put('/api/currency/rates/BYN').set(bearer(adminU)).send({ rate: 2 })).status,
    ).toBe(422);
    expect(
      (await api().put('/api/currency/rates/EUR').set(bearer(managerU)).send({ rate: 2 })).status,
    ).toBe(403);
    expect(
      (await api().put('/api/currency/rates/EUR').set(bearer(adminU)).send({ rate: -1 })).status,
    ).toBe(422);
  });
});

describe('Аналитика заказов и PDF-отчёт', () => {
  it('сводка по заказам и PDF для руководителя', async () => {
    await flushRedis();
    const res = await api().get('/api/analytics/orders').set(bearer(managerU));
    expect(res.status).toBe(200);
    expect(res.body.totals.paidOrders).toBeGreaterThan(0);
    expect(Array.isArray(res.body.byCurrency)).toBe(true);
    expect(res.body.carts).toHaveProperty('openCarts');

    const pdf = await api()
      .get('/api/analytics/report.pdf')
      .query({ lang: 'ru', groupBy: 'week' })
      .set(bearer(managerU))
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (d: Buffer) => chunks.push(d));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect((pdf.body as Buffer).length).toBeGreaterThan(10_000);
    const one = await api()
      .get('/api/analytics/report.pdf?sections=churn&lang=en')
      .set(bearer(adminU));
    expect(one.status).toBe(200);
    expect(
      (await api().get('/api/analytics/report.pdf?sections=bogus').set(bearer(adminU))).status,
    ).toBe(422);
    expect(
      (
        await api()
          .get('/api/analytics/report.pdf')
          .set(bearer(await makeClient()))
      ).status,
    ).toBe(403);
  });
});

describe('Аутентификация: письма, восстановление пароля, блокировка, порталы', () => {
  it('регистрация отправляет приветственное письмо на языке пользователя', async () => {
    const email = `reg_${uid()}@test.fit`;
    const res = await api()
      .post('/api/auth/register')
      .send({ email, password: 'Secret123', fullName: 'New Client', locale: 'en' });
    expect(res.status).toBe(201);
    expect(res.body.user.locale).toBe('en');
    const mail = await lastMail(email, 'welcome');
    expect(mail?.subject).toBe('Welcome to Bison Fitness');
  });

  it('восстановление пароля: одноразовая ссылка, неизвестный e-mail не раскрывается', async () => {
    const c = await makeClient();
    expect(
      (
        await api()
          .post('/api/auth/forgot-password')
          .send({ email: `nobody_${uid()}@test.fit` })
      ).status,
    ).toBe(204);
    expect((await api().post('/api/auth/forgot-password').send({ email: c.email })).status).toBe(
      204,
    );
    expect(await lastMail(c.email, 'password_reset')).not.toBeNull();

    // The token is only stored as a hash; replace it with a known one for the test.
    const token = `known-token-${uid()}-abcdefghijklmnop`;
    const row = await prisma.passwordResetToken.findFirstOrThrow({
      where: { userId: c.userId, usedAt: null },
    });
    await prisma.passwordResetToken.update({
      where: { id: row.id },
      data: { tokenHash: createHash('sha256').update(token).digest('hex') },
    });
    expect(
      (await api().post('/api/auth/reset-password').send({ token, newPassword: 'short' })).status,
    ).toBe(422);
    expect(
      (await api().post('/api/auth/reset-password').send({ token, newPassword: 'Restored123' }))
        .status,
    ).toBe(204);
    expect(
      (await api().post('/api/auth/reset-password').send({ token, newPassword: 'Restored456' }))
        .body.error.code,
    ).toBe('RESET_TOKEN_INVALID');
    expect(
      (await api().post('/api/auth/login').send({ email: c.email, password: 'Restored123' }))
        .status,
    ).toBe(200);
    expect(await lastMail(c.email, 'password_changed')).not.toBeNull();
  });

  it('после смены пароля старый refresh-токен не принимается, письмо отправлено', async () => {
    const c = await makeClient();
    const login = await api()
      .post('/api/auth/login')
      .send({ email: c.email, password: 'Demo123!' });
    const oldRefresh = login.body.refreshToken;
    await new Promise((r) => setTimeout(r, 1100));
    await api()
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ currentPassword: 'Demo123!', newPassword: 'Changed123' });
    const res = await api().post('/api/auth/refresh').send({ refreshToken: oldRefresh });
    expect([res.status, res.body.error.code]).toEqual([401, 'TOKEN_REVOKED']);
    expect(await lastMail(c.email, 'password_changed')).not.toBeNull();
    const same = await api()
      .post('/api/auth/change-password')
      .set(bearer(c))
      .send({ currentPassword: 'Changed123', newPassword: 'Changed123' });
    expect(same.body.error.code).toBe('SAME_PASSWORD');
  });

  it('блокировка после 5 неудачных попыток, журнал аудита', async () => {
    const c = await makeClient();
    const codes: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      codes.push(
        (await api().post('/api/auth/login').send({ email: c.email, password: 'Wrong123' })).status,
      );
    }
    expect(codes).toEqual([401, 401, 401, 401, 401, 423]);
    const locked = await api()
      .post('/api/auth/login')
      .send({ email: c.email, password: 'Demo123!' });
    expect([locked.status, locked.body.error.code]).toEqual([423, 'ACCOUNT_LOCKED']);
    const audit = await api()
      .get('/api/security/audit')
      .query({ userId: c.userId })
      .set(bearer(adminU));
    const actions = audit.body.items.map((x: { action: string }) => x.action);
    expect(actions).toContain('LOGIN_LOCKED');
    expect(actions).toContain('LOGIN_FAILED');
    // The administrator resets the password, which also lifts the lock.
    await api()
      .patch(`/api/users/${c.userId}`)
      .set(bearer(adminU))
      .send({ password: 'Unlocked123' });
    expect(
      (await api().post('/api/auth/login').send({ email: c.email, password: 'Unlocked123' }))
        .status,
    ).toBe(200);
  });

  it('раздельные входы для клиентов и персонала', async () => {
    const staffOnClient = await api()
      .post('/api/auth/login')
      .send({ email: 'manager@bison.fit', password: 'Demo123!', portal: 'client' });
    expect([staffOnClient.status, staffOnClient.body.error.code]).toEqual([403, 'WRONG_PORTAL']);
    const staff = await api()
      .post('/api/auth/login')
      .send({ email: 'manager@bison.fit', password: 'Demo123!', portal: 'staff' });
    expect(staff.status).toBe(200);
    const c = await makeClient();
    expect(
      (
        await api()
          .post('/api/auth/login')
          .send({ email: c.email, password: 'Demo123!', portal: 'staff' })
      ).body.error.code,
    ).toBe('WRONG_PORTAL');
    expect(
      (
        await api()
          .post('/api/auth/login')
          .send({ email: c.email, password: 'Demo123!', portal: 'client' })
      ).status,
    ).toBe(200);
  });

  it('журнал писем и тестовое письмо доступны только администратору', async () => {
    const log = await api().get('/api/security/emails').set(bearer(adminU));
    expect(log.status).toBe(200);
    expect(log.body.smtpConfigured).toBe(false);
    expect((await api().get('/api/security/emails').set(bearer(managerU))).status).toBe(403);
    const test = await api().post('/api/security/test-email').set(bearer(adminU));
    expect(test.body.status).toBe('SKIPPED');
  });

  it('ответы с персональными данными не кэшируются', async () => {
    const c = await makeClient();
    const res = await api().get('/api/my/orders').set(bearer(c));
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
