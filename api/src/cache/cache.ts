import { randomUUID } from 'node:crypto';
import { getRedis, reportRedisFailure } from './redis.js';

export type CacheStatus = 'HIT' | 'MISS' | 'BYPASS';

export const TTL = {
  schedule: 90,
  dashboard: 600,
  churn: 3600,
} as const;

const LOCK_TTL_MS = 5000;
const LOCK_WAIT_MS = 2000;
const LOCK_POLL_MS = 50;

const UNLOCK_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;

export function withJitter(ttlSeconds: number): number {
  return Math.round(ttlSeconds * (1 + Math.random() * 0.1));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface CachedResult<T> {
  value: T;
  status: CacheStatus;
}

export async function cached<T>(key: string, ttlSeconds: number, source: () => Promise<T>): Promise<CachedResult<T>> {
  let loaderFailed = false;
  const loader = async (): Promise<T> => {
    try {
      return await source();
    } catch (err) {
      loaderFailed = true;
      throw err;
    }
  };
  const redis = getRedis();
  if (!redis) return { value: await loader(), status: 'BYPASS' };

  try {
    const hit = await redis.get(key);
    if (hit !== null) return { value: JSON.parse(hit) as T, status: 'HIT' };

    const lockKey = `lock:${key}`;
    const token = randomUUID();
    const acquired = await redis.set(lockKey, token, 'PX', LOCK_TTL_MS, 'NX');

    if (acquired === 'OK') {
      try {
        const value = await loader();
        await redis.set(key, JSON.stringify(value), 'EX', withJitter(ttlSeconds));
        return { value, status: 'MISS' };
      } finally {
        await redis.eval(UNLOCK_SCRIPT, 1, lockKey, token).catch(() => undefined);
      }
    }

    const deadline = Date.now() + LOCK_WAIT_MS;
    while (Date.now() < deadline) {
      await sleep(LOCK_POLL_MS);
      const filled = await redis.get(key);
      if (filled !== null) return { value: JSON.parse(filled) as T, status: 'HIT' };
    }
    return { value: await loader(), status: 'MISS' };
  } catch (err) {
    if (loaderFailed) throw err;
    reportRedisFailure('Ошибка кэша Redis, запрос выполнен через БД', err);
    return { value: await loader(), status: 'BYPASS' };
  }
}

export async function deleteByPattern(pattern: string): Promise<number> {
  const redis = getRedis();
  if (!redis) return 0;
  let deleted = 0;
  try {
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
      cursor = next;
      if (keys.length > 0) deleted += await redis.unlink(...keys);
    } while (cursor !== '0');
  } catch (err) {
    reportRedisFailure('Не удалось сбросить кэш Redis', err);
  }
  return deleted;
}

export async function rawGet(key: string): Promise<string | null> {
  const redis = getRedis();
  if (!redis) return null;
  try {
    return await redis.get(key);
  } catch (err) {
    reportRedisFailure('Ошибка чтения Redis', err);
    return null;
  }
}

export async function rawSet(key: string, value: string, ttlSeconds: number): Promise<void> {
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.set(key, value, 'EX', ttlSeconds);
  } catch (err) {
    reportRedisFailure('Ошибка записи Redis', err);
  }
}
