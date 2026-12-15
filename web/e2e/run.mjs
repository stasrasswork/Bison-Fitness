import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { tmpdir } from 'node:os';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const API = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Demo123!';
const here = path.dirname(fileURLToPath(import.meta.url));
const DOCS = process.env.DOCS_DIR ?? path.resolve(here, '../../../bison-fitness-aux/docs');
const SHOTS = path.join(DOCS, 'screenshots');
mkdirSync(SHOTS, { recursive: true });

const RUN = String(Date.now() % 1000000);
const CLIENT_EMAIL = 'e2e.' + RUN + '@bison.fit';
const CLIENT_NAME = 'Тестов Евгений ' + RUN;
const results = [];
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

async function step(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - started });
    console.log('PASS', name);
  } catch (e) {
    results.push({
      name,
      ok: false,
      ms: Date.now() - started,
      error: String(e?.message ?? e).split('\n')[0],
    });
    console.log(
      'FAIL',
      name,
      '-',
      String(e?.message ?? e)
        .split('\n')
        .slice(0, 4)
        .join(' | '),
    );
  }
}

const shot = (page, name, full = false) =>
  page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: full });

async function apiLogin(email) {
  const res = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  return (await res.json()).accessToken;
}
async function apiGet(token, p) {
  const res = await fetch(API + p, { headers: { Authorization: 'Bearer ' + token } });
  return res.json();
}

// Staff (admin, manager) have their own sign-in page; the client portal refuses them.
const isStaff = (email) => /^(admin|manager)@/.test(email);
async function login(page, email) {
  await page.goto(BASE + (isStaff(email) ? '/admin/login' : '/login'));
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await page.waitForURL((u) => !/^\/(admin\/)?login/.test(u.pathname));
}
async function logout(page) {
  const burger = page.getByRole('button', { name: /Открыть меню/ });
  if (await burger.isVisible()) await burger.click();
  await page.getByRole('button', { name: 'Выйти' }).click();
  await page.waitForURL(BASE + '/');
}
const byLabel = (scope, text) =>
  scope
    .locator('label')
    .filter({
      has: (typeof scope.page === 'function' ? scope.page() : scope).locator('span.field-label', {
        hasText: new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( \\*)?$'),
      }),
    })
    .locator('input, select, textarea')
    .first();
const toast = (page, text) => page.locator('.toast', { hasText: text }).first();

const plans = await (await fetch(API + '/memberships')).json();
const plan =
  [...plans]
    .filter((p) => p.visitsTotal === null)
    .sort((a, b) => b.services.length - a.services.length)[0] ?? plans[0];

const browser = await chromium.launch();
const newCtx = (viewport = DESKTOP) =>
  browser.newContext({
    viewport,
    locale: 'ru-RU',
    timezoneId: 'Europe/Minsk',
    acceptDownloads: true,
  });

// ---------------------------------------------------------------- guest
{
  const ctx = await newCtx();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await step('guest: home page', async () => {
    await page.goto(BASE + '/');
    await page.getByRole('heading', { name: /Сила стада/ }).waitFor();
    assert.equal(await page.title(), 'Bison Fitness');
    await page.locator('.workout-card').first().waitFor();
    await shot(page, '01-home', true);
  });

  await step('guest: schedule catalog with filters', async () => {
    await page.goto(BASE + '/workouts');
    await page.locator('.workout-card').first().waitFor();
    const before = await page.locator('.workout-card').count();
    const typeSelect = page.getByLabel('Тип тренировки');
    await typeSelect.selectOption({ index: 1 });
    await page.getByLabel('Только со свободными местами').check();
    await page.waitForTimeout(600);
    const after = await page.locator('.workout-card').count();
    assert.ok(after <= before, 'filters narrow the list');
    await shot(page, '02-workouts-catalog-filters', true);
  });

  await step('guest: workout card with free seats', async () => {
    await page.goto(BASE + '/workouts');
    await page.getByLabel('Только со свободными местами').check();
    await page.locator('.workout-title').first().click();
    await page.getByRole('heading', { name: 'Свободные места' }).waitFor();
    await page.getByRole('link', { name: 'Войти для записи' }).waitFor();
    await shot(page, '03-workout-detail');
  });

  await step('guest: memberships catalog', async () => {
    await page.goto(BASE + '/memberships');
    await page.locator('.plan').first().waitFor();
    assert.ok((await page.getByText('Безлимит').count()) > 0);
    await shot(page, '04-memberships-catalog', true);
  });

  await step('guest: login form and invalid credentials', async () => {
    await page.goto(BASE + '/login');
    await page.getByLabel('E-mail').fill('nobody@bison.fit');
    await page.getByLabel('Пароль', { exact: true }).fill('WrongPass1');
    await page.getByRole('button', { name: 'Войти', exact: true }).click();
    await page
      .getByRole('alert')
      .filter({ hasText: /Неверн/ })
      .waitFor();
    await shot(page, '05-login-error');
  });

  await step('guest: protected route redirects to login, 403 and 404 pages', async () => {
    await page.goto(BASE + '/cabinet/memberships');
    await page.waitForURL('**/login');
    await page.goto(BASE + '/no-such-page');
    await page.getByRole('heading', { name: 'Страница не найдена' }).waitFor();
    await shot(page, '24-404');
  });

  // ------------------------------------------------------------ new client
  const email = CLIENT_EMAIL;
  await step('client: registration validation', async () => {
    await page.goto(BASE + '/register');
    await page.locator('input[name=fullName]').fill('Те');
    await page.locator('input[name=email]').fill('bad-email');
    await page.locator('input[name=password]').fill('short');
    await page.locator('input[name=confirm]').fill('other');
    await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
    await page.getByText('Введите корректный e-mail').waitFor();
    await page.getByText('Пароли не совпадают').waitFor();
    await shot(page, '06-register-validation');
  });

  await step('client: registration and automatic sign-in', async () => {
    await page.locator('input[name=fullName]').fill(CLIENT_NAME);
    await page.locator('input[name=email]').fill(email);
    await page.locator('input[name=phone]').fill('+375291112233');
    await page.locator('input[name=password]').fill('Passw0rdE2E');
    await page.locator('input[name=confirm]').fill('Passw0rdE2E');
    await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
    await page.waitForURL('**/cabinet/memberships');
    await page.getByText('У вас пока нет абонементов').waitFor();
    await shot(page, '07-cabinet-empty');
  });

  await step('client: booking without membership gives readable error', async () => {
    await page.goto(BASE + '/workouts');
    await page.getByRole('button', { name: 'Записаться', exact: true }).first().click();
    const t = page.locator('.toast-error');
    await t.waitFor();
    const text = await t.innerText();
    assert.ok(/абонемент/i.test(text), text);
    await shot(page, '08-booking-error');
  });

  await step('client: demo payment failure, then success (purchase)', async () => {
    await page.goto(BASE + '/memberships');
    await page
      .locator('.plan', { has: page.getByRole('heading', { name: plan.name, exact: true }) })
      .getByRole('button', { name: 'Купить' })
      .click();
    await page.getByRole('dialog').waitFor();
    await shot(page, '09-payment-modal');
    await page.getByRole('button', { name: 'Имитировать отказ банка' }).click();
    await page.getByRole('dialog').getByRole('alert').waitFor();
    await shot(page, '10-payment-failed');
    await page.getByRole('button', { name: 'Оплата успешна' }).click();
    await page.waitForURL('**/cabinet/memberships');
    await page.getByRole('heading', { name: plan.name, exact: true }).waitFor();
    await page.getByText('Действует').first().waitFor();
    await shot(page, '11-my-memberships');
  });

  let bookedTitle = '';
  await step('client: booking a workout from the schedule', async () => {
    await page.goto(BASE + '/workouts');
    await page.getByRole('button', { name: 'Вперёд' }).click();
    await page.getByLabel('Только со свободными местами').check();
    const card = page
      .locator('.workout-card', {
        has: page.getByRole('button', { name: 'Записаться', exact: true }),
      })
      .first();
    await card.waitFor();
    bookedTitle = await card.locator('.workout-title').innerText();
    await card.getByRole('button', { name: 'Записаться', exact: true }).click();
    await toast(page, 'Вы записаны').waitFor();
    await page.locator('.workout-card', { hasText: 'Вы записаны' }).first().waitFor();
    await shot(page, '12-booking-success');
  });

  await step('client: my bookings list and cancellation', async () => {
    await page.goto(BASE + '/cabinet/bookings');
    await page.getByRole('link', { name: bookedTitle }).first().waitFor();
    await shot(page, '13-my-bookings');
    await page.getByRole('button', { name: 'Отменить', exact: true }).first().click();
    await page.getByRole('dialog').waitFor();
    await shot(page, '14-cancel-confirm');
    await page.getByRole('dialog').getByRole('button', { name: 'Отменить запись' }).click();
    await toast(page, 'Запись отменена').waitFor();
    await page.getByText('Записей нет').waitFor();
  });

  await step('client: freeze too long is rejected, valid freeze and unfreeze', async () => {
    await page.goto(BASE + '/cabinet/memberships');
    await page.getByRole('button', { name: 'Заморозить' }).click();
    await byLabel(page, 'Количество дней').fill('90');
    await page.getByRole('dialog').getByRole('button', { name: 'Заморозить' }).click();
    await page.getByRole('dialog').getByRole('alert').waitFor();
    await shot(page, '15-freeze-error');
    await byLabel(page, 'Количество дней').fill('7');
    await page.getByRole('dialog').getByRole('button', { name: 'Заморозить' }).click();
    await toast(page, 'Абонемент заморожен').waitFor();
    await page.getByText('Заморожен', { exact: true }).first().waitFor();
    await page.getByRole('button', { name: 'История заморозок' }).click();
    await page.getByText('Идёт').waitFor();
    await shot(page, '16-membership-frozen');
    await page.getByRole('button', { name: 'Разморозить' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Разморозить' }).click();
    await toast(page, 'Абонемент разморожен').waitFor();
    await page.getByText('Действует').first().waitFor();
  });

  await step('client: renewal and payment history', async () => {
    await page.goto(BASE + '/cabinet/memberships');
    await page.getByRole('button', { name: 'Продлить' }).click();
    await page.getByRole('button', { name: 'Оплата успешна' }).click();
    await toast(page, 'Абонемент продлён').waitFor();
    await page.goto(BASE + '/cabinet/payments');
    await page.getByText('Продление').first().waitFor();
    await page.getByText('Ошибка').first().waitFor();
    await shot(page, '17-my-payments');
  });

  await step('client: profile edit and password change', async () => {
    await page.goto(BASE + '/cabinet/profile');
    await byLabel(page, 'ФИО').fill(CLIENT_NAME + ' Младший');
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await toast(page, 'Профиль сохранён').waitFor();
    await byLabel(page, 'Текущий пароль').fill('Passw0rdE2E');
    await byLabel(page, 'Новый пароль').fill('Passw0rdE2E2');
    await byLabel(page, 'Повторите новый пароль').fill('Passw0rdE2E2');
    await page.getByRole('button', { name: 'Изменить пароль' }).click();
    await toast(page, 'Пароль изменён').waitFor();
    await shot(page, '18-profile');
  });

  await step('client: sign out; client cannot open admin area (403)', async () => {
    await page.goto(BASE + '/admin/clients');
    await page.getByRole('heading', { name: 'Доступ запрещён' }).waitFor();
    await shot(page, '23-403');
    await logout(page);
  });

  await step('client: seeded client has visit history', async () => {
    await login(page, 'client01@bison.fit');
    await page.goto(BASE + '/cabinet/visits');
    await page.locator('.table tbody tr').first().waitFor();
    await shot(page, '19-my-visits');
    await page.goto(BASE + '/cabinet/memberships');
    await page.locator('.cm').first().waitFor();
    await logout(page);
  });

  await step('no uncaught page errors on guest/client pages', async () =>
    assert.deepEqual(errors, []),
  );
  await ctx.close();
}

// ---------------------------------------------------------------- trainer
{
  const ctx = await newCtx();
  const page = await ctx.newPage();
  const token = await apiLogin('trainer1@bison.fit');
  const from = new Date(Date.now() - 20 * 86400000).toISOString();
  const list = await apiGet(
    token,
    '/trainer/workouts?pageSize=100&from=' +
      encodeURIComponent(from) +
      '&to=' +
      encodeURIComponent(new Date().toISOString()),
  );
  let target = null;
  for (const w of [...list.items].reverse()) {
    if (w.status === 'CANCELLED' || w.booked === 0) continue;
    const roster = await apiGet(token, '/workouts/' + w.id + '/roster');
    const marked = roster.items.filter((i) => i.status === 'BOOKED' && i.visit);
    if (marked.length >= 1) {
      target = { id: w.id, name: marked[0].clientName };
      break;
    }
  }

  await step('trainer: sign in and own schedule', async () => {
    await login(page, 'trainer1@bison.fit');
    await page.waitForURL('**/trainer');
    await page.locator('.workout-card').first().waitFor();
    await shot(page, '20-trainer-schedule', true);
  });

  await step('trainer: roster and attendance marks', async () => {
    assert.ok(target, 'a past workout with a marked booking exists in seed data');
    await page.goto(BASE + '/trainer/workouts/' + target.id);
    const row = page.locator('tr', { hasText: target.name });
    await row.waitFor();
    await shot(page, '21-trainer-roster');
    await row.getByRole('button', { name: 'Снять отметку' }).click();
    await row.getByText('Не отмечено').waitFor();
    await shot(page, '22-trainer-attendance-cleared');
    await row.getByRole('button', { name: 'Не пришёл' }).click();
    await row.locator('.badge', { hasText: 'Не пришёл' }).waitFor();
    await row.getByRole('button', { name: 'Пришёл', exact: true }).click();
    await row.locator('.badge', { hasText: 'Пришёл' }).waitFor();
    await shot(page, '22b-trainer-attendance-marked');
  });

  await step('trainer: no admin or analytics access', async () => {
    await page.goto(BASE + '/analytics/summary');
    await page.getByRole('heading', { name: 'Доступ запрещён' }).waitFor();
  });
  await ctx.close();
}

// ---------------------------------------------------------------- admin
{
  const ctx = await newCtx();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const day = new Date(Date.now() + (60 + Math.floor(Math.random() * 300)) * 86400000)
    .toISOString()
    .slice(0, 10);

  await step('admin: sign in lands on dashboards', async () => {
    await login(page, 'admin@bison.fit');
    await page.waitForURL('**/analytics/summary');
    await page.locator('.stat').first().waitFor();
    await shot(page, '25-admin-summary', true);
  });

  await step('admin: reference data pages', async () => {
    const pages = [
      ['rooms', '26-admin-rooms'],
      ['services', '27-admin-services'],
      ['workout-types', '28-admin-workout-types'],
      ['trainers', '29-admin-trainers'],
      ['memberships', '30-admin-memberships'],
      ['users', '31-admin-users'],
    ];
    for (const [slug, name] of pages) {
      await page.goto(BASE + '/admin/dictionaries/' + slug);
      await page.locator('.table tbody tr').first().waitFor();
      await shot(page, name, true);
    }
  });

  await step('admin: create and edit a room', async () => {
    await page.goto(BASE + '/admin/dictionaries/rooms');
    await page.getByRole('button', { name: 'Добавить' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Создать' }).click();
    await page.getByText('Обязательное поле').first().waitFor();
    await byLabel(page, 'Название').fill('E2E зал ' + (Date.now() % 100000));
    await byLabel(page, 'Вместимость').fill('9');
    await shot(page, '32-admin-room-form');
    await page.getByRole('dialog').getByRole('button', { name: 'Создать' }).click();
    await toast(page, 'Запись создана').waitFor();
    const row = page.locator('tr', { hasText: 'E2E зал' }).first();
    await row.getByRole('button', { name: 'Удалить' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Удалить' }).click();
    await toast(page, 'Запись удалена').waitFor();
  });

  await step('admin: clients list and card', async () => {
    await page.goto(BASE + '/admin/clients');
    await page.locator('.table tbody tr').first().waitFor();
    await shot(page, '33-admin-clients', true);
    await byLabel(page, 'Поиск по ФИО или e-mail').fill('client05@');
    await page
      .locator('tr', { hasText: 'client05@bison.fit' })
      .first()
      .getByRole('link', { name: 'Карточка' })
      .click();
    await page.locator('.cm').first().waitFor();
    await shot(page, '34-admin-client-card', true);
  });

  await step('admin: issue a membership to a client (cash)', async () => {
    await page.goto(BASE + '/admin/clients');
    await byLabel(page, 'Поиск по ФИО или e-mail').fill(CLIENT_EMAIL);
    await page.locator('tr', { hasText: CLIENT_EMAIL }).first().waitFor();
    await page
      .locator('tr', { hasText: CLIENT_EMAIL })
      .first()
      .getByRole('link', { name: 'Карточка' })
      .click();
    await page.getByRole('button', { name: 'Оформить абонемент' }).click();
    await byLabel(page, 'Вид абонемента').selectOption(String(plan.id));
    await shot(page, '35-admin-issue-membership');
    await page.getByRole('dialog').getByRole('button', { name: 'Оформить' }).click();
    await toast(page, 'Абонемент оформлен').waitFor();
  });

  let created;
  await step('admin: create a workout', async () => {
    await page.goto(BASE + '/admin/schedule');
    await page.locator('label', { hasText: 'Дата недели' }).locator('input').fill(day);
    await page.getByRole('button', { name: 'Создать занятие' }).click();
    const dlg = page.getByRole('dialog');
    await byLabel(dlg, 'Тип тренировки').selectOption({ index: 1 });
    await byLabel(dlg, 'Зал').selectOption({ index: 1 });
    await byLabel(dlg, 'Тренер').selectOption({ index: 1 });
    await byLabel(dlg, 'Дата').fill(day);
    await byLabel(dlg, 'Начало').fill('06:00');
    await byLabel(dlg, 'Окончание').fill('07:00');
    created = {
      room: await byLabel(dlg, 'Зал').inputValue(),
      trainer: await byLabel(dlg, 'Тренер').inputValue(),
    };
    await shot(page, '36-admin-workout-form');
    await dlg.getByRole('button', { name: 'Создать' }).click();
    await toast(page, 'Занятие создано').waitFor();
    await page.locator('tr', { hasText: '06:00 - 07:00' }).first().waitFor();
    await shot(page, '37-admin-schedule-editor', true);
  });

  await step('admin: room overlap gives readable message', async () => {
    await page.getByRole('button', { name: 'Создать занятие' }).click();
    const dlg = page.getByRole('dialog');
    await byLabel(dlg, 'Тип тренировки').selectOption({ index: 2 });
    await byLabel(dlg, 'Зал').selectOption(created.room);
    const other = await byLabel(dlg, 'Тренер')
      .locator('option')
      .evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
    await byLabel(dlg, 'Тренер').selectOption(other.find((v) => v !== created.trainer));
    await byLabel(dlg, 'Дата').fill(day);
    await byLabel(dlg, 'Начало').fill('06:30');
    await byLabel(dlg, 'Окончание').fill('07:30');
    await dlg.getByRole('button', { name: 'Создать' }).click();
    const alert = dlg.getByRole('alert');
    await alert.waitFor();
    const text = await alert.innerText();
    assert.ok(/зал/i.test(text) && /занят/i.test(text), text);
    await shot(page, '38-admin-room-conflict');
    await byLabel(dlg, 'Зал')
      .selectOption({ index: 0 })
      .catch(() => undefined);
  });

  await step('admin: trainer overlap gives readable message', async () => {
    const dlg = page.getByRole('dialog');
    const rooms = await byLabel(dlg, 'Зал')
      .locator('option')
      .evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
    await byLabel(dlg, 'Зал').selectOption(rooms.find((v) => v !== created.room));
    await byLabel(dlg, 'Тренер').selectOption(created.trainer);
    await dlg.getByRole('button', { name: 'Создать' }).click();
    const alert = dlg.getByRole('alert');
    await page.waitForFunction(() =>
      /тренер/i.test(document.querySelector('[role=dialog] [role=alert]')?.textContent ?? ''),
    );
    const text = await alert.innerText();
    assert.ok(/тренер/i.test(text) && /занят/i.test(text), text);
    await shot(page, '39-admin-trainer-conflict');
    await dlg.getByRole('button', { name: 'Отмена' }).click();
  });

  await step('admin: book client on behalf of the client', async () => {
    const token = await apiLogin('admin@bison.fit');
    const week = new Date(Date.now() + 8 * 86400000).toISOString().slice(0, 10);
    const list = await apiGet(token, '/workouts?week=' + week + '&onlyFree=true');
    const target =
      list.items.find((w) => w.type.name !== 'Персональная тренировка') ?? list.items[0];
    await page.goto(BASE + '/admin/workouts/' + target.id);
    await page.getByRole('heading', { name: 'Записать клиента на занятие' }).waitFor();
    await byLabel(page, 'Клиент').selectOption({ label: CLIENT_NAME + ' Младший' });
    await page.getByRole('button', { name: 'Записать', exact: true }).click();
    await toast(page, 'Клиент записан').waitFor();
    await page.locator('tr', { hasText: CLIENT_NAME }).filter({ hasText: 'Записан' }).waitFor();
    await shot(page, '40-admin-roster-booking');
  });

  await step('admin: cancel a workout', async () => {
    await page.goto(BASE + '/admin/schedule');
    await page.locator('label', { hasText: 'Дата недели' }).locator('input').fill(day);
    const r2 = page.locator('tr', { hasText: '06:00 - 07:00' }).first();
    await r2.getByRole('button', { name: 'Отменить' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Отменить занятие' }).click();
    await toast(page, 'Занятие отменено').waitFor();
    await r2.getByText('Отменено').waitFor();
  });

  await step('admin: manual payment and refund', async () => {
    await page.goto(BASE + '/admin/payments');
    await page.locator('.table tbody tr').first().waitFor();
    await shot(page, '41-admin-payments', true);
    await page.getByRole('button', { name: 'Зарегистрировать платёж' }).click();
    const dlg = page.getByRole('dialog');
    await byLabel(dlg, 'Клиент').selectOption({ label: CLIENT_NAME + ' Младший' });
    await byLabel(dlg, 'Сумма, BYN').fill('45.50');
    await shot(page, '42-admin-payment-form');
    await dlg.getByRole('button', { name: 'Зарегистрировать' }).click();
    await toast(page, 'Платёж зарегистрирован').waitFor();
    const row = page.locator('tr', { hasText: '45,50' }).first();
    await row.getByRole('button', { name: 'Возврат' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Выполнить возврат' }).click();
    await toast(page, 'Возврат выполнен').waitFor();
    await row.getByText('Возвращён').waitFor();
  });

  await step('admin: settings and bookings list', async () => {
    await page.goto(BASE + '/admin/settings');
    await page.locator('.setting-row').first().waitFor();
    await shot(page, '43-admin-settings');
    await page.goto(BASE + '/admin/bookings');
    await page.locator('.table tbody tr').first().waitFor();
    await shot(page, '44-admin-bookings');
  });

  await step('admin: dashboards render', async () => {
    for (const [slug, name, marker] of [
      ['hall-load', '45-analytics-hall-load', 'Тепловая карта'],
      ['trainer-load', '46-analytics-trainers', 'по тренерам'],
      ['churn', '47-analytics-churn', 'Динамика доли оттока по месяцам'],
      ['sales', '48-analytics-sales', 'Выручка по периодам'],
      ['attendance', '49-analytics-attendance', 'Посещения по периодам'],
    ]) {
      await page.goto(BASE + '/analytics/' + slug);
      await page.getByText(marker).first().waitFor();
      await page.waitForTimeout(300);
      await shot(page, name, true);
    }
  });

  await step('admin: CSV export downloads with authorization', async () => {
    await page.goto(BASE + '/analytics/sales');
    await page.getByText('Выручка по периодам').first().waitFor();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Скачать CSV' }).click(),
    ]);
    const file = await download.path();
    const { readFileSync } = await import('node:fs');
    const content = readFileSync(file, 'utf8');
    assert.ok(content.charCodeAt(0) === 0xfeff, 'UTF-8 BOM');
    assert.ok(content.split('\n').length > 1);
  });

  await step('no uncaught page errors in admin area', async () => assert.deepEqual(errors, []));
  await ctx.close();
}

// ---------------------------------------------------------------- manager
{
  const ctx = await newCtx();
  const page = await ctx.newPage();
  await step('manager: dashboards are read-only', async () => {
    await login(page, 'manager@bison.fit');
    await page.waitForURL('**/analytics/summary');
    await page.locator('.stat').first().waitFor();
    await shot(page, '50-manager-summary', true);
    const forbidden =
      /^(Записаться|Создать|Добавить|Изменить|Удалить|Отменить|Оформить|Продлить|Зарегистрировать)/;
    for (const slug of ['summary', 'hall-load', 'trainer-load', 'churn', 'sales', 'attendance']) {
      await page.goto(BASE + '/analytics/' + slug);
      await page.locator('.viz, .stat').first().waitFor();
      const names = await page.getByRole('button').allInnerTexts();
      assert.deepEqual(
        names.filter((n) => forbidden.test(n.trim())),
        [],
        slug,
      );
    }
    await page.goto(BASE + '/analytics/hall-load');
    await page.locator('.viz svg').first().waitFor();
    await page.locator('.viz svg rect').nth(40).hover();
    await shot(page, '51-manager-heatmap-tooltip');
  });

  await step('manager: settings are view-only; schedule shows no booking buttons', async () => {
    await page.goto(BASE + '/settings');
    await page.locator('.setting-row').first().waitFor();
    assert.equal(await page.getByRole('button', { name: 'Сохранить' }).count(), 0);
    await page.goto(BASE + '/workouts');
    await page.locator('.workout-card').first().waitFor();
    assert.equal(await page.getByRole('button', { name: 'Записаться' }).count(), 0);
  });

  await step('manager: admin pages and API writes are forbidden', async () => {
    await page.goto(BASE + '/admin/schedule');
    await page.getByRole('heading', { name: 'Доступ запрещён' }).waitFor();
    const token = await apiLogin('manager@bison.fit');
    const res = await fetch(API + '/rooms', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'x', capacity: 1 }),
    });
    assert.equal(res.status, 403);
  });
  await ctx.close();
}

// ---------------------------------------------------------------- token refresh
{
  const ctx = await newCtx();
  const page = await ctx.newPage();
  await step('session: expired access token is refreshed transparently', async () => {
    await login(page, 'client01@bison.fit');
    await page.goto(BASE + '/cabinet/memberships');
    await page.locator('.cm').first().waitFor();
    let refreshCalls = 0;
    page.on('request', (r) => {
      if (r.url().endsWith('/api/auth/refresh')) refreshCalls += 1;
    });
    let rejected = false;
    await page.route('**/api/payments/my*', async (route) => {
      if (!rejected) {
        rejected = true;
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'TOKEN_EXPIRED', message: 'Срок действия токена истёк' },
          }),
        });
      } else await route.continue();
    });
    await page.getByRole('link', { name: 'Платежи' }).click();
    await page
      .getByRole('heading', { name: 'История платежей' })
      .waitFor({ timeout: 8000 })
      .catch(async (e) => {
        await page.screenshot({ path: path.join(tmpdir(), 'bison-e2e-fail.png') });
        throw e;
      });
    await page.locator('.table').first().waitFor();
    assert.equal(await page.locator('.state-error').count(), 0);
    assert.equal(refreshCalls, 1);
    await page.reload();
    await page
      .getByRole('heading', { name: 'История платежей' })
      .waitFor({ timeout: 8000 })
      .catch(async (e) => {
        await page.screenshot({ path: path.join(tmpdir(), 'bison-e2e-fail2.png') });
        throw e;
      });
    await page.locator('.table').first().waitFor();
  });
  await ctx.close();
}

// ---------------------------------------------------------------- mobile
{
  const ctx = await newCtx(MOBILE);
  const page = await ctx.newPage();
  await step('mobile: burger menu and schedule', async () => {
    await page.goto(BASE + '/');
    await page.getByRole('button', { name: 'Открыть меню' }).click();
    await shot(page, '52-mobile-menu');
    await page.getByRole('link', { name: 'Расписание', exact: true }).click();
    await page.locator('.workout-card').first().waitFor();
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      'no horizontal page scroll',
    );
    await shot(page, '53-mobile-schedule');
  });
  await step('mobile: client cabinet and login', async () => {
    await login(page, 'client03@bison.fit');
    await page.locator('.cm').first().waitFor();
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      'no horizontal page scroll',
    );
    await shot(page, '54-mobile-cabinet');
    await page.goto(BASE + '/cabinet/bookings');
    await page.locator('.table, .state-empty').first().waitFor();
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      'no horizontal page scroll',
    );
    await shot(page, '55-mobile-bookings');
    await logout(page);
  });
  await step('mobile: manager dashboards', async () => {
    await login(page, 'manager@bison.fit');
    await page.goto(BASE + '/analytics/hall-load');
    await page.locator('.viz svg').first().waitFor();
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      'no horizontal page scroll',
    );
    await shot(page, '56-mobile-hall-load', true);
  });
  await ctx.close();
}

await browser.close();

const failed = results.filter((r) => !r.ok);
const md = [
  '# Результат e2e-прогона Bison Fitness',
  '',
  'Дата: ' + new Date().toISOString(),
  '',
  'Всего сценариев: ' +
    results.length +
    ', успешно: ' +
    (results.length - failed.length) +
    ', с ошибкой: ' +
    failed.length,
  '',
  '| Сценарий | Результат | мс |',
  '|---|---|---|',
  ...results.map(
    (r) => '| ' + r.name + ' | ' + (r.ok ? 'PASS' : 'FAIL: ' + r.error) + ' | ' + r.ms + ' |',
  ),
].join('\n');
writeFileSync(path.join(here, 'last-run.md'), md + '\n');
console.log('\n' + results.length + ' steps, ' + failed.length + ' failed');
process.exit(failed.length ? 1 : 0);
