import bcrypt from 'bcryptjs';
import request from 'supertest';
import type { Role } from '@prisma/client';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { signTokens } from '../src/services/tokenService.js';
import { closeRedis, initRedis } from '../src/cache/redis.js';
import { env } from '../src/config/env.js';

export { prisma };
export const app = createApp();
export const api = () => request(app);

const HOUR = 3_600_000;
const DAY = 86_400_000;
let counter = 0;
export const uid = (): string => `${Date.now().toString(36)}${(counter += 1).toString(36)}`;
const PASSWORD_HASH = bcrypt.hashSync('Demo123!', 4);

export async function startRedis(): Promise<void> {
  initRedis(env.REDIS_URL);
  for (let i = 0; i < 50; i += 1) {
    const { redisStatus } = await import('../src/cache/redis.js');
    if ((await redisStatus()) === 'up') return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Redis is not available for tests');
}

export async function flushRedis(): Promise<void> {
  const { getRedis } = await import('../src/cache/redis.js');
  await getRedis()?.flushdb();
}

export { closeRedis };

export interface TestUser {
  userId: number;
  clientId: number | null;
  trainerId: number | null;
  email: string;
  role: Role;
  token: string;
}

export const bearer = (u: { token: string }) => ({ Authorization: `Bearer ${u.token}` });

function tokenOf(
  userId: number,
  role: Role,
  clientId: number | null,
  trainerId: number | null,
): string {
  return signTokens({ id: userId, role, clientId, trainerId }).accessToken;
}

export async function makeClient(name = 'Тестовый Клиент'): Promise<TestUser> {
  const email = `t_${uid()}@test.fit`;
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: PASSWORD_HASH,
      role: 'CLIENT',
      fullName: name,
      client: { create: {} },
    },
    include: { client: true },
  });
  return {
    userId: user.id,
    clientId: user.client!.id,
    trainerId: null,
    email,
    role: 'CLIENT',
    token: tokenOf(user.id, 'CLIENT', user.client!.id, null),
  };
}

export async function makeTrainer(name = 'Тестовый Тренер'): Promise<TestUser> {
  const email = `tr_${uid()}@test.fit`;
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: PASSWORD_HASH,
      role: 'TRAINER',
      fullName: name,
      trainer: { create: { specialization: 'Тест' } },
    },
    include: { trainer: true },
  });
  return {
    userId: user.id,
    clientId: null,
    trainerId: user.trainer!.id,
    email,
    role: 'TRAINER',
    token: tokenOf(user.id, 'TRAINER', null, user.trainer!.id),
  };
}

export async function seededUser(email: string): Promise<TestUser> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { email },
    include: { client: true, trainer: true },
  });
  return {
    userId: user.id,
    clientId: user.client?.id ?? null,
    trainerId: user.trainer?.id ?? null,
    email,
    role: user.role,
    token: tokenOf(user.id, user.role, user.client?.id ?? null, user.trainer?.id ?? null),
  };
}

export const admin = () => seededUser('admin@bison.fit');
export const manager = () => seededUser('manager@bison.fit');

export async function baseType(): Promise<{ typeId: number; serviceId: number }> {
  const t = await prisma.workoutType.findFirstOrThrow({
    where: { isPersonal: false },
    orderBy: { id: 'asc' },
  });
  return { typeId: t.id, serviceId: t.serviceId };
}

export async function otherServiceId(excluding: number): Promise<number> {
  return (await prisma.service.findFirstOrThrow({ where: { id: { not: excluding } } })).id;
}

export interface WorkoutFixture {
  id: number;
  roomId: number;
  trainerId: number;
  typeId: number;
  serviceId: number;
  startTime: Date;
  endTime: Date;
  capacity: number;
}

export async function makeWorkout(
  opts: {
    startInHours?: number;
    durationMin?: number;
    capacity?: number;
    typeId?: number;
    trainerId?: number;
    roomId?: number;
  } = {},
): Promise<WorkoutFixture> {
  const capacity = opts.capacity ?? 5;
  const type = opts.typeId
    ? await prisma.workoutType.findUniqueOrThrow({ where: { id: opts.typeId } })
    : await prisma.workoutType.findFirstOrThrow({ where: { isPersonal: false } });
  const room = opts.roomId
    ? await prisma.room.findUniqueOrThrow({ where: { id: opts.roomId } })
    : await prisma.room.create({ data: { name: `Зал ${uid()}`, capacity: Math.max(capacity, 1) } });
  let trainerId = opts.trainerId;
  if (!trainerId) {
    const t = await makeTrainer();
    trainerId = t.trainerId!;
  }
  const start = new Date(Date.now() + (opts.startInHours ?? 48) * HOUR);
  const end = new Date(start.getTime() + (opts.durationMin ?? 60) * 60_000);
  const w = await prisma.workout.create({
    data: { typeId: type.id, roomId: room.id, trainerId, startTime: start, endTime: end, capacity },
  });
  return {
    id: w.id,
    roomId: room.id,
    trainerId,
    typeId: type.id,
    serviceId: type.serviceId,
    startTime: start,
    endTime: end,
    capacity,
  };
}

export interface MembershipOpts {
  serviceIds?: number[];
  visitsTotal?: number | null;
  startOffsetDays?: number;
  endOffsetDays?: number;
  status?: 'ACTIVE' | 'FROZEN' | 'EXPIRED' | 'CANCELLED';
  visitsUsed?: number;
}

export async function makeMembership(
  clientId: number,
  serviceId: number,
  opts: MembershipOpts = {},
): Promise<number> {
  const today = new Date(Math.floor(Date.now() / DAY) * DAY);
  const plan = await prisma.membership.create({
    data: {
      name: `План ${uid()}`,
      price: 100,
      durationDays: 30,
      visitsTotal: opts.visitsTotal === undefined ? null : opts.visitsTotal,
      services: { create: (opts.serviceIds ?? [serviceId]).map((id) => ({ serviceId: id })) },
    },
  });
  const cm = await prisma.clientMembership.create({
    data: {
      clientId,
      membershipId: plan.id,
      startDate: new Date(today.getTime() + (opts.startOffsetDays ?? -1) * DAY),
      endDate: new Date(today.getTime() + (opts.endOffsetDays ?? 30) * DAY),
      status: opts.status ?? 'ACTIVE',
      visitsUsed: opts.visitsUsed ?? 0,
    },
  });
  return cm.id;
}

export async function freeSeats(workoutId: number): Promise<number> {
  const rows = await prisma.$queryRaw<
    Array<{ free: number }>
  >`SELECT free FROM v_workout_free_seats WHERE workout_id = ${workoutId}`;
  return rows[0].free;
}

export const hoursFromNow = (h: number): Date => new Date(Date.now() + h * HOUR);
export const dateOnly = (d: Date): string => d.toISOString().slice(0, 10);
