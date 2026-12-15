import { beforeEach, describe, expect, it, vi } from 'vitest';

// The SMTP transport and the journal are replaced: these tests check the delivery logic
// (retries, failure records, connection check) without a real server.
const mock = vi.hoisted(() => ({
  sendMail: vi.fn(),
  verify: vi.fn(),
  rows: [] as Array<Record<string, unknown>>,
}));

vi.mock('../src/config/env.js', () => ({
  env: {
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    APP_URL: 'http://app.test',
    SMTP_HOST: 'smtp.test',
    SMTP_PORT: 587,
    SMTP_SECURE: false,
    SMTP_REQUIRE_TLS: undefined,
    SMTP_USER: '',
    SMTP_PASS: '',
    MAIL_FROM: 'Bison Fitness <no-reply@test.fit>',
    MAIL_REPLY_TO: 'help@test.fit',
  },
}));

vi.mock('nodemailer', () => ({
  default: {
    createTransport: () => ({ sendMail: mock.sendMail, verify: mock.verify }),
  },
}));

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    emailLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        mock.rows.push(data);
        return data;
      },
    },
  },
}));

const {
  flushMail,
  isTransientMailError,
  sendMail,
  sendMailInBackground,
  verifyMailTransport,
} = await import('../src/services/mail/mailService.js');
const { mailTemplates } = await import('../src/services/mail/templates.js');

const letter = () => mailTemplates.test('ru', 'Тест');
const smtpError = (message: string, responseCode?: number) =>
  Object.assign(new Error(message), responseCode === undefined ? {} : { responseCode });

beforeEach(() => {
  mock.sendMail.mockReset();
  mock.verify.mockReset();
  mock.rows.length = 0;
});

describe('отправка писем', () => {
  it('отправитель и Reply-To берутся из настроек, получатель уходит на любой адрес', async () => {
    mock.sendMail.mockResolvedValueOnce({ messageId: '<m2@test.fit>' });
    expect(await sendMail('ivan@example.org', letter())).toBe('SENT');
    expect(mock.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Bison Fitness <no-reply@test.fit>',
        replyTo: 'help@test.fit',
        to: 'ivan@example.org',
      }),
    );
  });

  it('временная ошибка SMTP (4xx) повторяется, и письмо уходит со второй попытки', async () => {
    mock.sendMail
      .mockRejectedValueOnce(smtpError('421 service busy', 421))
      .mockResolvedValueOnce({ messageId: '<m1@test.fit>' });

    expect(await sendMail('a@test.fit', letter())).toBe('SENT');
    expect(mock.sendMail).toHaveBeenCalledTimes(2);
    expect(mock.rows).toEqual([
      expect.objectContaining({ toEmail: 'a@test.fit', status: 'SENT', messageId: '<m1@test.fit>' }),
    ]);
  }, 15_000);

  it('постоянная ошибка (5xx) не повторяется и попадает в журнал как FAILED', async () => {
    mock.sendMail.mockRejectedValue(smtpError('550 no such user', 550));

    expect(await sendMail('b@test.fit', letter())).toBe('FAILED');
    expect(mock.sendMail).toHaveBeenCalledTimes(1);
    expect(mock.rows).toEqual([
      expect.objectContaining({ status: 'FAILED', error: '550 no such user' }),
    ]);
  });

  it('когда все попытки исчерпаны, в журнале указано их число', async () => {
    mock.sendMail.mockRejectedValue(new Error('connect ECONNREFUSED'));

    expect(await sendMail('c@test.fit', letter())).toBe('FAILED');
    expect(mock.sendMail).toHaveBeenCalledTimes(3);
    expect(mock.rows[0]).toMatchObject({
      status: 'FAILED',
      error: 'connect ECONNREFUSED (попыток: 3)',
    });
  }, 15_000);

  it('ошибка вложения (квитанции) не теряет письмо: оно попадает в журнал как FAILED', async () => {
    sendMailInBackground('d@test.fit', letter(), async () => {
      throw new Error('pdf boom');
    });
    await flushMail();

    expect(mock.sendMail).not.toHaveBeenCalled();
    expect(mock.rows).toEqual([
      expect.objectContaining({
        toEmail: 'd@test.fit',
        template: 'test',
        status: 'FAILED',
        error: 'pdf boom',
      }),
    ]);
  });

  it('ошибка подготовки текста письма тоже попадает в журнал', async () => {
    sendMailInBackground('e@test.fit', async () => {
      throw new Error('render boom');
    });
    await flushMail();

    expect(mock.rows).toEqual([
      expect.objectContaining({
        toEmail: 'e@test.fit',
        template: 'unknown',
        status: 'FAILED',
        error: 'render boom',
      }),
    ]);
  });

  it('проверка соединения возвращает текст ошибки или null', async () => {
    mock.verify.mockRejectedValueOnce(new Error('535 auth failed'));
    expect(await verifyMailTransport()).toBe('535 auth failed');

    mock.verify.mockResolvedValueOnce(true);
    expect(await verifyMailTransport()).toBeNull();
  });

  it('классификация ошибок: 4xx и сетевые повторяем, 5xx нет', () => {
    expect(isTransientMailError(smtpError('451 try later', 451))).toBe(true);
    expect(isTransientMailError(new Error('ETIMEDOUT'))).toBe(true);
    expect(isTransientMailError(smtpError('535 bad credentials', 535))).toBe(false);
    expect(isTransientMailError(smtpError('550 no such user', 550))).toBe(false);
  });
});
