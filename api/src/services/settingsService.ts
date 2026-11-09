import { prisma } from '../config/prisma.js';
import { notFound, unprocessable } from '../errors.js';
import type { Db } from '../repositories/db.js';

const SETTING_DEFAULTS = {
  freeze_max_days: 30,
  freeze_max_per_year: 2,
  cancel_min_hours: 2,
  churn_days_no_visit: 30,
  churn_days_after_expiry: 14,
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;

export const settingsService = {
  async getInt(key: SettingKey, db: Db = prisma): Promise<number> {
    const row = await db.setting.findUnique({ where: { key } });
    const n = row ? Number.parseInt(row.value, 10) : Number.NaN;
    return Number.isFinite(n) ? n : SETTING_DEFAULTS[key];
  },

  list: () => prisma.setting.findMany({ orderBy: { key: 'asc' } }),

  async update(key: string, value: string) {
    const existing = await prisma.setting.findUnique({ where: { key } });
    if (!existing) throw notFound('Настройка не найдена');
    if (!/^\d{1,6}$/.test(value))
      throw unprocessable(
        'VALIDATION_ERROR',
        'Значение настройки должно быть целым неотрицательным числом',
      );
    return prisma.setting.update({ where: { key }, data: { value } });
  },
};
