import type { Prisma, PaymentMethod, PaymentPurpose, PaymentStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { AppError, notFound, unprocessable } from '../errors.js';
import { bookingRepository } from '../repositories/bookingRepository.js';
import { invalidateAfterScheduleChange, invalidateDashboards } from '../cache/invalidation.js';
import { money } from '../utils/dates.js';
import { pageResult } from '../utils/pagination.js';

export const paymentInclude = {
  client: { include: { user: { select: { fullName: true } } } },
} satisfies Prisma.PaymentInclude;
type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;

export const toPaymentDto = (p: PaymentRow) => ({
  id: p.id,
  clientId: p.clientId,
  clientName: p.client.user.fullName,
  clientMembershipId: p.clientMembershipId,
  amount: money(p.amount),
  method: p.method,
  status: p.status,
  purpose: p.purpose,
  createdAt: p.createdAt,
  paidAt: p.paidAt,
  orderId: p.orderId,
});

const SORT_FIELDS = { createdAt: 'createdAt', amount: 'amount', paidAt: 'paidAt' } as const;
export type PaymentSort = keyof typeof SORT_FIELDS;

interface PaymentFilter {
  clientId?: number;
  status?: PaymentStatus;
  method?: PaymentMethod;
  purpose?: PaymentPurpose;
  from?: Date;
  to?: Date;
}

async function list(
  filter: PaymentFilter,
  sort: PaymentSort,
  order: 'asc' | 'desc',
  page: number,
  pageSize: number,
) {
  const where: Prisma.PaymentWhereInput = {
    clientId: filter.clientId,
    status: filter.status,
    method: filter.method,
    purpose: filter.purpose,
    ...(filter.from || filter.to ? { createdAt: { gte: filter.from, lte: filter.to } } : {}),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.payment.findMany({
      where,
      orderBy: { [SORT_FIELDS[sort]]: order },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: paymentInclude,
    }),
    prisma.payment.count({ where }),
  ]);
  return pageResult(rows.map(toPaymentDto), page, pageSize, total);
}

export const paymentService = {
  list,

  async createManual(input: {
    clientId: number;
    amount: number;
    method: 'CASH' | 'TRANSFER';
    purpose?: PaymentPurpose;
    clientMembershipId?: number | null;
    status?: 'PAID' | 'PENDING';
  }) {
    const client = await prisma.client.findUnique({ where: { id: input.clientId } });
    if (!client) throw notFound('Клиент не найден');
    if (input.clientMembershipId) {
      const cm = await prisma.clientMembership.findUnique({
        where: { id: input.clientMembershipId },
      });
      if (!cm || cm.clientId !== input.clientId)
        throw unprocessable('VALIDATION_ERROR', 'Абонемент не найден у этого клиента');
    }
    const status = input.status ?? 'PAID';
    const created = await prisma.payment.create({
      data: {
        clientId: input.clientId,
        clientMembershipId: input.clientMembershipId ?? null,
        amount: input.amount,
        method: input.method,
        purpose: input.purpose ?? 'PURCHASE',
        status,
        paidAt: status === 'PAID' ? new Date() : null,
      },
      include: paymentInclude,
    });
    await invalidateDashboards();
    return toPaymentDto(created);
  },

  async payPending(id: number, clientId: number, simulate: 'success' | 'fail') {
    const payment = await prisma.payment.findUnique({ where: { id } });
    if (!payment || payment.clientId !== clientId) throw notFound('Платёж не найден');
    if (payment.status !== 'PENDING')
      throw unprocessable('PAYMENT_NOT_PENDING', 'Платёж не ожидает оплаты');
    if (simulate === 'fail') {
      throw new AppError(402, 'PAYMENT_FAILED', 'Оплата отклонена банком, попробуйте ещё раз', {
        paymentId: id,
      });
    }
    const updated = await prisma.payment.update({
      where: { id },
      data: { status: 'PAID', method: 'CARD_DEMO', paidAt: new Date() },
      include: paymentInclude,
    });
    await invalidateDashboards();
    return toPaymentDto(updated);
  },

  async refund(id: number) {
    const payment = await prisma.payment.findUnique({ where: { id } });
    if (!payment) throw notFound('Платёж не найден');
    if (payment.status !== 'PAID')
      throw unprocessable('REFUND_NOT_ALLOWED', 'Возврат возможен только для оплаченного платежа');
    const affected = await prisma.$transaction(async (tx) => {
      await tx.payment.update({ where: { id }, data: { status: 'REFUNDED' } });
      if (payment.orderId) {
        // An order becomes REFUNDED once none of its payments stays paid.
        const stillPaid = await tx.payment.count({
          where: { orderId: payment.orderId, status: 'PAID' },
        });
        if (stillPaid === 0)
          await tx.order.updateMany({
            where: { id: payment.orderId, status: 'PAID' },
            data: { status: 'REFUNDED' },
          });
      }
      if (!payment.clientMembershipId) return [];
      const cm = await tx.clientMembership.findUnique({
        where: { id: payment.clientMembershipId },
      });
      if (!cm || (cm.status !== 'ACTIVE' && cm.status !== 'FROZEN')) return [];
      await tx.clientMembership.update({ where: { id: cm.id }, data: { status: 'CANCELLED' } });
      return bookingRepository.cancelActive(tx, { clientMembershipId: cm.id });
    });
    await invalidateAfterScheduleChange(...affected);
    const updated = await prisma.payment.findUniqueOrThrow({
      where: { id },
      include: paymentInclude,
    });
    return toPaymentDto(updated);
  },
};
