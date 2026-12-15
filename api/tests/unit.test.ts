import { describe, expect, it } from 'vitest';
import {
  isoWeekLabel,
  isCalendarDate,
  weekRange,
  parseDateOnly,
  minskDateOf,
  addDays,
} from '../src/utils/dates.js';
import { normalizeEmail } from '../src/utils/email.js';
import { csvCell, toCsv } from '../src/utils/csv.js';
import { AppError, mapDbError } from '../src/errors.js';
import { scheduleKey, dashKey } from '../src/cache/invalidation.js';
import { withJitter } from '../src/cache/cache.js';
import { signTokens, verifyAccessToken, verifyRefreshToken } from '../src/services/tokenService.js';
import { buildOpenApi } from '../src/docs/openapi.js';

describe('Модульные тесты: даты, CSV, ошибки, ключи кэша', () => {
  it('ISO-неделя: границы недели и смена года', () => {
    expect(isoWeekLabel(parseDateOnly('2026-11-02'))).toBe('2026-45');
    const w = weekRange(parseDateOnly('2026-11-08'));
    expect(w.monday.toISOString().slice(0, 10)).toBe('2026-11-02');
    expect(w.fromInstant.toISOString()).toBe('2026-11-01T21:00:00.000Z');
    expect(w.toInstant.toISOString()).toBe('2026-11-08T21:00:00.000Z');
    expect(weekRange(parseDateOnly('2026-12-31')).label).toBe(
      weekRange(parseDateOnly('2027-01-01')).label,
    );
  });

  it('Календарная дата по Europe/Minsk сдвигается на +3 часа', () => {
    expect(minskDateOf(new Date('2026-11-04T21:30:00.000Z')).toISOString().slice(0, 10)).toBe(
      '2026-11-05',
    );
    expect(addDays(parseDateOnly('2026-02-28'), 1).toISOString().slice(0, 10)).toBe('2026-03-01');
  });

  it('CSV: кавычки, запятые и переводы строк экранируются', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(-5)).toBe('-5');
  });

  it('CSV: защита от формульной инъекции (=, +, -, @)', () => {
    for (const s of ['=SUM(A1)', '+1+1', '-2+3', '@cmd', '\t=1']) {
      expect(csvCell(s).replace(/^"/, '')).toMatch(/^'/);
    }
    const csv = toCsv(['name'], [['=HYPERLINK("http://x","y")']]);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"",""y"")"`);
    expect(csv.startsWith('﻿')).toBe(true);
  });

  it('Маппинг ошибок БД: P0001, EXCLUDE, UNIQUE, CHECK', () => {
    const seats = mapDbError(
      new Error('Raw query failed. Code: `P0001`. Message: `NO_FREE_SEATS`'),
    );
    expect(seats).toBeInstanceOf(AppError);
    expect([seats?.status, seats?.code]).toEqual([409, 'NO_FREE_SEATS']);
    expect(mapDbError(new Error('23P01 conflicting key excl_workouts_room_overlap'))?.code).toBe(
      'ROOM_BUSY',
    );
    expect(mapDbError(new Error('23P01 conflicting key excl_workouts_trainer_overlap'))?.code).toBe(
      'TRAINER_BUSY',
    );
    expect(
      mapDbError({
        code: 'P2002',
        message: 'Unique constraint failed',
        meta: { target: ['email'] },
      })?.code,
    ).toBe('EMAIL_TAKEN');
    expect(
      mapDbError(new Error('violates check constraint "chk_workouts_time_order" 23514'))?.status,
    ).toBe(422);
    expect(mapDbError(new Error('something unknown'))).toBeNull();
  });

  it('Ключи кэша соответствуют контракту, TTL получает jitter', () => {
    expect(scheduleKey('2026-45', 2, undefined, 7)).toBe('schedule:week:2026-45:2:all:7');
    expect(dashKey('hall-load', '2026-10-01', '2026-10-31')).toBe(
      'dash:hall-load:2026-10-01:2026-10-31',
    );
    for (let i = 0; i < 50; i += 1) {
      const ttl = withJitter(90);
      expect(ttl).toBeGreaterThanOrEqual(90);
      expect(ttl).toBeLessThanOrEqual(99);
    }
  });

  it('JWT: access и refresh не взаимозаменяемы, подделка отвергается', () => {
    const t = signTokens({ id: 7, role: 'CLIENT', clientId: 3, trainerId: null });
    expect(verifyAccessToken(t.accessToken)).toEqual({
      id: 7,
      role: 'CLIENT',
      clientId: 3,
      trainerId: null,
    });
    expect(verifyRefreshToken(t.refreshToken).userId).toBe(7);
    expect(() => verifyAccessToken(t.refreshToken)).toThrow();
    expect(() => verifyAccessToken(`${t.accessToken}x`)).toThrow();
  });

  it('OpenAPI содержит все маршруты и схему ошибки', () => {
    const spec = buildOpenApi() as {
      paths: Record<string, unknown>;
      components: { schemas: { Error: unknown } };
    };
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining([
        '/auth/login',
        '/workouts/{id}',
        '/analytics/churn/export.csv',
        '/bookings/{id}/cancel',
      ]),
    );
    expect(spec.components.schemas.Error).toBeDefined();
  });
});

describe('Модульные тесты: календарные даты и e-mail', () => {
  it('календарная дата: отклоняет несуществующие дни и месяцы', () => {
    expect(isCalendarDate('2026-02-28')).toBe(true);
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(isCalendarDate('2026-02-29')).toBe(false);
    expect(isCalendarDate('2026-02-31')).toBe(false);
    expect(isCalendarDate('2026-13-01')).toBe(false);
    expect(isCalendarDate('2026-1-01')).toBe(false);
    expect(isCalendarDate('2026-02-01T00:00')).toBe(false);
  });

  it('e-mail: нормализация (пробелы, регистр, IDN в punycode)', () => {
    expect(normalizeEmail('  Ivan.Petrov@Example.COM ')).toBe('ivan.petrov@example.com');
    expect(normalizeEmail('ivan@Пример.РФ')).toBe('ivan@xn--e1afmkfd.xn--p1ai');
    expect(normalizeEmail('a+tag@sub.mail.example.by')).toBe('a+tag@sub.mail.example.by');
  });

  it('e-mail: отклоняет заголовочные инъекции и неверные адреса', () => {
    const bad = [
      '',
      'no-at-sign',
      '@example.com',
      'a@',
      'a b@example.com',
      'a@example.com\r\nBcc: x@evil.test',
      'a@example.com\nBcc: x@evil.test',
      'a..b@example.com',
      '.a@example.com',
      'a@example',
      'a@-bad.com',
      'иван@example.com',
      `${'a'.repeat(65)}@example.com`,
      `a@${'b'.repeat(64)}.com`,
    ];
    for (const value of bad) expect(normalizeEmail(value), JSON.stringify(value)).toBeNull();
  });
});
