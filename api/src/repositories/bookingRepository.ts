import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import type { Db } from './db.js';

export const bookingInclude = {
  client: { include: { user: { select: { fullName: true } } } },
} satisfies Prisma.BookingInclude;

export const bookingRepository = {
  /** Cancels future active bookings matching the condition and returns the start times of the affected classes. */
  async cancelActive(db: Db, where: Prisma.BookingWhereInput): Promise<Date[]> {
    const affected = await db.booking.findMany({
      where: { AND: [where, { status: 'BOOKED', workout: { startTime: { gt: new Date() } } }] },
      select: { id: true, workout: { select: { startTime: true } } },
    });
    if (affected.length === 0) return [];
    await db.booking.updateMany({
      where: { id: { in: affected.map((b) => b.id) } },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
    return affected.map((b) => b.workout.startTime);
  },

  async list(
    where: Prisma.BookingWhereInput,
    orderBy: Prisma.BookingOrderByWithRelationInput,
    skip: number,
    take: number,
  ) {
    const [items, total] = await prisma.$transaction([
      prisma.booking.findMany({ where, orderBy, skip, take, include: bookingInclude }),
      prisma.booking.count({ where }),
    ]);
    return { items, total };
  },
};
