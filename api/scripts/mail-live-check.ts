/**
 * Live e-mail check against the running stack (not part of `npm test`, which mocks SMTP).
 *
 * Runs real scenarios that send letters to the client's address: registration (only if the
 * account does not exist yet), password reset, password change (there and back), a paid order
 * with a PDF receipt, and an order refund. Then it reads the e-mail log through the
 * administrator API and checks that every expected letter has status SENT.
 * SENT means the SMTP server accepted the letter; the final inbox delivery is up to the
 * recipient's mail provider.
 *
 * Usage (stack running, e.g. `docker compose up -d`):
 *   MAIL_TEST_EMAIL=pupokloh1@gmail.com \
 *   MAIL_TEST_PASSWORD=<current password> \
 *   MAIL_TEST_NEW_PASSWORD=<temporary password> \
 *   MAIL_ADMIN_EMAIL=admin@bison.fit MAIL_ADMIN_PASSWORD=<admin password> \
 *   npm run mail:live
 *
 * Optional: API_URL (default http://localhost/api).
 * The client's password ends up unchanged (MAIL_TEST_PASSWORD).
 */

const API = (process.env.API_URL ?? 'http://localhost/api').replace(/\/$/, '');

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
}

const CLIENT_EMAIL = required('MAIL_TEST_EMAIL');
const CLIENT_PASSWORD = required('MAIL_TEST_PASSWORD');
const CLIENT_NEW_PASSWORD = required('MAIL_TEST_NEW_PASSWORD');
const ADMIN_EMAIL = required('MAIL_ADMIN_EMAIL');
const ADMIN_PASSWORD = required('MAIL_ADMIN_PASSWORD');

interface Json {
  [key: string]: unknown;
}

async function call(
  method: string,
  path: string,
  options: { body?: unknown; token?: string } = {},
): Promise<{ status: number; data: unknown }> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

/** Response body as an object (null when the body is not a JSON object). */
const asObject = (data: unknown): Json | null =>
  data !== null && typeof data === 'object' && !Array.isArray(data) ? (data as Json) : null;

function expectStatus(label: string, actual: number, allowed: number[]): void {
  if (!allowed.includes(actual)) throw new Error(`${label}: HTTP ${actual} (ожидалось ${allowed.join(' или ')})`);
  console.log(`  ✓ ${label}: HTTP ${actual}`);
}

async function login(email: string, password: string, portal: 'client' | 'staff'): Promise<string> {
  const res = await call('POST', '/auth/login', { body: { email, password, portal } });
  expectStatus(`вход (${portal})`, res.status, [200]);
  const token = asObject(res.data)?.accessToken;
  if (typeof token !== 'string') throw new Error('В ответе входа нет accessToken');
  return token;
}

interface EmailRow {
  id: number;
  toEmail: string;
  template: string;
  status: 'SENT' | 'FAILED' | 'SKIPPED';
  error: string | null;
}

async function emailRows(adminToken: string, search: string): Promise<EmailRow[]> {
  const res = await call(
    'GET',
    `/security/emails?search=${encodeURIComponent(search)}&pageSize=100`,
    { token: adminToken },
  );
  expectStatus('журнал писем', res.status, [200]);
  return ((asObject(res.data)?.items as EmailRow[] | undefined) ?? []).filter(
    (row) => row.toEmail.toLowerCase() === CLIENT_EMAIL.toLowerCase(),
  );
}

async function main(): Promise<number> {
  console.log(`Проверка писем на ${CLIENT_EMAIL} через ${API}`);
  const adminToken = await login(ADMIN_EMAIL, ADMIN_PASSWORD, 'staff');
  const before = await emailRows(adminToken, CLIENT_EMAIL);
  const baseline = Math.max(0, ...before.map((row) => row.id));
  const expected = new Set<string>();

  console.log('1. Регистрация клиента (если аккаунта ещё нет)');
  const reg = await call('POST', '/auth/register', {
    body: { email: CLIENT_EMAIL, password: CLIENT_PASSWORD, fullName: 'Тестовый Клиент', locale: 'ru' },
  });
  expectStatus('регистрация', reg.status, [201, 409]);
  if (reg.status === 201) expected.add('welcome');

  console.log('2. Сброс пароля (ссылка на почту)');
  expectStatus(
    'запрос сброса',
    (await call('POST', '/auth/forgot-password', { body: { email: CLIENT_EMAIL } })).status,
    [204],
  );
  expected.add('password_reset');

  console.log('3. Смена пароля туда и обратно (письмо о смене)');
  let token = await login(CLIENT_EMAIL, CLIENT_PASSWORD, 'client');
  expectStatus(
    'смена на временный',
    (
      await call('POST', '/auth/change-password', {
        token,
        body: { currentPassword: CLIENT_PASSWORD, newPassword: CLIENT_NEW_PASSWORD },
      })
    ).status,
    [204],
  );
  token = await login(CLIENT_EMAIL, CLIENT_NEW_PASSWORD, 'client');
  expectStatus(
    'возврат исходного пароля',
    (
      await call('POST', '/auth/change-password', {
        token,
        body: { currentPassword: CLIENT_NEW_PASSWORD, newPassword: CLIENT_PASSWORD },
      })
    ).status,
    [204],
  );
  expected.add('password_changed');

  console.log('4. Оплаченный заказ с квитанцией PDF (демо-оплата)');
  token = await login(CLIENT_EMAIL, CLIENT_PASSWORD, 'client');
  const memberships = await call('GET', '/memberships');
  expectStatus('каталог абонементов', memberships.status, [200]);
  const list = Array.isArray(memberships.data) ? (memberships.data as Array<{ id: number; price: string; isActive: boolean }>) : [];
  const active = list
    .filter((m) => m.isActive)
    .sort((a, b) => Number(a.price) - Number(b.price));
  if (active.length === 0) throw new Error('Нет активных абонементов для заказа');
  expectStatus(
    `добавление в корзину (абонемент ${active[0].id})`,
    (await call('POST', '/my/cart/items', { token, body: { membershipId: active[0].id, quantity: 1 } })).status,
    [201, 200],
  );
  const checkout = await call('POST', '/my/cart/checkout', {
    token,
    body: { currency: 'BYN', payment: { simulate: 'success' } },
  });
  expectStatus('оформление заказа', checkout.status, [201]);
  const orderId = asObject(checkout.data)?.id;
  if (typeof orderId !== 'number') throw new Error('В ответе заказа нет id');
  expected.add('order_paid');

  console.log(`5. Возврат заказа ${orderId} администратором (письмо о возврате)`);
  expectStatus(
    'возврат',
    (await call('POST', `/orders/${orderId}/refund`, { token: adminToken, body: {} })).status,
    [200],
  );
  expected.add('order_refunded');

  console.log('6. Ожидание записей в журнале писем (до 40 с)');
  const deadline = Date.now() + 40_000;
  let fresh: EmailRow[] = [];
  for (;;) {
    fresh = (await emailRows(adminToken, CLIENT_EMAIL)).filter((row) => row.id > baseline);
    const done = [...expected].every((tpl) => fresh.some((row) => row.template === tpl && row.status !== 'SKIPPED'));
    if (done || Date.now() > deadline) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  console.log('\nРезультат:');
  let failed = 0;
  for (const tpl of expected) {
    const rows = fresh.filter((row) => row.template === tpl);
    const sent = rows.find((row) => row.status === 'SENT');
    if (sent) {
      console.log(`  ✓ ${tpl}: SENT (журнал #${sent.id})`);
    } else {
      failed++;
      const reason = rows[0]?.error ?? 'запись в журнале не появилась';
      console.log(`  ✗ ${tpl}: ${rows[0]?.status ?? 'нет записи'} — ${reason}`);
    }
  }
  console.log(
    failed === 0
      ? `\nВсе ${expected.size} письма приняты SMTP-сервером для ${CLIENT_EMAIL}.`
      : `\nНе отправлено: ${failed} из ${expected.size}.`,
  );
  return failed === 0 ? 0 : 1;
}

main()
  .then((code) => process.exit(code))
  .catch((err: unknown) => {
    console.error(`\nОшибка: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
