import { prisma } from '../config/prisma.js';
import { AppError, forbidden, notFound, unprocessable } from '../errors.js';
import { bookingRepository } from '../repositories/bookingRepository.js';
import { settingsService } from './settingsService.js';
import { clientMembershipService } from './clientMembershipService.js';
import { toFreezeDto } from './membershipDto.js';
import { invalidateAfterScheduleChange } from '../cache/invalidation.js';
import { addDays, minskDayStart, todayUtc } from '../utils/dates.js';
import { runSerializable } from './bookingService.js';
import type { AuthUser } from '../types.js';

export const freezeService = {
  async list(user: AuthUser, clientMembershipId: number) {
    await clientMembershipService.assertAccess(user, clientMembershipId);
    const freezes = await prisma.freeze.findMany({
      where: { clientMembershipId },
      orderBy: { startDate: 'desc' },
    });
    return freezes.map(toFreezeDto);
  },

  async create(user: AuthUser, clientMembershipId: number, days: number) {
    const cm = await clientMembershipService.assertAccess(user, clientMembershipId);
    const today = todayUtc();
    if (cm.status !== 'ACTIVE' || cm.endDate.getTime() < today.getTime()) {
      throw new AppError(
        409,
        'MEMBERSHIP_NOT_ACTIVE',
        cm.status === 'FROZEN'
          ? 'Абонемент уже заморожен'
          : 'Заморозить можно только действующий абонемент',
      );
    }
    const maxDays = await settingsService.getInt('freeze_max_days');
    if (days > maxDays)
      throw unprocessable('FREEZE_TOO_LONG', `Заморозка не может быть длиннее ${maxDays} дн.`);

    const maxPerYear = await settingsService.getInt('freeze_max_per_year');
    const used = await prisma.freeze.count({
      where: {
        clientMembership: { clientId: cm.clientId },
        status: { not: 'CANCELLED' },
        startDate: { gt: addDays(today, -365), lte: today },
      },
    });
    if (used >= maxPerYear)
      throw new AppError(
        409,
        'FREEZE_LIMIT_PER_YEAR',
        `Исчерпан лимит заморозок: не более ${maxPerYear} в год`,
      );

    const endDate = addDays(today, days - 1);
    const result = await runSerializable(async (tx) => {
      const freeze = await tx.freeze.create({
        data: { clientMembershipId, startDate: today, endDate, days, status: 'ACTIVE' },
      });
      const affected = await bookingRepository.cancelActive(tx, {
        clientMembershipId,
        workout: {
          startTime: { gte: minskDayStart(today), lt: minskDayStart(addDays(endDate, 1)) },
        },
      });
      return { freeze, affected };
    });
    await invalidateAfterScheduleChange(...result.affected);
    return toFreezeDto(result.freeze);
  },

  async cancel(user: AuthUser, freezeId: number) {
    const freeze = await prisma.freeze.findUnique({ where: { id: freezeId } });
    if (!freeze) throw notFound('Заморозка не найдена');
    const cm = await clientMembershipService.get(freeze.clientMembershipId);
    if (user.role === 'CLIENT' && user.clientId !== cm.clientId)
      throw forbidden('Заморозка принадлежит другому клиенту');
    if (freeze.status !== 'ACTIVE')
      throw new AppError(409, 'ALREADY_CANCELLED', 'Заморозка уже завершена или отменена');
    const updated = await prisma.freeze.update({
      where: { id: freezeId },
      data: { status: 'CANCELLED' },
    });
    await invalidateAfterScheduleChange();
    return toFreezeDto(updated);
  },
};
