import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  admin,
  api,
  baseType,
  bearer,
  closeRedis,
  flushRedis,
  makeClient,
  makeMembership,
  prisma,
  startRedis,
  uid,
  type TestUser,
} from './helpers.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { expireMembershipsJob } from '../src/jobs/scheduler.js';

let adminU: TestUser;
beforeAll(async () => {
  await startRedis();
  adminU = await admin();
});
afterAll(async () => {
  await closeRedis();
});

const INJECTIONS = [
  'id; DROP TABLE users; --',
  'id desc, (SELECT pg_sleep(5))',
  '1 OR 1=1',
  "' OR '1'='1",
  'fullName"; DELETE FROM clients; --',
];

async function tablesIntact(): Promise<void> {
  const rows = await prisma.$queryRaw<
    Array<{ n: number }>
  >`SELECT (SELECT COUNT(*) FROM users)::int + (SELECT COUNT(*) FROM clients)::int AS n`;
  expect(rows[0].n).toBeGreaterThan(40);
}

describe('Защита от SQL-инъекций (H10)', () => {
  it('sort и order принимают только значения белого списка (422), таблицы целы', async () => {
    for (const inj of INJECTIONS) {
      for (const path of ['/api/users', '/api/clients', '/api/payments', '/api/bookings']) {
        const res = await api().get(path).query({ sort: inj }).set(bearer(adminU));
        expect(res.status, `${path} ${inj}`).toBe(422);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      }
      const order = await api().get('/api/users').query({ order: inj }).set(bearer(adminU));
      expect(order.status).toBe(422);
    }
    await tablesIntact();
  });

  it('сортировка аналитики и groupBy вне белого списка отклоняются', async () => {
    for (const inj of INJECTIONS) {
      expect(
        (await api().get('/api/analytics/trainer-load').query({ sort: inj }).set(bearer(adminU)))
          .status,
      ).toBe(422);
      expect(
        (await api().get('/api/analytics/churn').query({ sort: inj }).set(bearer(adminU))).status,
      ).toBe(422);
      expect(
        (await api().get('/api/analytics/sales').query({ groupBy: inj }).set(bearer(adminU)))
          .status,
      ).toBe(422);
    }
    await tablesIntact();
  });

  it('фильтры: числовые идентификаторы и даты валидируются, строковый поиск параметризован', async () => {
    for (const inj of INJECTIONS) {
      expect((await api().get('/api/workouts').query({ typeId: inj })).status).toBe(422);
      expect((await api().get('/api/workouts').query({ roomId: inj })).status).toBe(422);
      expect((await api().get('/api/workouts').query({ week: inj })).status).toBe(422);
      expect(
        (await api().get('/api/analytics/hall-load').query({ from: inj }).set(bearer(adminU)))
          .status,
      ).toBe(422);
    }
    const started = Date.now();
    const search = await api()
      .get('/api/clients')
      .query({ search: "'; SELECT pg_sleep(3); --" })
      .set(bearer(adminU));
    expect(search.status).toBe(200);
    expect(search.body.items).toHaveLength(0);
    expect(Date.now() - started).toBeLessThan(2500);
    const all = await api().get('/api/users').query({ search: "' OR 1=1 --" }).set(bearer(adminU));
    expect(all.body.items).toHaveLength(0);
    await tablesIntact();
  });

  it('SQL в теле запроса сохраняется как данные и не выполняется', async () => {
    const name = `Robert'); DROP TABLE users;-- ${uid()}`;
    const res = await api()
      .post('/api/services')
      .set(bearer(adminU))
      .send({ name, description: "x'; DROP TABLE services; --" });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe(name);
    const login = await api()
      .post('/api/auth/login')
      .send({ email: "admin@bison.fit' OR '1'='1", password: 'x' });
    expect(login.status).toBe(422);
    await tablesIntact();
  });
});

describe('CSV-экспорт: экранирование и формульная инъекция', () => {
  it('имя с запятой, кавычками, переводом строки и формулой экспортируется безопасно', async () => {
    const unique = uid();
    const evil = `=HYPERLINK("http://evil/${unique}","x"), @y\nline2`;
    const res = await api()
      .post('/api/trainers')
      .set(bearer(adminU))
      .send({
        email: `csv_${unique}@test.fit`,
        password: 'Secret123',
        fullName: evil,
        specialization: 'CSV',
      });
    expect(res.status).toBe(201);
    const csv = await api().get('/api/analytics/trainer-load/export.csv').set(bearer(adminU));
    expect(csv.status).toBe(200);
    const expected = `"'=HYPERLINK(""http://evil/${unique}"",""x""), @y\nline2"`;
    expect(csv.text).toContain(expected);
    expect(csv.text).not.toContain(`\n=HYPERLINK`);
  });

  it('защита от формул для значений, начинающихся с +, - и @, в экспорте оттока', async () => {
    const { serviceId } = await baseType();
    const c = await makeClient('-2+3 @cmd');
    await makeMembership(c.clientId!, serviceId, {
      startOffsetDays: -90,
      endOffsetDays: -60,
      status: 'EXPIRED',
    });
    await flushRedis();
    const csv = await api().get('/api/analytics/churn/export.csv').set(bearer(adminU));
    expect(csv.text).toContain(`'-2+3 @cmd`);
  });
});

describe('Прочая безопасность', () => {
  it('rate limit на вход: после лимита 429 в едином формате', async () => {
    const previous = env.RATE_LIMIT_LOGIN_MAX;
    env.RATE_LIMIT_LOGIN_MAX = 3;
    try {
      const limited = request(createApp());
      const codes: number[] = [];
      for (let i = 0; i < 5; i += 1) {
        const r = await limited
          .post('/api/auth/login')
          .send({ email: 'admin@bison.fit', password: 'bad' });
        codes.push(r.status);
        if (r.status === 429) expect(r.body.error.code).toBe('TOO_MANY_REQUESTS');
      }
      expect(codes).toEqual([401, 401, 401, 429, 429]);
    } finally {
      env.RATE_LIMIT_LOGIN_MAX = previous;
    }
  });

  it('единый формат ошибок: некорректный JSON, лишняя роль при регистрации, заголовки безопасности', async () => {
    const bad = await api()
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": ');
    expect([bad.status, bad.body.error.code]).toEqual([400, 'BAD_REQUEST']);
    const res = await api().get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    const reg = await api()
      .post('/api/auth/register')
      .send({
        email: `h_${uid()}@test.fit`,
        password: 'Secret123',
        fullName: 'Хакер',
        role: 'ADMIN',
        isActive: true,
      });
    expect(reg.body.user.role).toBe('CLIENT');
    expect((await api().get('/api/docs/')).status).toBe(200);
    expect((await api().get('/api/openapi.json')).body.openapi).toBe('3.0.3');
  });

  it('пароли хранятся только в виде bcrypt-хэша', async () => {
    const row = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@bison.fit' } });
    expect(row.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(row.passwordHash).not.toContain('Demo123');
  });

  it('cron-задание expire_memberships переводит истёкшие абонементы и возвращает числа', async () => {
    const { serviceId } = await baseType();
    const c = await makeClient();
    const cm = await makeMembership(c.clientId!, serviceId, {
      startOffsetDays: -40,
      endOffsetDays: -3,
    });
    const result = await expireMembershipsJob();
    expect(result.expired).toBeGreaterThanOrEqual(1);
    expect((await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm } })).status).toBe(
      'EXPIRED',
    );
  });
});
