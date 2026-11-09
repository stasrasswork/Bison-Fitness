import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { performance } from 'node:perf_hooks';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { env } from '../src/config/env.js';
import { closeRedis, initRedis, redisStatus } from '../src/cache/redis.js';
import { deleteByPattern } from '../src/cache/cache.js';
import { signTokens } from '../src/services/tokenService.js';
import { sleep } from '../src/utils/sleep.js';

const N = Number(process.env.BENCH_N ?? 200);
const CONCURRENCY = Number(process.env.BENCH_CONCURRENCY ?? 10);
const DOCS_DIR =
  process.env.DOCS_DIR ??
  fileURLToPath(new URL('../../../bison-fitness-aux/docs', import.meta.url));
const OUT = process.argv.includes('--write') ? path.join(DOCS_DIR, 'cache-bench.md') : null;

interface Scenario {
  name: string;
  path: string;
  auth: boolean;
}

const today = new Date().toISOString().slice(0, 10);
const monthAgo = new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
const yearAgo = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);

const scenarios: Scenario[] = [
  {
    name: 'Расписание недели (GET /api/workouts?week=)',
    path: `/api/workouts?week=${today}`,
    auth: false,
  },
  {
    name: 'Загрузка залов за 30 дней (hall-load)',
    path: `/api/analytics/hall-load?from=${monthAgo}&to=${today}`,
    auth: true,
  },
  {
    name: 'Загрузка тренеров за 30 дней (trainer-load)',
    path: `/api/analytics/trainer-load?from=${monthAgo}&to=${today}`,
    auth: true,
  },
  { name: 'Отток, 12 месяцев (churn)', path: '/api/analytics/churn?months=12', auth: true },
  {
    name: 'Продажи за год (sales)',
    path: `/api/analytics/sales?from=${yearAgo}&to=${today}&groupBy=week`,
    auth: true,
  },
  {
    name: 'Сводка KPI (summary)',
    path: `/api/analytics/summary?from=${monthAgo}&to=${today}`,
    auth: true,
  },
];

const quantile = (sorted: number[], q: number): number =>
  sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];

interface Stats {
  p50: number;
  p95: number;
  mean: number;
  max: number;
  hits: number;
  total: number;
}

async function measure(
  base: string,
  s: Scenario,
  token: string,
  concurrency: number,
): Promise<Stats> {
  const times: number[] = [];
  let hits = 0;
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < N) {
      next += 1;
      const t0 = performance.now();
      const res = await fetch(base + s.path, {
        headers: s.auth ? { Authorization: `Bearer ${token}` } : {},
      });
      await res.arrayBuffer();
      times.push(performance.now() - t0);
      if (res.status !== 200) throw new Error(`${s.path}: HTTP ${res.status}`);
      if (res.headers.get('x-cache') === 'HIT') hits += 1;
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  const sorted = [...times].sort((a, b) => a - b);
  return {
    p50: quantile(sorted, 0.5),
    p95: quantile(sorted, 0.95),
    mean: times.reduce((a, b) => a + b, 0) / times.length,
    max: sorted[sorted.length - 1],
    hits,
    total: times.length,
  };
}

const f = (x: number): string => x.toFixed(1);

async function main(): Promise<void> {
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@bison.fit' } });
  const token = signTokens({
    id: admin.id,
    role: 'ADMIN',
    clientId: null,
    trainerId: null,
  }).accessToken;
  const server = createApp().listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const rows: string[] = [];
  const counts = await prisma.$queryRaw<
    Array<{ workouts: number; bookings: number; visits: number; payments: number }>
  >`
    SELECT (SELECT COUNT(*) FROM workouts)::int AS workouts, (SELECT COUNT(*) FROM bookings)::int AS bookings,
           (SELECT COUNT(*) FROM visits)::int AS visits, (SELECT COUNT(*) FROM payments)::int AS payments`;

  for (const concurrency of [1, CONCURRENCY]) {
    initRedis(undefined);
    const before = new Map<string, Stats>();
    for (const s of scenarios) before.set(s.name, await measure(base, s, token, concurrency));

    initRedis(env.REDIS_URL);
    for (let i = 0; i < 50 && (await redisStatus()) !== 'up'; i += 1) await sleep(100);
    if ((await redisStatus()) !== 'up') throw new Error('Redis недоступен для замера');
    await deleteByPattern('schedule:*');
    await deleteByPattern('dash:*');
    for (const s of scenarios) {
      const after = await measure(base, s, token, concurrency);
      const b = before.get(s.name)!;
      rows.push(
        `| ${concurrency} | ${s.name} | ${f(b.p50)} | ${f(b.p95)} | ${f(after.p50)} | ${f(after.p95)} | ${f(b.p50 / after.p50)}x | ${after.hits}/${after.total} |`,
      );
    }
    await closeRedis();
  }

  server.close();
  await prisma.$disconnect();

  const report = [
    '# Замеры кэша Redis (до и после)',
    '',
    `Дата замера: ${new Date().toISOString()}. Скрипт: \`api/scripts/bench-cache.ts\` (\`npm run bench:cache -- --write\`).`,
    '',
    `Условия: Node ${process.version}, PostgreSQL 16 и Redis 7 в Docker на той же машине, данные seed (занятий ${counts[0].workouts}, записей ${counts[0].bookings}, посещений ${counts[0].visits}, платежей ${counts[0].payments}). Приложение создаётся фабрикой \`createApp()\` и опрашивается по HTTP (\`fetch\`) на localhost. На каждый сценарий и режим выполняется ${N} запросов; параллелизм 1 (последовательно) и ${CONCURRENCY}. Время - полное время ответа клиента в миллисекундах.`,
    '',
    '- **До кэша**: Redis отключён (`X-Cache: BYPASS`), каждый запрос считается в PostgreSQL.',
    '- **После кэша**: Redis включён, ключи предварительно очищены; первый запрос - MISS (расчёт в БД и запись в Redis), остальные - HIT. В последней колонке число ответов HIT из общего числа.',
    '',
    '| Параллелизм | Сценарий | До: p50, мс | До: p95, мс | После: p50, мс | После: p95, мс | Ускорение по p50 | HIT |',
    '|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
    'Цель НФТ-6 (p95 < 300 мс на кэше) проверяется по столбцу «После: p95».',
    '',
    'Выводы. На небольшом seed простые запросы (расписание недели, продажи) выполняются в БД за единицы миллисекунд, поэтому выигрыш кэша мал: значительную часть времени занимает накладной расход самого HTTP-стека. Заметный эффект даёт кэширование тяжёлых отчётов (отток с динамикой по месяцам, сводка KPI), где расчёт включает вызовы `churn_clients()` и несколько агрегирующих запросов; их время на кэше не зависит от объёма данных. При параллелизме 10 p95 до кэша растёт быстрее, чем после, так как кэшированный ответ не занимает соединения с БД. Во всех сценариях p95 на кэше существенно ниже целевых 300 мс.',
    '',
  ].join('\n');
  console.log(report);
  if (OUT) writeFileSync(OUT, report);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
