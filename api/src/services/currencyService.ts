import type { Currency } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { AppError, notFound } from '../errors.js';
import { auditService } from './auditService.js';

export const CURRENCIES: Currency[] = ['BYN', 'USD', 'EUR', 'RUB'];
const NBRB_URL = 'https://api.nbrb.by/exrates/rates';
const FETCH_TIMEOUT_MS = 8000;

export interface RateDto {
  code: Currency;
  /** BYN for one unit of the currency. */
  rate: number;
  source: string;
  updatedAt: Date;
}

const toDto = (r: {
  code: Currency;
  rate: { toString(): string };
  source: string;
  updatedAt: Date;
}): RateDto => ({
  code: r.code,
  rate: Number(r.rate),
  source: r.source,
  updatedAt: r.updatedAt,
});

/** Rounds to kopecks/cents half away from zero. */
export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export const currencyService = {
  async list(): Promise<RateDto[]> {
    const rows = await prisma.currencyRate.findMany();
    const byCode = new Map(rows.map((r) => [r.code, toDto(r)]));
    return CURRENCIES.filter((c) => byCode.has(c)).map((c) => byCode.get(c)!);
  },

  async rate(code: Currency): Promise<number> {
    if (code === 'BYN') return 1;
    const row = await prisma.currencyRate.findUnique({ where: { code } });
    if (!row) throw notFound('Курс валюты не найден');
    return Number(row.rate);
  },

  /** Converts an amount in BYN into the target currency. */
  convert(amountByn: number, rate: number): number {
    return round2(amountByn / rate);
  },

  async setManual(code: Currency, rate: number, actorId: number): Promise<RateDto> {
    if (code === 'BYN')
      throw new AppError(422, 'VALIDATION_ERROR', 'Курс базовой валюты BYN всегда равен 1');
    const row = await prisma.currencyRate.upsert({
      where: { code },
      update: { rate, source: 'manual', updatedAt: new Date() },
      create: { code, rate, source: 'manual' },
    });
    await auditService.log({
      userId: actorId,
      action: 'CURRENCY_UPDATED',
      entity: 'currency',
      details: { code, rate, source: 'manual' },
    });
    return toDto(row);
  },

  /**
   * Loads official rates of the National Bank of the Republic of Belarus.
   * Rates that could not be fetched keep their previous value.
   */
  async refreshFromNbrb(
    actorId: number | null = null,
  ): Promise<{ updated: Currency[]; failed: Currency[] }> {
    const updated: Currency[] = [];
    const failed: Currency[] = [];
    for (const code of CURRENCIES) {
      if (code === 'BYN') continue;
      try {
        const res = await fetch(`${NBRB_URL}/${code}?parammode=2`, {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as { Cur_Scale?: number; Cur_OfficialRate?: number };
        const scale = Number(body.Cur_Scale);
        const official = Number(body.Cur_OfficialRate);
        if (!(scale > 0) || !(official > 0)) throw new Error('unexpected response');
        const rate = Math.round((official / scale) * 1e6) / 1e6;
        await prisma.currencyRate.upsert({
          where: { code },
          update: { rate, source: 'nbrb', updatedAt: new Date() },
          create: { code, rate, source: 'nbrb' },
        });
        updated.push(code);
      } catch (err) {
        failed.push(code);
        logger.warn(
          { code, err: err instanceof Error ? err.message : err },
          'Не удалось получить курс НБРБ',
        );
      }
    }
    if (updated.length > 0) {
      await auditService.log({
        userId: actorId,
        action: 'CURRENCY_UPDATED',
        entity: 'currency',
        details: { source: 'nbrb', updated, failed },
      });
    }
    return { updated, failed };
  },
};
