import { prisma } from '../config/prisma.js';
import { AppError, conflict, forbidden, notFound, unprocessable } from '../errors.js';
import { workoutRepository, type WorkoutRow } from '../repositories/workoutRepository.js';
import { toWorkoutDto, type WorkoutDto } from './workoutDto.js';
import { cached, TTL, type CacheStatus } from '../cache/cache.js';
import { invalidateAfterScheduleChange, scheduleKey } from '../cache/invalidation.js';
import {
  DAY_MS,
  addDays,
  minskDayStart,
  minskDateOf,
  parseDateOnly,
  weekRange,
} from '../utils/dates.js';
import type { AuthUser } from '../types.js';

interface ScheduleQuery {
  week?: string;
  date?: string;
  from?: Date;
  to?: Date;
  typeId?: number;
  trainerId?: number;
  roomId?: number;
  onlyFree?: boolean;
  status?: 'SCHEDULED' | 'CANCELLED' | 'COMPLETED';
}

interface ScheduleResult {
  items: WorkoutDto[];
  meta: { from: string; to: string; week: string | null; cached: boolean };
  cache: CacheStatus;
}

const MAX_RANGE_DAYS = 92;

interface WorkoutInput {
  typeId: number;
  roomId: number;
  trainerId: number;
  startTime: Date;
  endTime: Date;
  capacity?: number;
}

async function ensureRefs(input: Partial<WorkoutInput>): Promise<void> {
  if (
    input.typeId !== undefined &&
    !(await prisma.workoutType.findUnique({ where: { id: input.typeId } }))
  ) {
    throw unprocessable('VALIDATION_ERROR', 'Тип тренировки не найден');
  }
  if (input.roomId !== undefined) {
    const room = await prisma.room.findUnique({ where: { id: input.roomId } });
    if (!room) throw unprocessable('VALIDATION_ERROR', 'Зал не найден');
    if (!room.isActive) throw unprocessable('VALIDATION_ERROR', 'Зал деактивирован');
  }
  if (input.trainerId !== undefined) {
    const trainer = await prisma.trainer.findUnique({ where: { id: input.trainerId } });
    if (!trainer) throw unprocessable('VALIDATION_ERROR', 'Тренер не найден');
    if (!trainer.isActive) throw unprocessable('VALIDATION_ERROR', 'Тренер деактивирован');
  }
}

export const workoutService = {
  async schedule(q: ScheduleQuery): Promise<ScheduleResult> {
    const baseFilter = { typeId: q.typeId, trainerId: q.trainerId, roomId: q.roomId };
    const postFilter = (items: WorkoutDto[]): WorkoutDto[] => {
      let result = items;
      if (q.status) result = result.filter((w) => w.status === q.status);
      if (q.onlyFree) result = result.filter((w) => w.status === 'SCHEDULED' && w.free > 0);
      return result;
    };

    if (q.from && q.to) {
      if (q.to.getTime() <= q.from.getTime())
        throw unprocessable('VALIDATION_ERROR', 'Дата окончания периода должна быть позже начала');
      if (q.to.getTime() - q.from.getTime() > MAX_RANGE_DAYS * DAY_MS) {
        throw unprocessable('VALIDATION_ERROR', `Период не может превышать ${MAX_RANGE_DAYS} дней`);
      }
      const rows = await workoutRepository.list({ from: q.from, to: q.to, ...baseFilter });
      return {
        items: postFilter(rows.map(toWorkoutDto)),
        meta: { from: q.from.toISOString(), to: q.to.toISOString(), week: null, cached: false },
        cache: 'BYPASS',
      };
    }

    const anchor = q.date
      ? parseDateOnly(q.date)
      : q.week
        ? parseDateOnly(q.week)
        : minskDateOf(new Date());
    const { fromInstant, toInstant, label } = weekRange(anchor);
    const key = scheduleKey(label, q.roomId, q.typeId, q.trainerId);
    const { value, status } = await cached<WorkoutDto[]>(key, TTL.schedule, async () =>
      (await workoutRepository.list({ from: fromInstant, to: toInstant, ...baseFilter })).map(
        toWorkoutDto,
      ),
    );

    let items = value;
    let from = fromInstant;
    let to = toInstant;
    if (q.date) {
      from = minskDayStart(anchor);
      to = minskDayStart(addDays(anchor, 1));
      items = items.filter((w) => {
        const t = new Date(w.startTime).getTime();
        return t >= from.getTime() && t < to.getTime();
      });
    }
    return {
      items: postFilter(items),
      meta: {
        from: from.toISOString(),
        to: to.toISOString(),
        week: label,
        cached: status === 'HIT',
      },
      cache: status,
    };
  },

  async get(id: number): Promise<WorkoutDto> {
    const row = await workoutRepository.getById(id);
    if (!row) throw notFound('Занятие не найдено');
    return toWorkoutDto(row);
  },

  async create(input: WorkoutInput): Promise<WorkoutDto> {
    await ensureRefs(input);
    const room = await prisma.room.findUniqueOrThrow({ where: { id: input.roomId } });
    const capacity = input.capacity ?? room.capacity;
    if (capacity > room.capacity) {
      throw unprocessable(
        'CAPACITY_EXCEEDS_ROOM',
        `Вместимость занятия больше вместимости зала (${room.capacity})`,
      );
    }
    const created = await prisma.workout.create({ data: { ...input, capacity } });
    await invalidateAfterScheduleChange(created.startTime);
    return this.get(created.id);
  },

  async update(id: number, input: Partial<WorkoutInput>): Promise<WorkoutDto> {
    const current = await prisma.workout.findUnique({ where: { id } });
    if (!current) throw notFound('Занятие не найдено');
    if (current.status !== 'SCHEDULED')
      throw conflict('WORKOUT_NOT_BOOKABLE', 'Отменённое или завершённое занятие нельзя изменить');
    await ensureRefs(input);
    const start = input.startTime ?? current.startTime;
    const end = input.endTime ?? current.endTime;
    if (end.getTime() <= start.getTime())
      throw unprocessable('VALIDATION_ERROR', 'Время окончания должно быть позже времени начала');
    if (input.capacity !== undefined || input.roomId !== undefined) {
      const room = await prisma.room.findUniqueOrThrow({
        where: { id: input.roomId ?? current.roomId },
      });
      if ((input.capacity ?? current.capacity) > room.capacity) {
        throw unprocessable(
          'CAPACITY_EXCEEDS_ROOM',
          `Вместимость занятия больше вместимости зала (${room.capacity})`,
        );
      }
    }
    await prisma.workout.update({ where: { id }, data: input });
    await invalidateAfterScheduleChange(current.startTime, start);
    return this.get(id);
  },

  async cancel(id: number): Promise<WorkoutDto> {
    const current = await prisma.workout.findUnique({ where: { id } });
    if (!current) throw notFound('Занятие не найдено');
    if (current.status === 'CANCELLED') throw conflict('ALREADY_CANCELLED', 'Занятие уже отменено');
    await prisma.workout.update({ where: { id }, data: { status: 'CANCELLED' } });
    await invalidateAfterScheduleChange(current.startTime);
    return this.get(id);
  },

  async remove(id: number): Promise<void> {
    const current = await prisma.workout.findUnique({ where: { id } });
    if (!current) throw notFound('Занятие не найдено');
    const [bookings, visits] = await Promise.all([
      prisma.booking.count({ where: { workoutId: id } }),
      prisma.visit.count({ where: { workoutId: id } }),
    ]);
    if (bookings + visits > 0) {
      throw new AppError(
        409,
        'RESOURCE_IN_USE',
        'На занятие есть записи или посещения, используйте отмену занятия',
      );
    }
    await prisma.workout.delete({ where: { id } });
    await invalidateAfterScheduleChange(current.startTime);
  },

  async assertCanManageRoster(user: AuthUser, workoutId: number): Promise<WorkoutRow> {
    const row = await workoutRepository.getById(workoutId);
    if (!row) throw notFound('Занятие не найдено');
    if (user.role === 'TRAINER' && user.trainerId !== row.trainer_id)
      throw forbidden('Занятие проводит другой тренер');
    return row;
  },

  async roster(user: AuthUser, workoutId: number) {
    const row = await this.assertCanManageRoster(user, workoutId);
    const bookings = await prisma.booking.findMany({
      where: { workoutId },
      include: { client: { include: { user: { select: { fullName: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
    const visits = await prisma.visit.findMany({ where: { workoutId } });
    const visitByClient = new Map(visits.map((v) => [v.clientId, v]));
    return {
      workout: toWorkoutDto(row),
      items: bookings.map((b) => ({
        bookingId: b.id,
        clientId: b.clientId,
        clientName: b.client.user.fullName,
        status: b.status,
        visit: visitByClient.has(b.clientId)
          ? { id: visitByClient.get(b.clientId)!.id, status: visitByClient.get(b.clientId)!.status }
          : null,
      })),
    };
  },

  async trainerSchedule(trainerId: number, from: Date, to: Date, page: number, pageSize: number) {
    const { rows, total } = await workoutRepository.trainerWorkouts(
      trainerId,
      from,
      to,
      (page - 1) * pageSize,
      pageSize,
    );
    return { items: rows.map(toWorkoutDto), meta: { page, pageSize, total } };
  },
};
