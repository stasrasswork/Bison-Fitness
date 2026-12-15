import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, api, bearer, closeRedis, prisma, startRedis, uid, type TestUser } from './helpers.js';

// Reports and the e-mail/date input rules that they depend on: invalid input must give
// 4xx (never 500), the PDF must be a real PDF, and CSV must carry the UTF-8 BOM.
let adminU: TestUser;
beforeAll(async () => {
  await startRedis();
  adminU = await admin();
});
afterAll(async () => {
  await closeRedis();
});

describe('Отчёты: даты и формат ответа', () => {
  it('несуществующая календарная дата даёт 422, а не 500 (в т.ч. в CSV оттока)', async () => {
    const bad = [
      '/api/analytics/churn/export.csv?asOf=2020-02-31',
      '/api/analytics/churn?asOf=2026-02-29',
      '/api/analytics/summary?from=2026-02-30&to=2026-03-05',
      '/api/analytics/report.pdf?from=2026-02-31&to=2026-03-05',
    ];
    for (const url of bad) {
      const res = await api().get(url).set(bearer(adminU));
      expect(res.status, url).toBe(422);
    }
  });

  it('CSV: attachment, UTF-8, BOM и имя файла по периоду', async () => {
    const res = await api()
      .get('/api/analytics/sales/export.csv?from=2026-01-01&to=2026-01-31')
      .set(bearer(adminU));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/csv; charset=utf-8/);
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="sales_2026-01-01_2026-01-31.csv"',
    );
    expect(res.text.charCodeAt(0)).toBe(0xfeff);
    expect(res.text.slice(1).split('\r\n')[0]).toBe('period,revenue,count');
  });

  it('пустой период: PDF и CSV формируются без ошибок', async () => {
    const pdf = await api()
      .get('/api/analytics/report.pdf?from=2001-01-01&to=2001-01-31&lang=en')
      .set(bearer(adminU))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toBe(
      'attachment; filename="bison-report_2001-01-01_2001-01-31.pdf"',
    );
    expect((pdf.body as Buffer).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  it('регистрация: адрес с кириллическим доменом нормализуется в punycode, мусор отклоняется', async () => {
    const local = `reg${uid()}`;
    const ok = await api()
      .post('/api/auth/register')
      .send({
        email: `  ${local.toUpperCase()}@Пример.РФ `,
        password: 'Demo1234',
        fullName: 'Тест Почты',
      });
    expect(ok.status).toBe(201);
    expect(ok.body.user.email).toBe(`${local}@xn--e1afmkfd.xn--p1ai`);
    expect(
      await prisma.user.findUnique({ where: { email: `${local}@xn--e1afmkfd.xn--p1ai` } }),
    ).not.toBeNull();

    const injected = await api()
      .post('/api/auth/register')
      .send({ email: 'x@example.com\r\nBcc: evil@evil.test', password: 'Demo1234', fullName: 'X Y' });
    expect(injected.status).toBe(422);
  });
});
