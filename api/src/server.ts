import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { prisma } from './config/prisma.js';
import { closeRedis, initRedis } from './cache/redis.js';
import { startScheduler } from './jobs/scheduler.js';
import { currencyService } from './services/currencyService.js';
import { flushMail } from './services/mail/mailService.js';

initRedis(env.REDIS_URL);
const app = createApp();
const tasks = env.CRON_ENABLED ? startScheduler() : [];
if (env.CURRENCY_SYNC) {
  currencyService
    .refreshFromNbrb()
    .then((r) => logger.info(r, 'Курсы валют НБРБ загружены'))
    .catch((err: unknown) => logger.warn({ err }, 'Курсы валют НБРБ не загружены'));
}

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, cron: env.CRON_ENABLED }, 'Bison Fitness API запущен');
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Остановка сервера');
  tasks.forEach((t) => t.stop());
  server.close();
  await flushMail();
  await closeRedis();
  await prisma.$disconnect();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
