import 'dotenv/config';
import { z } from 'zod';

const isTrue = (v: string | undefined): boolean => /^(true|1|yes|on)$/i.test(v?.trim() ?? '');

const boolish = z
  .string()
  .optional()
  .transform((v) => isTrue(v));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().optional().default(''),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(14).default(10),
  RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_LOGIN_WINDOW_MIN: z.coerce.number().int().positive().default(15),
  COOKIE_SECURE: boolish,
  CRON_ENABLED: boolish,
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Public site address: used in links inside e-mails (password reset, cabinet).
  APP_URL: z.string().url().default('http://localhost'),
  // SMTP server for real e-mail delivery. Without SMTP_HOST letters are not sent,
  // only written to email_log with status SKIPPED.
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: boolish,
  // Empty: STARTTLS is required unless SMTP_SECURE is set. Local Mailpit sets it to false.
  SMTP_REQUIRE_TLS: z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === '' ? undefined : isTrue(v))),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  // Sender in the form «Name <address>»; the address must be allowed by the SMTP provider.
  MAIL_FROM: z.string().optional().default('Bison Fitness <no-reply@bison.fit>'),
  // Optional Reply-To address (e.g. the club's real mailbox). Empty: replies go to MAIL_FROM.
  MAIL_REPLY_TO: z.string().optional().default(''),
  // Exchange rates from the National Bank of the Republic of Belarus (api.nbrb.by).
  CURRENCY_SYNC: boolish,
});

type Env = z.infer<typeof schema>;

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env: Env = parsed.data;

export function ttlToSeconds(ttl: string): number {
  const m = /^(\d+)([smhd])$/.exec(ttl);
  if (!m) throw new Error(`Invalid TTL: ${ttl}`);
  const n = Number(m[1]);
  const unit = { s: 1, m: 60, h: 3600, d: 86400 }[m[2] as 's' | 'm' | 'h' | 'd'];
  return n * unit;
}
