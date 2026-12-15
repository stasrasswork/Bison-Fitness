import cron from 'node-cron';
import { prisma } from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { workoutService } from '../services/workoutService.js';
import { invalidateDashboards } from '../cache/invalidation.js';
import { addDays, minskDateOf, toDateOnly } from '../utils/dates.js';
import { env } from '../config/env.js';
import { currencyService } from '../services/currencyService.js';

export async function expireMembershipsJob(): Promise<{
  completedFreezes: number;
  expired: number;
}> {
  const [{ count: completedFreezes }] = await prisma.$queryRaw<
    Array<{ count: number }>
  >`SELECT complete_expired_freezes()::int AS count`;
  const [{ count: expired }] = await prisma.$queryRaw<
    Array<{ count: number }>
  >`SELECT expire_memberships()::int AS count`;
  if (completedFreezes + expired > 0) await invalidateDashboards();
  logger.info({ completedFreezes, expired }, 'Задание истечения абонементов и заморозок выполнено');
  return { completedFreezes, expired };
}

export async function warmScheduleCache(): Promise<number> {
  const today = minskDateOf(new Date());
  const anchors = [today, addDays(today, 7)];
  let warmed = 0;
  for (const anchor of anchors) {
    const result = await workoutService.schedule({ week: toDateOnly(anchor) });
    if (result.cache !== 'BYPASS') warmed += 1;
  }
  logger.info({ warmed }, 'Кэш расписания прогрет');
  return warmed;
}

export function startScheduler(): Array<{ stop: () => void }> {
  const run = (name: string, fn: () => Promise<unknown>) => () => {
    fn().catch((err: unknown) => logger.error({ err, job: name }, 'Ошибка фонового задания'));
  };
  return [
    cron.schedule('5 0 * * *', run('expire-memberships', expireMembershipsJob), {
      timezone: 'Europe/Minsk',
    }),
    cron.schedule(
      '*/30 * * * *',
      run('complete-freezes', async () => {
        await prisma.$executeRaw`SELECT complete_expired_freezes()`;
      }),
    ),
    cron.schedule('*/1 * * * *', run('warm-schedule', warmScheduleCache)),
    ...(env.CURRENCY_SYNC
      ? [
          // The National Bank publishes the next day's rates in the afternoon.
          cron.schedule(
            '15 0,12,16 * * *',
            run('currency-rates', () => currencyService.refreshFromNbrb()),
            {
              timezone: 'Europe/Minsk',
            },
          ),
        ]
      : []),
  ];
}
