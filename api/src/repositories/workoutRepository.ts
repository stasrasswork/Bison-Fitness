import { Prisma } from '@prisma/client';
import { prisma, } from '../config/prisma.js';

export interface WorkoutRow {
  id: number;
  start_time: Date;
  end_time: Date;
  capacity: number;
  status: 'SCHEDULED' | 'CANCELLED' | 'COMPLETED';
  booked: number;
  free: number;
  type_id: number;
  type_name: string;
  is_personal: boolean;
  service_id: number;
  room_id: number;
  room_name: string;
  trainer_id: number;
  trainer_name: string;
  specialization: string;
}

const SELECT = Prisma.sql`
  SELECT w."id", w."start_time", w."end_time", w."capacity", w."status",
         s."booked", (w."capacity" - s."booked")::int AS free,
         t."id" AS type_id, t."name" AS type_name, t."is_personal", t."service_id",
         r."id" AS room_id, r."name" AS room_name,
         tr."id" AS trainer_id, u."full_name" AS trainer_name, tr."specialization"
  FROM "workouts" w
  CROSS JOIN LATERAL (
    SELECT COUNT(*)::int AS booked FROM "bookings" b WHERE b."workout_id" = w."id" AND b."status" = 'BOOKED'
  ) s
  JOIN "workout_types" t ON t."id" = w."type_id"
  JOIN "rooms" r ON r."id" = w."room_id"
  JOIN "trainers" tr ON tr."id" = w."trainer_id"
  JOIN "users" u ON u."id" = tr."user_id"`;

export interface WorkoutFilter {
  from: Date;
  to: Date;
  typeId?: number;
  trainerId?: number;
  roomId?: number;
  status?: 'SCHEDULED' | 'CANCELLED' | 'COMPLETED';
}

export const workoutRepository = {
  async list(f: WorkoutFilter): Promise<WorkoutRow[]> {
    const conds: Prisma.Sql[] = [Prisma.sql`w."start_time" >= ${f.from}`, Prisma.sql`w."start_time" < ${f.to}`];
    if (f.typeId) conds.push(Prisma.sql`w."type_id" = ${f.typeId}`);
    if (f.trainerId) conds.push(Prisma.sql`w."trainer_id" = ${f.trainerId}`);
    if (f.roomId) conds.push(Prisma.sql`w."room_id" = ${f.roomId}`);
    if (f.status) conds.push(Prisma.sql`w."status" = ${f.status}::"WorkoutStatus"`);
    return prisma.$queryRaw<WorkoutRow[]>(Prisma.sql`${SELECT} WHERE ${Prisma.join(conds, ' AND ')} ORDER BY w."start_time", w."id"`);
  },

  async getById(id: number): Promise<WorkoutRow | null> {
    const rows = await prisma.$queryRaw<WorkoutRow[]>(Prisma.sql`${SELECT} WHERE w."id" = ${id}`);
    return rows[0] ?? null;
  },

  async getByIds(ids: number[]): Promise<WorkoutRow[]> {
    if (ids.length === 0) return [];
    return prisma.$queryRaw<WorkoutRow[]>(Prisma.sql`${SELECT} WHERE w."id" IN (${Prisma.join(ids)}) ORDER BY w."start_time", w."id"`);
  },

  async trainerWorkouts(trainerId: number, from: Date, to: Date, skip: number, take: number) {
    const [rows, count] = await Promise.all([
      prisma.$queryRaw<WorkoutRow[]>(
        Prisma.sql`${SELECT} WHERE w."trainer_id" = ${trainerId} AND w."start_time" >= ${from} AND w."start_time" < ${to}
                   ORDER BY w."start_time", w."id" LIMIT ${take} OFFSET ${skip}`,
      ),
      prisma.workout.count({ where: { trainerId, startTime: { gte: from, lt: to } } }),
    ]);
    return { rows, total: count };
  },

  findRaw: (id: number) => prisma.workout.findUnique({ where: { id }, include: { type: true, room: true } }),
};
