import type { Currency, OrderStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { AppError, notFound } from '../errors.js';
import { money, toDateOnly } from '../utils/dates.js';
import { pageResult } from '../utils/pagination.js';
import { auditService } from './auditService.js';
import { paymentService } from './paymentService.js';
import { queueMailJob, sendMailInBackground } from './mail/mailService.js';
import { mailTemplates } from './mail/templates.js';
import { normalizeLang, type Lang } from '../i18n/server.js';
import { renderReceiptPdf } from '../pdf/receiptPdf.js';

const orderInclude = {
  client: { include: { user: { select: { fullName: true, email: true, locale: true } } } },
  items: { orderBy: { id: 'asc' } },
  payments: {
    orderBy: { id: 'asc' },
    include: { clientMembership: { include: { membership: { select: { name: true } } } } },
  },
} satisfies Prisma.OrderInclude;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export function toOrderDto(o: OrderRow) {
  return {
    id: o.id,
    clientId: o.clientId,
    clientName: o.client.user.fullName,
    clientEmail: o.client.user.email,
    status: o.status,
    subtotal: money(o.subtotal),
    loyaltyDiscount: money(o.loyaltyDiscount),
    promoDiscount: money(o.promoDiscount),
    promoCode: o.promoCode,
    total: money(o.total),
    currency: o.currency,
    exchangeRate: Number(o.exchangeRate),
    totalInCurrency: money(o.totalInCurrency),
    createdAt: o.createdAt,
    paidAt: o.paidAt,
    itemsCount: o.items.reduce((acc, i) => acc + i.quantity, 0),
    items: o.items.map((i) => ({
      membershipId: i.membershipId,
      name: i.name,
      unitPrice: money(i.unitPrice),
      quantity: i.quantity,
      lineTotal: money(i.lineTotal),
    })),
    memberships: o.payments
      .filter((p) => p.clientMembership)
      .map((p) => ({
        id: p.clientMembership!.id,
        name: p.clientMembership!.membership.name,
        startDate: toDateOnly(p.clientMembership!.startDate),
        endDate: toDateOnly(p.clientMembership!.endDate),
        status: p.clientMembership!.status,
        paymentId: p.id,
        paymentStatus: p.status,
        amount: money(p.amount),
      })),
  };
}
export type OrderDto = ReturnType<typeof toOrderDto>;

const SORT = { createdAt: 'createdAt', total: 'total', paidAt: 'paidAt', id: 'id' } as const;
export type OrderSort = keyof typeof SORT;

export interface OrderFilter {
  clientId?: number;
  status?: OrderStatus;
  currency?: Currency;
  search?: string;
  from?: Date;
  to?: Date;
  hasPromo?: boolean;
}

function whereOf(f: OrderFilter): Prisma.OrderWhereInput {
  const where: Prisma.OrderWhereInput = {
    clientId: f.clientId,
    status: f.status,
    currency: f.currency,
    ...(f.from || f.to ? { createdAt: { gte: f.from, lte: f.to } } : {}),
    ...(f.hasPromo === undefined
      ? {}
      : f.hasPromo
        ? { promoCode: { not: null } }
        : { promoCode: null }),
  };
  if (f.search) {
    const id = /^#?\d{1,9}$/.test(f.search) ? Number(f.search.replace('#', '')) : null;
    where.OR = [
      ...(id ? [{ id }] : []),
      { promoCode: { contains: f.search, mode: 'insensitive' } },
      { client: { user: { fullName: { contains: f.search, mode: 'insensitive' } } } },
      { client: { user: { email: { contains: f.search, mode: 'insensitive' } } } },
      { items: { some: { name: { contains: f.search, mode: 'insensitive' } } } },
    ];
  }
  return where;
}

async function loadOrder(id: number) {
  const o = await prisma.order.findUnique({ where: { id }, include: orderInclude });
  if (!o) throw notFound('Заказ не найден');
  return o;
}

export const orderService = {
  async list(
    filter: OrderFilter,
    sort: OrderSort,
    order: 'asc' | 'desc',
    page: number,
    pageSize: number,
  ) {
    const where = whereOf(filter);
    const [rows, total, sums] = await prisma.$transaction([
      prisma.order.findMany({
        where,
        orderBy: [{ [SORT[sort]]: order }, { id: order }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: orderInclude,
      }),
      prisma.order.count({ where }),
      prisma.order.aggregate({
        where: { ...where, status: filter.status ?? 'PAID' },
        _sum: { total: true, loyaltyDiscount: true, promoDiscount: true },
      }),
    ]);
    return {
      ...pageResult(rows.map(toOrderDto), page, pageSize, total),
      summary: {
        total: money(sums._sum.total),
        discounts: money(
          Number(sums._sum.loyaltyDiscount ?? 0) + Number(sums._sum.promoDiscount ?? 0),
        ),
      },
    };
  },

  async get(id: number, clientId?: number): Promise<OrderDto> {
    const o = await loadOrder(id);
    if (clientId !== undefined && o.clientId !== clientId) throw notFound('Заказ не найден');
    return toOrderDto(o);
  },

  async receipt(
    id: number,
    lang: Lang,
    clientId?: number,
  ): Promise<{ order: OrderDto; pdf: Buffer }> {
    const order = await this.get(id, clientId);
    return { order, pdf: await renderReceiptPdf(order, lang) };
  },

  /** Sends the "order paid" letter with the PDF receipt attached (in the client's language). */
  notifyPaid(orderId: number): void {
    queueMailJob(
      (async () => {
        const o = await loadOrder(orderId);
        const lang = normalizeLang(o.client.user.locale);
        const dto = toOrderDto(o);
        sendMailInBackground(
          o.client.user.email,
          mailTemplates.orderPaid(lang, o.client.user.fullName, dto),
          async () => [
            {
              filename: `bison-receipt-${orderId}.pdf`,
              content: await renderReceiptPdf(dto, lang),
              contentType: 'application/pdf',
            },
          ],
        );
      })(),
      `Не удалось подготовить письмо об оплате заказа ${orderId}`,
    );
  },

  async refund(id: number, actorId: number) {
    const o = await loadOrder(id);
    if (o.status !== 'PAID')
      throw new AppError(422, 'REFUND_NOT_ALLOWED', 'Вернуть можно только оплаченный заказ');
    for (const p of o.payments) {
      if (p.status === 'PAID') await paymentService.refund(p.id);
    }
    await prisma.order.update({ where: { id }, data: { status: 'REFUNDED' } });
    await auditService.log({
      userId: actorId,
      action: 'ORDER_REFUNDED',
      entity: 'order',
      entityId: id,
      details: { total: money(o.total) },
    });
    this.notifyRefunded(id);
    return this.get(id);
  },

  /** Sends the "order refunded" letter (in the client's language). */
  notifyRefunded(orderId: number): void {
    queueMailJob(
      (async () => {
        const o = await loadOrder(orderId);
        sendMailInBackground(
          o.client.user.email,
          mailTemplates.orderRefunded(
            normalizeLang(o.client.user.locale),
            o.client.user.fullName,
            orderId,
            money(o.total),
          ),
        );
      })(),
      `Не удалось подготовить письмо о возврате заказа ${orderId}`,
    );
  },
};
