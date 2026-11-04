import { Redis } from 'ioredis';
import { logger } from '../config/logger.js';

let client: Redis | null = null;
let lastWarnAt = 0;

function warnThrottled(message: string, err?: unknown): void {
  const now = Date.now();
  if (now - lastWarnAt < 10_000) return;
  lastWarnAt = now;
  logger.warn({ err: err instanceof Error ? err.message : err }, message);
}

export function initRedis(url: string | undefined): void {
  if (client) {
    client.disconnect();
    client = null;
  }
  if (!url) return;
  const created = new Redis(url, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 1000,
    commandTimeout: 500,
    retryStrategy: (times) => Math.min(times * 500, 5000),
    lazyConnect: true,
  });
  created.on('error', (err: Error) => warnThrottled('Redis недоступен, используется БД', err));
  client = created;
  created.connect().catch((err: Error) => warnThrottled('Не удалось подключиться к Redis', err));
}

export async function closeRedis(): Promise<void> {
  if (!client) return;
  const c = client;
  client = null;
  c.removeAllListeners('error');
  c.on('error', () => undefined);
  c.disconnect();
}

export function getRedis(): Redis | null {
  if (!client || client.status !== 'ready') return null;
  return client;
}

export function isRedisConfigured(): boolean {
  return client !== null;
}

export async function redisStatus(): Promise<'up' | 'down' | 'disabled'> {
  if (!client) return 'disabled';
  if (client.status !== 'ready') return 'down';
  try {
    await client.ping();
    return 'up';
  } catch {
    return 'down';
  }
}

export function reportRedisFailure(message: string, err: unknown): void {
  warnThrottled(message, err);
}
