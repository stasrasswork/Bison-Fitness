import type { Discount, DiscountType, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { AppError, notFound } from '../errors.js';
import type { Db } from '../repositories/db.js';
import { money, parseDateOnly, toDateOnly, todayUtc } from '../utils/dates.js';
import { pageResult } from '../utils/pagination.js';
import { auditService } from './auditService.js';
import { round2 } from './currencyService.js';

export const toDiscountDto = (d: Discount) => ({
  id: d.id,
  code: d.code,
  description: d.description,
  type: d.type,
  value: money(d.value),
  minAmount: money(d.minAmount),
  validFrom: d.validFrom ? toDateOnly(d.validFrom) : null,
  validTo: d.validTo ? toDateOnly(d.validTo) : null,
  maxUses: d.maxUses,
  usedCount: d.usedCount,
  isActive: d.isActive,
  createdAt: d.createdAt,
});

const SORT = {
  id: 'id',
  code: 'code',
  createdAt: 'createdAt',
  usedCount: 'usedCount',
  value: 'value',
} as const;
export type DiscountSort = keyof typeof SORT;

export interface DiscountInput {
  code: string;
  description?: string | null;
  type: DiscountType;
  value: number;
  minAmount?: number;
  validFrom?: string | null;
  validTo?: string | null;
  maxUses?: number | null;
  isActive?: boolean;
}

const promoError = (code: string, message: string) => new AppError(422, code, message);

/** Checks that a promo code can be applied to a cart of the given amount. */
export async function findApplicableDiscount(
  rawCode: string,
  amount: number,
  db: Db = prisma,
): Promise<Discount> {
  const code = rawCode.trim().toUpperCase();
  const d = await db.discount.findUnique({ where: { code } });
  if (!d || !d.isActive) throw promoError('PROMO_INVALID', 'Промокод не найден или отключён');
  const today = todayUtc();
  if (d.validFrom && d.validFrom > today)
    throw promoError('PROMO_NOT_STARTED', 'Промокод ещё не действует');
  if (d.validTo && d.validTo < today)
    throw promoError('PROMO_EXPIRED', 'Срок действия промокода истёк');
  if (d.maxUses !== null && d.usedCount >= d.maxUses)
    throw promoError('PROMO_EXHAUSTED', 'Лимит использований промокода исчерпан');
  if (amount < Number(d.minAmount))
    throw new AppError(
      422,
      'PROMO_MIN_AMOUNT',
      'Сумма заказа меньше минимальной для этого промокода',
      {
        minAmount: money(d.minAmount),
      },
    );
  return d;
}

/** Discount amount in BYN for an amount that already includes other discounts. */
export function promoAmount(d: Pick<Discount, 'type' | 'value'>, base: number): number {
  const v = Number(d.value);
  const raw = d.type === 'PERCENT' ? (base * v) / 100 : v;
  return round2(Math.min(raw, base));
}

function toData(input: Partial<DiscountInput>): Prisma.DiscountUncheckedUpdateInput {
  return {
    code: input.code?.trim().toUpperCase(),
    description: input.description,
    type: input.type,
    value: input.value,
    minAmount: input.minAmount,
    validFrom:
      input.validFrom === undefined
        ? undefined
        : input.validFrom
          ? parseDateOnly(input.validFrom)
          : null,
    validTo:
      input.validTo === undefined ? undefined : input.validTo ? parseDateOnly(input.validTo) : null,
    maxUses: input.maxUses,
    isActive: input.isActive,
  };
}

function checkRules(d: {
  type?: DiscountType;
  value?: number;
  validFrom?: string | null;
  validTo?: string | null;
}) {
  if (d.type === 'PERCENT' && d.value !== undefined && d.value > 90)
    throw new AppError(422, 'VALIDATION_ERROR', 'Процентная скидка не может превышать 90%');
  if (d.validFrom && d.validTo && d.validFrom > d.validTo)
    throw new AppError(422, 'VALIDATION_ERROR', 'Дата начала действия позже даты окончания');
}

export const discountService = {
  async list(q: {
    search?: string;
    isActive?: boolean;
    sort: DiscountSort;
    order: 'asc' | 'desc';
    page: number;
    pageSize: number;
  }) {
    const where: Prisma.DiscountWhereInput = {
      isActive: q.isActive,
      ...(q.search
        ? {
            OR: [
              { code: { contains: q.search, mode: 'insensitive' } },
              { description: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.discount.findMany({
        where,
        orderBy: [{ [SORT[q.sort]]: q.order }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.discount.count({ where }),
    ]);
    return pageResult(rows.map(toDiscountDto), q.page, q.pageSize, total);
  },

  async get(id: number) {
    const d = await prisma.discount.findUnique({ where: { id } });
    if (!d) throw notFound('Промокод не найден');
    return toDiscountDto(d);
  },

  async create(input: DiscountInput, actorId: number) {
    checkRules(input);
    const d = await prisma.discount.create({
      data: toData(input) as Prisma.DiscountUncheckedCreateInput,
    });
    await auditService.log({
      userId: actorId,
      action: 'DISCOUNT_CREATED',
      entity: 'discount',
      entityId: d.id,
      details: { code: d.code },
    });
    return toDiscountDto(d);
  },

  async update(id: number, input: Partial<DiscountInput>, actorId: number) {
    const current = await prisma.discount.findUnique({ where: { id } });
    if (!current) throw notFound('Промокод не найден');
    checkRules({
      type: input.type ?? current.type,
      value: input.value ?? Number(current.value),
      validFrom:
        input.validFrom !== undefined
          ? input.validFrom
          : current.validFrom && toDateOnly(current.validFrom),
      validTo:
        input.validTo !== undefined
          ? input.validTo
          : current.validTo && toDateOnly(current.validTo),
    });
    if (input.maxUses !== undefined && input.maxUses !== null && input.maxUses < current.usedCount)
      throw new AppError(
        422,
        'VALIDATION_ERROR',
        'Лимит использований меньше числа уже сделанных применений',
      );
    const d = await prisma.discount.update({ where: { id }, data: toData(input) });
    await auditService.log({
      userId: actorId,
      action: 'DISCOUNT_UPDATED',
      entity: 'discount',
      entityId: id,
      details: { fields: Object.keys(input) },
    });
    return toDiscountDto(d);
  },

  async remove(id: number, actorId: number) {
    const d = await prisma.discount.findUnique({
      where: { id },
      include: { _count: { select: { orders: true } } },
    });
    if (!d) throw notFound('Промокод не найден');
    if (d._count.orders > 0)
      throw new AppError(
        409,
        'RESOURCE_IN_USE',
        'Промокод уже использован в заказах: его можно только отключить',
      );
    await prisma.discount.delete({ where: { id } });
    await auditService.log({
      userId: actorId,
      action: 'DISCOUNT_DELETED',
      entity: 'discount',
      entityId: id,
      details: { code: d.code },
    });
  },
};
