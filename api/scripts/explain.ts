import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Prisma } from '@prisma/client';
import { prisma } from '../src/config/prisma.js';
import { analyticsRepository } from '../src/repositories/analyticsRepository.js';
import { workoutRepository } from '../src/repositories/workoutRepository.js';
import {
  addDays,
  minskDayStart,
  parseDateOnly,
  toDateOnly,
  weekRange,
} from '../src/utils/dates.js';

const DOCS_DIR =
  process.env.DOCS_DIR ??
  fileURLToPath(new URL('../../../bison-fitness-aux/docs', import.meta.url));
const OUT = process.argv.includes('--write') ? path.join(DOCS_DIR, 'explain.md') : null;

interface Captured {
  text: string;
  values: unknown[];
}

const client = prisma as unknown as {
  $queryRaw: (q: Prisma.Sql, ...rest: unknown[]) => Promise<unknown>;
};
const original = client.$queryRaw.bind(prisma);

async function capture(run: () => Promise<unknown>): Promise<Captured> {
  let captured: Captured | null = null;
  client.$queryRaw = (q: Prisma.Sql) => {
    captured = { text: q.text, values: q.values };
    return original(q);
  };
  try {
    await run();
  } finally {
    client.$queryRaw = original;
  }
  if (!captured) throw new Error('SQL не перехвачен');
  return captured;
}

async function explain(q: Captured, noSeqScan: boolean): Promise<string> {
  const rows = await prisma.$transaction(async (tx) => {
    if (noSeqScan) await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off');
    return tx.$queryRawUnsafe<Array<{ 'QUERY PLAN': string }>>(
      `EXPLAIN (ANALYZE, BUFFERS) ${q.text}`,
      ...q.values,
    );
  });
  return rows.map((r) => r['QUERY PLAN']).join('\n');
}

const today = toDateOnly(new Date());
const from = minskDayStart(addDays(parseDateOnly(today), -29));
const to = minskDayStart(addDays(parseDateOnly(today), 1));
const yearFrom = minskDayStart(addDays(parseDateOnly(today), -365));
const week = weekRange(parseDateOnly(today));

const NOTES: Record<string, string> = {
  schedule:
    "Пояснение. Выборка недели идёт по индексу `idx_workouts_start_room` (Bitmap Index Scan по диапазону `start_time`), число занятых мест считается подзапросом `LATERAL` по `idx_bookings_workout_status` (Index Only Scan, `workout_id = w.id AND status = 'BOOKED'`), то есть только для занятий выбранной недели. Первоначальный вариант запроса соединял занятия с представлением `v_workout_free_seats`: планировщик агрегировал всю таблицу `bookings` (HashAggregate по 1181 занятию, Seq Scan по 1180 записям, 37 буферов, 2,157 мс), а не только занятия недели; после замены на `LATERAL` время выполнения на тех же данных составило 0,664 мс, и стоимость больше не растёт с размером таблицы записей. Представление остаётся в БД для проверок по одному занятию (`WHERE workout_id = ...`) и для сверки в тестах.",
  hall: 'Пояснение. Период ограничивается условием по `start_time`; это 392 из 1181 занятий (около трети таблицы), поэтому при настройках по умолчанию выбирается Seq Scan, а при запрещённом последовательном чтении - Bitmap Index Scan по `idx_workouts_start_room`; время почти одинаково. На больших объёмах (расписание за годы) выигрыш индекса растёт, так как условие отсекает основную часть таблицы. Подсчёт мест - Index Only Scan по `idx_bookings_workout_status` для каждого занятия периода. Группировка по залу, дню и часу (Europe/Minsk) выполняется HashAggregate/GroupAggregate над уже отобранными строками.',
  trainer:
    'Пояснение. CTE `wk` читает занятия периода (индекс `idx_workouts_start_room` при отключённом Seq Scan) и считает занятые места по `idx_bookings_workout_status`; `agg` и `uc` группируют по тренеру, тренеры без занятий сохраняются соединением LEFT JOIN. Подсчёт уникальных клиентов использует индекс `idx_bookings_workout_status` / `uq_bookings_active_client_workout`.',
  churn:
    'Пояснение. `churn_clients(current_date)` - функция на SQL, она вставляется в запрос (inline): для каждого клиента вызывается `churn_reason`, а последнее посещение берётся Index Scan Backward по `idx_visits_client_visited (client_id, visited_at)` с LIMIT 1 без сортировки. Абонементы клиента ищутся по `idx_client_memberships_client_status_end`, платежи - по `idx_payments_client_paid`. Число клиентов в оттоке (9 строк) мало, поэтому дальнейшие соединения выполняются в цикле по 9 строкам.',
  'churn-month':
    'Пояснение. Динамика считает `churn_clients(d)` и базу клиентов для 12 дат (концы месяцев) через `generate_series`: 12 вызовов функции по 40 клиентам. Это самый тяжёлый отчёт (порядка 10 мс на 40 клиентах, время растёт пропорционально числу клиентов и месяцев), поэтому он кэшируется на 1 час (`dash:churn:*`, TTL 3600 с). Внутри функции используются индексы `idx_visits_client_visited` и `idx_client_memberships_client_status_end`.',
  sales:
    "Пояснение. Фильтр `status = 'PAID' AND paid_at` соответствует частичному индексу `idx_payments_paid_at ... WHERE status = 'PAID'` (при запрещённом Seq Scan используется Index Scan по нему). Таблица платежей мала (44 строки), поэтому по умолчанию выбирается Seq Scan; при росте таблицы частичный индекс по `paid_at` отсекает платежи вне периода и непроведённые платежи.",
  attendance:
    'Пояснение. Для каждого занятия периода выполняются коррелированные подзапросы: записи - `idx_bookings_workout_status` (Index Only Scan), посещения - `idx_visits_workout` (Index Scan), поиск непомеченных записей - Bitmap Index Scan по `idx_bookings_workout_status` и Index Scan по `idx_visits_workout`. Группировка по дню (Europe/Minsk) выполняется над отобранными занятиями; результат кэшируется на 10 минут.',
};

interface Item {
  key: string;
  title: string;
  run: () => Promise<unknown>;
}

const items: Item[] = [
  {
    key: 'schedule',
    title: 'Расписание недели (GET /api/workouts?week=)',
    run: () => workoutRepository.list({ from: week.fromInstant, to: week.toInstant }),
  },
  {
    key: 'hall',
    title: 'Загрузка залов: ячейки день x час x зал за 30 дней',
    run: () => analyticsRepository.hallCells({ fromInstant: from, toInstant: to }),
  },
  {
    key: 'trainer',
    title: 'Загрузка тренеров за 30 дней',
    run: () =>
      analyticsRepository.trainerLoad(
        { fromInstant: from, toInstant: to },
        'workoutsCount',
        'desc',
      ),
  },
  {
    key: 'churn',
    title: 'Отчёт по оттоку: список клиентов (churn_clients)',
    run: () => analyticsRepository.churnList(today, 'daysSinceVisit', 'desc'),
  },
  {
    key: 'churn-month',
    title: 'Отчёт по оттоку: динамика по 12 месяцам',
    run: () => analyticsRepository.churnByMonth(today, 12),
  },
  {
    key: 'sales',
    title: 'Продажи за год по неделям',
    run: () => analyticsRepository.salesSeries({ fromInstant: yearFrom, toInstant: to }, 'week'),
  },
  {
    key: 'attendance',
    title: 'Посещаемость за 30 дней по дням',
    run: () => analyticsRepository.attendanceSeries({ fromInstant: from, toInstant: to }, 'day'),
  },
];

async function main(): Promise<void> {
  await prisma.$executeRawUnsafe('ANALYZE');
  const counts = await prisma.$queryRaw<Array<{ t: string; n: number }>>`
    SELECT 'workouts' AS t, COUNT(*)::int AS n FROM workouts UNION ALL SELECT 'bookings', COUNT(*)::int FROM bookings
    UNION ALL SELECT 'visits', COUNT(*)::int FROM visits UNION ALL SELECT 'payments', COUNT(*)::int FROM payments
    UNION ALL SELECT 'client_memberships', COUNT(*)::int FROM client_memberships UNION ALL SELECT 'clients', COUNT(*)::int FROM clients`;
  const version = (await prisma.$queryRaw<Array<{ version: string }>>`SELECT version()`)[0].version;

  const parts: string[] = [
    '# EXPLAIN (ANALYZE, BUFFERS) тяжёлых запросов',
    '',
    `Дата: ${new Date().toISOString()}. Скрипт: \`api/scripts/explain.ts\` (\`npm run explain -- --write\`). СУБД: ${version}.`,
    '',
    `Данные seed: ${counts.map((c) => `${c.t} - ${c.n}`).join(', ')}. Перед замером выполнен \`ANALYZE\`. Тексты запросов - ровно те, что выполняет API (параметры подставлены драйвером: \`$1\`, \`$2\` ...). Для каждого запроса приведён реальный план при настройках по умолчанию; для таблиц небольшого размера планировщик справедливо выбирает последовательное чтение, поэтому для наглядности использования индексов дополнительно показан план при \`SET LOCAL enable_seqscan = off\`.`,
    '',
  ];

  for (const item of items) {
    const q = await capture(item.run);
    const plain = await explain(q, false);
    const forced = await explain(q, true);
    parts.push(
      `## ${item.title}`,
      '',
      '```sql',
      q.text.replace(/\n\s+/g, '\n').trim(),
      '```',
      '',
      'План по умолчанию:',
      '',
      '```',
      plain,
      '```',
      '',
      'План при enable_seqscan = off:',
      '',
      '```',
      forced,
      '```',
      '',
    );
    if (NOTES[item.key]) parts.push(NOTES[item.key], '');
  }

  const report = parts.join('\n');
  console.log(report);
  if (OUT) writeFileSync(OUT, report);
  await prisma.$disconnect();
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
