import type { MembershipStatus, PaymentMethod } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { AppError, forbidden, notFound, unprocessable } from '../errors.js';
import { membershipRepository } from '../repositories/membershipRepository.js';
import { bookingRepository } from '../repositories/bookingRepository.js';
import { toClientMembershipDtos } from './membershipDto.js';
import { addDays, maxDate, parseDateOnly, todayUtc } from '../utils/dates.js';
import { invalidateAfterScheduleChange, invalidateDashboards } from '../cache/invalidation.js';
import { toPaymentDto, paymentInclude } from './paymentService.js';
import type { AuthUser } from '../types.js';

interface PayInput {
  method: PaymentMethod;
  amount?: number;
  simulate?: 'success' | 'fail';
}

export interface PurchaseInput {
  clientId: number;
  membershipId: number;
  startDate?: string;
  renewOfId?: number;
  pay: PayInput;
}

const MAX_FUTURE_START_DAYS = 365;

export const clientMembershipService = {
  async list(clientId: number, status?: MembershipStatus) {
    return toClientMembershipDtos(await membershipRepository.listForClient(clientId, status));
  },

  async get(id: number) {
    const row = await membershipRepository.getById(id);
    if (!row) throw notFound('Абонемент клиента не найден');
    return row;
  },

  async assertAccess(user: AuthUser, id: number) {
    const row = await this.get(id);
    if (user.role === 'CLIENT' && user.clientId !== row.clientId)
      throw forbidden('Абонемент принадлежит другому клиенту');
    return row;
  },

  async purchase(input: PurchaseInput) {
    const client = await prisma.client.findUnique({
      where: { id: input.clientId },
      include: { user: true },
    });
    if (!client) throw notFound('Клиент не найден');
    if (!client.user.isActive)
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Учётная запись клиента деактивирована');
    const plan = await prisma.membership.findUnique({ where: { id: input.membershipId } });
    if (!plan) throw notFound('Вид абонемента не найден');
    if (!plan.isActive)
      throw unprocessable('VALIDATION_ERROR', 'Этот вид абонемента снят с продажи');

    const today = todayUtc();
    let startDate = input.startDate ? parseDateOnly(input.startDate) : today;
    let purpose: 'PURCHASE' | 'RENEWAL' = 'PURCHASE';

    if (input.renewOfId !== undefined) {
      const prev = await membershipRepository.getById(input.renewOfId);
      if (!prev || prev.clientId !== input.clientId)
        throw notFound('Продлеваемый абонемент не найден');
      if (prev.status === 'CANCELLED')
        throw unprocessable(
          'VALIDATION_ERROR',
          'Отменённый абонемент продлить нельзя, оформите новый',
        );
      startDate = maxDate(today, addDays(prev.endDate, 1));
      purpose = 'RENEWAL';
    } else if (
      startDate.getTime() < today.getTime() ||
      startDate.getTime() > addDays(today, MAX_FUTURE_START_DAYS).getTime()
    ) {
      throw unprocessable(
        'VALIDATION_ERROR',
        'Дата начала не может быть в прошлом или позже чем через год',
      );
    }

    const amount = input.pay.amount ?? Number(plan.price);

    if (input.pay.simulate === 'fail') {
      const failed = await prisma.payment.create({
        data: { clientId: input.clientId, amount, method: 'CARD_DEMO', status: 'FAILED', purpose },
        include: paymentInclude,
      });
      await invalidateDashboards();
      throw new AppError(
        402,
        'PAYMENT_FAILED',
        'Оплата отклонена. Абонемент не оформлен, попробуйте ещё раз',
        { paymentId: failed.id },
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      const cm = await tx.clientMembership.create({
        data: {
          clientId: input.clientId,
          membershipId: plan.id,
          startDate,
          endDate: addDays(startDate, plan.durationDays),
          status: 'ACTIVE',
        },
      });
      const payment = await tx.payment.create({
        data: {
          clientId: input.clientId,
          clientMembershipId: cm.id,
          amount,
          method: input.pay.method,
          status: 'PAID',
          purpose,
          paidAt: new Date(),
        },
        include: paymentInclude,
      });
      return { cmId: cm.id, payment };
    });
    await invalidateDashboards();

    const row = await membershipRepository.getById(created.cmId);
    const [dto] = await toClientMembershipDtos([row!]);
    return { clientMembership: dto, payment: toPaymentDto(created.payment) };
  },

  async cancel(id: number) {
    const row = await this.get(id);
    if (row.status === 'CANCELLED')
      throw new AppError(409, 'ALREADY_CANCELLED', 'Абонемент уже отменён');
    const affected = await prisma.$transaction(async (tx) => {
      await tx.clientMembership.update({ where: { id }, data: { status: 'CANCELLED' } });
      return bookingRepository.cancelActive(tx, { clientMembershipId: id });
    });
    await invalidateAfterScheduleChange(...affected);
    const [dto] = await toClientMembershipDtos([(await membershipRepository.getById(id))!]);
    return dto;
  },
};
