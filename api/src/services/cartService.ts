import type { Currency, Discount } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { AppError, notFound, unprocessable } from '../errors.js';
import type { Db } from '../repositories/db.js';
import { addDays, todayUtc } from '../utils/dates.js';
import { invalidateDashboards } from '../cache/invalidation.js';
import { settingsService } from './settingsService.js';
import { currencyService } from './currencyService.js';
import { findApplicableDiscount, promoAmount } from './discountService.js';
import { auditService } from './auditService.js';
import { orderService } from './orderService.js';

export const MAX_QUANTITY = 12;

const cents = (v: { toString(): string } | number): number => Math.round(Number(v) * 100);
const fromCents = (c: number): string => (c / 100).toFixed(2);

interface PriceLine {
  membershipId: number;
  name: string;
  priceCents: number;
  quantity: number;
}

export interface Pricing {
  subtotal: string;
  loyaltyPct: number;
  loyaltyDiscount: string;
  promoCode: string | null;
  promoDiscount: string;
  total: string;
  currency: Currency;
  rate: number;
  totalInCurrency: string;
  /** Amount still needed to reach the loyalty discount (null when already reached). */
  loyaltyLeft: string | null;
}

interface Priced {
  pricing: Pricing;
  discount: Discount | null;
  subtotalCents: number;
  totalCents: number;
}

async function loyaltyFor(clientId: number, db: Db): Promise<{ pct: number; leftCents: number }> {
  const [minPaid, pct, paid] = await Promise.all([
    settingsService.getInt('loyalty_min_paid', db),
    settingsService.getInt('loyalty_discount_pct', db),
    db.payment.aggregate({ where: { clientId, status: 'PAID' }, _sum: { amount: true } }),
  ]);
  const paidCents = cents(paid._sum.amount ?? 0);
  const left = minPaid * 100 - paidCents;
  return left <= 0 ? { pct, leftCents: 0 } : { pct: 0, leftCents: left };
}

/** Prices the cart: loyalty discount first, then the promo code on the remaining amount. */
export async function priceLines(
  clientId: number,
  lines: PriceLine[],
  opts: { promoCode?: string | null; currency?: Currency },
  db: Db = prisma,
): Promise<Priced> {
  const currency = opts.currency ?? 'BYN';
  const subtotalCents = lines.reduce((acc, l) => acc + l.priceCents * l.quantity, 0);
  const loyalty = await loyaltyFor(clientId, db);
  const loyaltyCents = Math.round((subtotalCents * loyalty.pct) / 100);
  let discount: Discount | null = null;
  let promoCents = 0;
  if (opts.promoCode && opts.promoCode.trim()) {
    discount = await findApplicableDiscount(
      opts.promoCode,
      (subtotalCents - loyaltyCents) / 100,
      db,
    );
    promoCents = cents(promoAmount(discount, (subtotalCents - loyaltyCents) / 100));
  }
  const totalCents = Math.max(subtotalCents - loyaltyCents - promoCents, 0);
  const rate = await currencyService.rate(currency);
  return {
    discount,
    subtotalCents,
    totalCents,
    pricing: {
      subtotal: fromCents(subtotalCents),
      loyaltyPct: loyalty.pct,
      loyaltyDiscount: fromCents(loyaltyCents),
      promoCode: discount?.code ?? null,
      promoDiscount: fromCents(promoCents),
      total: fromCents(totalCents),
      currency,
      rate,
      totalInCurrency: currencyService.convert(totalCents / 100, rate).toFixed(2),
      loyaltyLeft: loyalty.pct > 0 ? null : fromCents(loyalty.leftCents),
    },
  };
}

async function cartRows(clientId: number, db: Db = prisma) {
  return db.cartItem.findMany({
    where: { clientId },
    include: { membership: true },
    orderBy: { addedAt: 'asc' },
  });
}
type CartRow = Awaited<ReturnType<typeof cartRows>>[number];

const toLine = (r: CartRow): PriceLine => ({
  membershipId: r.membershipId,
  name: r.membership.name,
  priceCents: cents(r.membership.price),
  quantity: r.quantity,
});

async function cartDto(
  clientId: number,
  opts: { promoCode?: string | null; currency?: Currency } = {},
) {
  const rows = await cartRows(clientId);
  const available = rows.filter((r) => r.membership.isActive);
  const priced = await priceLines(clientId, available.map(toLine), opts);
  return {
    items: rows.map((r) => ({
      membershipId: r.membershipId,
      name: r.membership.name,
      price: fromCents(cents(r.membership.price)),
      durationDays: r.membership.durationDays,
      visitsTotal: r.membership.visitsTotal,
      quantity: r.quantity,
      lineTotal: fromCents(cents(r.membership.price) * r.quantity),
      isActive: r.membership.isActive,
      addedAt: r.addedAt,
    })),
    count: rows.reduce((acc, r) => acc + r.quantity, 0),
    pricing: priced.pricing,
  };
}

/** Splits the order total between membership units in proportion to their prices. */
export function allocate(unitCents: number[], totalCents: number): number[] {
  const subtotal = unitCents.reduce((a, b) => a + b, 0);
  if (subtotal === 0) return unitCents.map(() => 0);
  const shares = unitCents.map((u) => Math.floor((u * totalCents) / subtotal));
  const rest = totalCents - shares.reduce((a, b) => a + b, 0);
  shares[shares.length - 1] += rest;
  return shares;
}

async function assertClientActive(clientId: number) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: { user: true },
  });
  if (!client) throw notFound('Клиент не найден');
  if (!client.user.isActive)
    throw new AppError(403, 'ACCOUNT_DISABLED', 'Учётная запись клиента деактивирована');
  return client;
}

export const cartService = {
  get: cartDto,

  async addItem(clientId: number, membershipId: number, quantity: number) {
    const plan = await prisma.membership.findUnique({ where: { id: membershipId } });
    if (!plan) throw notFound('Вид абонемента не найден');
    if (!plan.isActive)
      throw unprocessable('VALIDATION_ERROR', 'Этот вид абонемента снят с продажи');
    const existing = await prisma.cartItem.findUnique({
      where: { clientId_membershipId: { clientId, membershipId } },
    });
    const next = (existing?.quantity ?? 0) + quantity;
    if (next > MAX_QUANTITY)
      throw unprocessable(
        'CART_QUANTITY_LIMIT',
        'В корзине может быть не более 12 единиц одного абонемента',
      );
    await prisma.cartItem.upsert({
      where: { clientId_membershipId: { clientId, membershipId } },
      update: { quantity: next },
      create: { clientId, membershipId, quantity },
    });
    return cartDto(clientId);
  },

  async setQuantity(clientId: number, membershipId: number, quantity: number) {
    const updated = await prisma.cartItem.updateMany({
      where: { clientId, membershipId },
      data: { quantity },
    });
    if (updated.count === 0) throw notFound('Позиция в корзине не найдена');
    return cartDto(clientId);
  },

  async removeItem(clientId: number, membershipId: number) {
    const deleted = await prisma.cartItem.deleteMany({ where: { clientId, membershipId } });
    if (deleted.count === 0) throw notFound('Позиция в корзине не найдена');
    return cartDto(clientId);
  },

  async clear(clientId: number) {
    await prisma.cartItem.deleteMany({ where: { clientId } });
  },

  async checkout(
    clientId: number,
    input: { promoCode?: string | null; currency: Currency; simulate: 'success' | 'fail' },
    ip: string | null = null,
  ) {
    const client = await assertClientActive(clientId);
    const rows = await cartRows(clientId);
    if (rows.length === 0) throw unprocessable('CART_EMPTY', 'Корзина пуста');
    if (rows.some((r) => !r.membership.isActive))
      throw unprocessable(
        'CART_ITEM_UNAVAILABLE',
        'В корзине есть абонемент, снятый с продажи: удалите его, чтобы продолжить',
      );
    const lines = rows.map(toLine);
    const preview = await priceLines(clientId, lines, input);

    if (input.simulate === 'fail') {
      const failed = await prisma.order.create({
        data: {
          clientId,
          status: 'FAILED',
          subtotal: preview.pricing.subtotal,
          loyaltyDiscount: preview.pricing.loyaltyDiscount,
          promoDiscount: preview.pricing.promoDiscount,
          total: preview.pricing.total,
          discountId: preview.discount?.id ?? null,
          promoCode: preview.discount?.code ?? null,
          currency: input.currency,
          exchangeRate: preview.pricing.rate,
          totalInCurrency: preview.pricing.totalInCurrency,
          items: {
            create: lines.map((l) => ({
              membershipId: l.membershipId,
              name: l.name,
              unitPrice: fromCents(l.priceCents),
              quantity: l.quantity,
              lineTotal: fromCents(l.priceCents * l.quantity),
            })),
          },
          payments: {
            create: {
              clientId,
              amount: preview.pricing.total,
              method: 'CARD_DEMO',
              status: 'FAILED',
              purpose: 'PURCHASE',
            },
          },
        },
      });
      await auditService.log({
        userId: client.userId,
        action: 'ORDER_FAILED',
        entity: 'order',
        entityId: failed.id,
        ip,
        details: { total: preview.pricing.total, currency: input.currency },
      });
      await invalidateDashboards();
      throw new AppError(
        402,
        'PAYMENT_FAILED',
        'Оплата отклонена банком. Заказ не оформлен, корзина сохранена: попробуйте ещё раз',
        { orderId: failed.id },
      );
    }

    const orderId = await prisma.$transaction(async (tx) => {
      // Price again inside the transaction: the promo code may have been used up meanwhile.
      const priced = await priceLines(clientId, lines, input, tx);
      if (priced.discount) {
        const n = await tx.$executeRaw`
          UPDATE "discounts" SET "used_count" = "used_count" + 1
          WHERE "id" = ${priced.discount.id} AND "is_active"
            AND ("max_uses" IS NULL OR "used_count" < "max_uses")`;
        if (n === 0)
          throw new AppError(422, 'PROMO_EXHAUSTED', 'Лимит использований промокода исчерпан');
      }
      const paidAt = new Date();
      const order = await tx.order.create({
        data: {
          clientId,
          status: 'PAID',
          subtotal: priced.pricing.subtotal,
          loyaltyDiscount: priced.pricing.loyaltyDiscount,
          promoDiscount: priced.pricing.promoDiscount,
          total: priced.pricing.total,
          discountId: priced.discount?.id ?? null,
          promoCode: priced.discount?.code ?? null,
          currency: input.currency,
          exchangeRate: priced.pricing.rate,
          totalInCurrency: priced.pricing.totalInCurrency,
          paidAt,
          items: {
            create: lines.map((l) => ({
              membershipId: l.membershipId,
              name: l.name,
              unitPrice: fromCents(l.priceCents),
              quantity: l.quantity,
              lineTotal: fromCents(l.priceCents * l.quantity),
            })),
          },
        },
      });

      // One client membership per unit; several units of one plan follow each other.
      const units: Array<{ row: CartRow; index: number }> = [];
      for (const r of rows)
        for (let i = 0; i < r.quantity; i += 1) units.push({ row: r, index: i });
      const shares = allocate(
        units.map((u) => cents(u.row.membership.price)),
        priced.totalCents,
      );
      const nextStart = new Map<number, Date>();
      for (const [i, u] of units.entries()) {
        const plan = u.row.membership;
        const start = nextStart.get(plan.id) ?? todayUtc();
        const end = addDays(start, plan.durationDays);
        nextStart.set(plan.id, addDays(end, 1));
        const cm = await tx.clientMembership.create({
          data: {
            clientId,
            membershipId: plan.id,
            startDate: start,
            endDate: end,
            status: 'ACTIVE',
          },
        });
        await tx.payment.create({
          data: {
            clientId,
            clientMembershipId: cm.id,
            orderId: order.id,
            amount: fromCents(shares[i]),
            method: 'CARD_DEMO',
            status: 'PAID',
            purpose: 'PURCHASE',
            paidAt,
          },
        });
      }
      await tx.cartItem.deleteMany({ where: { clientId } });
      return order.id;
    });

    await invalidateDashboards();
    await auditService.log({
      userId: client.userId,
      action: 'ORDER_PAID',
      entity: 'order',
      entityId: orderId,
      ip,
      details: { currency: input.currency },
    });
    orderService.notifyPaid(orderId);
    return orderService.get(orderId);
  },
};
