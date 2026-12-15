import { defineConfig } from 'vitest/config';

const testDb =
  process.env.TEST_DATABASE_URL ??
  'postgresql://bison:bison@localhost:5433/bison_fitness_test?schema=public';
const testRedis = process.env.TEST_REDIS_URL ?? 'redis://localhost:6380/1';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/globalSetup.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDb,
      REDIS_URL: testRedis,
      JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef',
      JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789abcdef',
      CORS_ORIGIN: 'http://localhost:5173',
      BCRYPT_ROUNDS: '4',
      RATE_LIMIT_LOGIN_MAX: '1000',
      CRON_ENABLED: 'false',
      LOG_LEVEL: 'silent',
      // Never send real e-mails or call the NBRB API from tests.
      SMTP_HOST: '',
      CURRENCY_SYNC: 'false',
      APP_URL: 'http://localhost:5173',
    },
  },
});
