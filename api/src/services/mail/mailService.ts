import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../config/prisma.js';
import type { RenderedMail } from './templates.js';

export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

export type MailStatus = 'SENT' | 'FAILED' | 'SKIPPED';

/** Pauses before the 2nd and 3rd attempt; a temporary SMTP problem usually passes within seconds. */
const RETRY_DELAYS_MS = [1_000, 3_000];

let transporter: Transporter | null = null;

function transport(): Transporter | null {
  if (!env.SMTP_HOST) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      // true for port 465 (implicit TLS); otherwise STARTTLS is required unless SMTP_REQUIRE_TLS=false.
      secure: env.SMTP_SECURE,
      requireTLS: env.SMTP_REQUIRE_TLS ?? !env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transporter;
}

export function mailConfigured(): boolean {
  return Boolean(env.SMTP_HOST);
}

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** 4xx replies and network failures are temporary and worth a retry; 5xx (bad address, auth) are not. */
export function isTransientMailError(err: unknown): boolean {
  const code = (err as { responseCode?: unknown } | null)?.responseCode;
  return typeof code !== 'number' || (code >= 400 && code < 500);
}

async function writeLog(
  to: string,
  template: string,
  subject: string,
  status: MailStatus,
  messageId: string | null,
  error: string | null,
): Promise<void> {
  try {
    await prisma.emailLog.create({
      data: {
        toEmail: to,
        subject: subject.slice(0, 255),
        template: template.slice(0, 64),
        status,
        messageId: messageId?.slice(0, 255) ?? null,
        error,
      },
    });
  } catch (err) {
    logger.error({ err }, 'Не удалось записать email_log');
  }
}

/**
 * Checks the SMTP connection and credentials. Returns null when the server answers,
 * or the error text; returns null without checking when SMTP is not configured.
 */
export async function verifyMailTransport(): Promise<string | null> {
  const t = transport();
  if (!t) return null;
  try {
    await t.verify();
    return null;
  } catch (err) {
    logger.error({ err }, 'Проверка SMTP не прошла');
    return errorText(err);
  }
}

/**
 * Sends a letter and records the outcome in email_log. Temporary errors are retried.
 * Never throws: callers run it after the business transaction, and a delivery problem
 * must not undo a purchase or a registration.
 */
export async function sendMail(
  to: string,
  mail: RenderedMail,
  attachments: MailAttachment[] = [],
): Promise<MailStatus> {
  const t = transport();
  if (!t) {
    const error = 'SMTP не настроен (SMTP_HOST пуст): письмо не отправлено';
    logger.warn({ to, template: mail.template }, error);
    await writeLog(to, mail.template, mail.subject, 'SKIPPED', null, error);
    return 'SKIPPED';
  }
  for (let attempt = 1; ; attempt++) {
    try {
      const info = await t.sendMail({
        from: env.MAIL_FROM,
        replyTo: env.MAIL_REPLY_TO || undefined,
        to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        attachments,
      });
      logger.info({ to, template: mail.template, messageId: info.messageId }, 'Письмо отправлено');
      await writeLog(to, mail.template, mail.subject, 'SENT', info.messageId ?? null, null);
      return 'SENT';
    } catch (err) {
      const delay = RETRY_DELAYS_MS[attempt - 1];
      if (delay !== undefined && isTransientMailError(err)) {
        logger.warn({ err, to, template: mail.template, attempt }, 'Повтор отправки письма');
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      const error = attempt > 1 ? `${errorText(err)} (попыток: ${attempt})` : errorText(err);
      logger.error({ err, to, template: mail.template }, 'Не удалось отправить письмо');
      await writeLog(to, mail.template, mail.subject, 'FAILED', null, error);
      return 'FAILED';
    }
  }
}

/** Journal entry for a letter that could not even be prepared (rendering or attachments failed). */
async function recordPreparationFailure(
  to: string,
  mail: RenderedMail | null,
  err: unknown,
): Promise<void> {
  logger.error({ err, to, template: mail?.template }, 'Не удалось подготовить письмо');
  await writeLog(
    to,
    mail?.template ?? 'unknown',
    mail?.subject ?? 'Письмо не подготовлено',
    'FAILED',
    null,
    errorText(err),
  );
}

const pending = new Set<Promise<void>>();

/**
 * Runs a background job that may send letters. Shutdown and tests wait for it through
 * flushMail, so a letter that is still being prepared is not lost on exit.
 */
export function queueMailJob(job: Promise<void>, errorMessage: string): void {
  const tracked: Promise<void> = job
    .catch((err: unknown) => logger.error({ err }, errorMessage))
    .finally(() => pending.delete(tracked));
  pending.add(tracked);
}

/** Fire-and-forget wrapper for use right after a response-critical operation. */
export function sendMailInBackground(
  to: string,
  mail: RenderedMail | (() => Promise<RenderedMail>),
  attachments: () => Promise<MailAttachment[]> = async () => [],
): void {
  queueMailJob(
    (async () => {
      let prepared: RenderedMail | null = null;
      try {
        prepared = typeof mail === 'function' ? await mail() : mail;
        await sendMail(to, prepared, await attachments());
      } catch (err) {
        await recordPreparationFailure(to, prepared, err);
      }
    })(),
    'Ошибка отправки письма',
  );
}

/** Records a letter that failed before sending (used by the test-letter action). */
export async function recordMailFailure(
  to: string,
  mail: RenderedMail,
  error: string,
): Promise<void> {
  await writeLog(to, mail.template, mail.subject, 'FAILED', null, error);
}

/** Waits for letters queued with sendMailInBackground (tests, graceful shutdown). */
export async function flushMail(): Promise<void> {
  while (pending.size > 0) await Promise.all([...pending]);
}
