import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import {
  AppError,
  conflict,
  forbidden,
  isSerializationError,
  mapDbError,
  notFound,
  unprocessable,
} from '../errors.js';
import { bookingRepository, bookingInclude } from '../repositories/bookingRepository.js';
import {
  membershipRepository,
  type ClientMembershipRow,
} from '../repositories/membershipRepository.js';
import { workoutRepository } from '../repositories/workoutRepository.js';
import { toWorkoutDto } from './workoutDto.js';
import { settingsService } from './settingsService.js';
import { invalidateAfterScheduleChange } from '../cache/invalidation.js';
import { minskDateOf } from '../utils/dates.js';
import { pageResult } from '../utils/pagination.js';
import { sleep } from '../utils/sleep.js';
import type { AuthUser } from '../types.js';

type BookingRow = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

const MAX_ATTEMPTS = 6;

/** Runs a Serializable transaction, retrying on serialization conflicts. */
export async function runSerializable<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 15000,
        timeout: 20000,
      });
    } catch (err) {
      if (!isSerializationError(err) || attempt >= MAX_ATTEMPTS) throw err;
      await sleep(10 + Math.random() * 40 * attempt);
    }
  }
}

function membershipProblem(
  cm: ClientMembershipRow,
  workoutStart: Date,
  serviceId: number,
  reserved: number,
): AppError | null {
  if (cm.status === 'FROZEN')
    return new AppError(
      409,
      'MEMBERSHIP_FROZEN',
      'Абонемент заморожен, запись на занятия недоступна',
    );
  if (cm.status !== 'ACTIVE') {
    return new AppError(
      409,
      'MEMBERSHIP_NOT_ACTIVE',
      cm.status === 'EXPIRED' ? 'Срок действия абонемента истёк' : 'Абонемент отменён',
    );
  }
  const day = minskDateOf(workoutStart).getTime();
  if (day < cm.startDate.getTime() || day > cm.endDate.getTime()) {
    return new AppError(422, 'MEMBERSHIP_NOT_COVERED', 'Абонемент не действует на дату занятия');
  }
  if (!cm.membership.services.some((s) => s.serviceId === serviceId)) {
    return new AppError(
      422,
      'MEMBERSHIP_NOT_COVERED',
      'Абонемент не включает услугу этого занятия',
    );
  }
  const total = cm.membership.visitsTotal;
  if (total !== null && cm.visitsUsed + reserved >= total) {
    return new AppError(409, 'NO_VISITS_LEFT', 'В абонементе не осталось посещений');
  }
  return null;
}

async function toBookingDtos(rows: BookingRow[], showClient: boolean) {
  const workouts = await workoutRepository.getByIds([...new Set(rows.map((r) => r.workoutId))]);
  const byId = new Map(workouts.map((w) => [w.id, toWorkoutDto(w)]));
  const minHours = await settingsService.getInt('cancel_min_hours');
  return rows.map((b) => {
    const workout = byId.get(b.workoutId)!;
    return {
      id: b.id,
      clientId: b.clientId,
      workoutId: b.workoutId,
      clientMembershipId: b.clientMembershipId,
      status: b.status,
      createdAt: b.createdAt,
      cancelledAt: b.cancelledAt,
      cancellableUntil:
        b.status === 'BOOKED'
          ? new Date(new Date(workout.startTime).getTime() - minHours * 3_600_000).toISOString()
          : null,
      workout,
      ...(showClient ? { clientName: b.client.user.fullName } : {}),
    };
  });
}

interface BookInput {
  actor: AuthUser;
  workoutId: number;
  clientId?: number;
  clientMembershipId?: number;
}

export const bookingService = {
  async book(input: BookInput) {
    const { actor } = input;
    let clientId: number;
    if (actor.role === 'CLIENT') {
      if (!actor.clientId) throw forbidden();
      if (input.clientId !== undefined && input.clientId !== actor.clientId)
        throw forbidden('Нельзя записать другого клиента');
      clientId = actor.clientId;
    } else {
      if (input.clientId === undefined)
        throw unprocessable('VALIDATION_ERROR', 'Укажите клиента (clientId)');
      clientId = input.clientId;
    }

    const client = await prisma.client.findUnique({
      where: { id: clientId },
      include: { user: true },
    });
    if (!client) throw notFound('Клиент не найден');
    if (!client.user.isActive)
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Учётная запись клиента деактивирована');

    const bookingId = await runSerializable(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "workouts" WHERE "id" = ${input.workoutId} FOR UPDATE`;
      const workout = await tx.workout.findUnique({
        where: { id: input.workoutId },
        include: { type: true },
      });
      if (!workout) throw notFound('Занятие не найдено');
      if (workout.status !== 'SCHEDULED')
        throw conflict(
          'WORKOUT_NOT_BOOKABLE',
          'Занятие отменено или уже завершено, запись невозможна',
        );
      if (workout.startTime.getTime() <= Date.now())
        throw unprocessable('WORKOUT_IN_PAST', 'Занятие уже началось, запись невозможна');

      const duplicate = await tx.booking.findFirst({
        where: { clientId, workoutId: workout.id, status: 'BOOKED' },
      });
      if (duplicate) throw conflict('ALREADY_BOOKED', 'Вы уже записаны на это занятие');

      const memberships = (
        await membershipRepository.listForClient(clientId, undefined, tx)
      ).filter((m) => m.status !== 'CANCELLED' || input.clientMembershipId === m.id);
      const reserved = await membershipRepository.activeBookingCounts(
        memberships.map((m) => m.id),
        tx,
      );

      let chosen: ClientMembershipRow | undefined;
      if (input.clientMembershipId !== undefined) {
        chosen = memberships.find((m) => m.id === input.clientMembershipId);
        if (!chosen)
          throw unprocessable(
            'MEMBERSHIP_NOT_COVERED',
            'Указанный абонемент не принадлежит клиенту',
          );
        const problem = membershipProblem(
          chosen,
          workout.startTime,
          workout.type.serviceId,
          reserved.get(chosen.id) ?? 0,
        );
        if (problem) throw problem;
      } else {
        if (memberships.length === 0)
          throw unprocessable(
            'NO_ACTIVE_MEMBERSHIP',
            'У клиента нет абонемента. Оформите абонемент, чтобы записаться',
          );
        const valid = memberships
          .filter(
            (m) =>
              membershipProblem(
                m,
                workout.startTime,
                workout.type.serviceId,
                reserved.get(m.id) ?? 0,
              ) === null,
          )
          .sort((a, b) => a.endDate.getTime() - b.endDate.getTime());
        if (valid.length === 0) {
          const ranked = [...memberships].sort(
            (a, b) =>
              Number(b.status === 'ACTIVE') - Number(a.status === 'ACTIVE') ||
              b.endDate.getTime() - a.endDate.getTime(),
          );
          throw membershipProblem(
            ranked[0],
            workout.startTime,
            workout.type.serviceId,
            reserved.get(ranked[0].id) ?? 0,
          )!;
        }
        chosen = valid[0];
      }

      const overlapping = await tx.booking.findFirst({
        where: {
          clientId,
          status: 'BOOKED',
          workout: {
            status: { not: 'CANCELLED' },
            startTime: { lt: workout.endTime },
            endTime: { gt: workout.startTime },
          },
        },
      });
      if (overlapping)
        throw conflict('BOOKING_TIME_CONFLICT', 'У вас уже есть запись на занятие в это же время');

      const seats = await tx.$queryRaw<
        Array<{ free: number }>
      >`SELECT "free" FROM "v_workout_free_seats" WHERE "workout_id" = ${workout.id}`;
      if (!seats[0] || seats[0].free <= 0)
        throw conflict('NO_FREE_SEATS', 'На занятии не осталось свободных мест');

      const created = await tx.booking.create({
        data: { clientId, workoutId: workout.id, clientMembershipId: chosen.id },
      });
      return created.id;
    });

    const row = await prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: bookingInclude,
    });
    const [dto] = await toBookingDtos([row], true);
    await invalidateAfterScheduleChange(new Date(dto.workout.startTime));
    return dto;
  },

  async cancel(actor: AuthUser, id: number) {
    const booking = await prisma.booking.findUnique({ where: { id }, include: { workout: true } });
    if (!booking) throw notFound('Запись не найдена');
    if (actor.role === 'CLIENT' && actor.clientId !== booking.clientId)
      throw forbidden('Запись принадлежит другому клиенту');
    if (booking.status === 'CANCELLED') throw conflict('ALREADY_CANCELLED', 'Запись уже отменена');
    if (await prisma.visit.findFirst({ where: { bookingId: id } }))
      throw conflict('CONFLICT', 'По записи уже отмечено посещение, отмена невозможна');

    if (actor.role === 'CLIENT') {
      const minHours = await settingsService.getInt('cancel_min_hours');
      const deadline = booking.workout.startTime.getTime() - minHours * 3_600_000;
      if (Date.now() > deadline) {
        throw unprocessable(
          'CANCEL_TOO_LATE',
          `Отменить запись можно не позднее чем за ${minHours} ч до начала занятия`,
        );
      }
    }

    try {
      await prisma.booking.update({
        where: { id },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
    } catch (err) {
      throw mapDbError(err) ?? err;
    }
    await invalidateAfterScheduleChange(booking.workout.startTime);
    const row = await prisma.booking.findUniqueOrThrow({ where: { id }, include: bookingInclude });
    return (await toBookingDtos([row], true))[0];
  },

  async listMine(
    clientId: number,
    q: { status?: 'BOOKED' | 'CANCELLED'; from?: Date; to?: Date; page: number; pageSize: number },
  ) {
    return this.list({ clientId, ...q }, 'startTime', 'asc', false);
  },

  async list(
    q: {
      clientId?: number;
      workoutId?: number;
      status?: 'BOOKED' | 'CANCELLED';
      from?: Date;
      to?: Date;
      page: number;
      pageSize: number;
    },
    sort: 'createdAt' | 'startTime',
    order: 'asc' | 'desc',
    showClient: boolean,
  ) {
    const where: Prisma.BookingWhereInput = {
      clientId: q.clientId,
      workoutId: q.workoutId,
      status: q.status,
      ...(q.from || q.to ? { workout: { startTime: { gte: q.from, lte: q.to } } } : {}),
    };
    const orderBy: Prisma.BookingOrderByWithRelationInput =
      sort === 'startTime' ? { workout: { startTime: order } } : { createdAt: order };
    const { items, total } = await bookingRepository.list(
      where,
      orderBy,
      (q.page - 1) * q.pageSize,
      q.pageSize,
    );
    return pageResult(await toBookingDtos(items, showClient), q.page, q.pageSize, total);
  },
};
