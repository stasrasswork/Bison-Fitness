import type { Prisma, VisitStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { notFound, unprocessable, conflict } from '../errors.js';
import { workoutService } from './workoutService.js';
import { workoutRepository } from '../repositories/workoutRepository.js';
import { toWorkoutDto } from './workoutDto.js';
import { invalidateDashboards } from '../cache/invalidation.js';
import { pageResult } from '../utils/pagination.js';
import type { AuthUser } from '../types.js';

const toVisitDto = (v: {
  id: number;
  clientId: number;
  workoutId: number;
  bookingId: number | null;
  clientMembershipId: number;
  visitedAt: Date;
  status: VisitStatus;
}) => ({
  id: v.id,
  clientId: v.clientId,
  workoutId: v.workoutId,
  bookingId: v.bookingId,
  clientMembershipId: v.clientMembershipId,
  visitedAt: v.visitedAt,
  status: v.status,
});

export const visitService = {
  async mark(user: AuthUser, workoutId: number, clientId: number, status: VisitStatus) {
    const workout = await workoutService.assertCanManageRoster(user, workoutId);
    if (workout.status === 'CANCELLED')
      throw conflict('WORKOUT_NOT_BOOKABLE', 'Занятие отменено, посещение отметить нельзя');
    if (workout.start_time.getTime() > Date.now())
      throw unprocessable(
        'WORKOUT_NOT_STARTED',
        'Отметить посещение можно только после начала занятия',
      );

    const existing = await prisma.visit.findUnique({
      where: { clientId_workoutId: { clientId, workoutId } },
    });
    let visit;
    if (existing) {
      visit = await prisma.visit.update({ where: { id: existing.id }, data: { status } });
    } else {
      const booking = await prisma.booking.findFirst({
        where: { clientId, workoutId, status: 'BOOKED' },
      });
      if (!booking) throw notFound('У клиента нет активной записи на это занятие');
      visit = await prisma.visit.create({
        data: {
          clientId,
          workoutId,
          bookingId: booking.id,
          clientMembershipId: booking.clientMembershipId,
          status,
        },
      });
    }
    await invalidateDashboards();
    return toVisitDto(visit);
  },

  async unmark(user: AuthUser, workoutId: number, clientId: number): Promise<void> {
    await workoutService.assertCanManageRoster(user, workoutId);
    const existing = await prisma.visit.findUnique({
      where: { clientId_workoutId: { clientId, workoutId } },
    });
    if (!existing) throw notFound('Отметка посещения не найдена');
    await prisma.visit.delete({ where: { id: existing.id } });
    await invalidateDashboards();
  },

  async list(q: {
    clientId?: number;
    workoutId?: number;
    status?: VisitStatus;
    from?: Date;
    to?: Date;
    page: number;
    pageSize: number;
  }) {
    const where: Prisma.VisitWhereInput = {
      clientId: q.clientId,
      workoutId: q.workoutId,
      status: q.status,
      ...(q.from || q.to ? { visitedAt: { gte: q.from, lte: q.to } } : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.visit.findMany({
        where,
        orderBy: { visitedAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.visit.count({ where }),
    ]);
    const workouts = await workoutRepository.getByIds([...new Set(rows.map((r) => r.workoutId))]);
    const byId = new Map(workouts.map((w) => [w.id, toWorkoutDto(w)]));
    return pageResult(
      rows.map((r) => ({ ...toVisitDto(r), workout: byId.get(r.workoutId) })),
      q.page,
      q.pageSize,
      total,
    );
  },
};
