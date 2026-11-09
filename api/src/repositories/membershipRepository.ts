import type { Prisma, MembershipStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import type { Db } from './db.js';

const clientMembershipInclude = {
  membership: {
    include: { services: { include: { service: { select: { id: true, name: true } } } } },
  },
  freezes: { where: { status: 'ACTIVE' as const }, take: 1 },
} satisfies Prisma.ClientMembershipInclude;

export type ClientMembershipRow = Prisma.ClientMembershipGetPayload<{
  include: typeof clientMembershipInclude;
}>;

export const membershipRepository = {
  async listForClient(
    clientId: number,
    status?: MembershipStatus,
    db: Db = prisma,
  ): Promise<ClientMembershipRow[]> {
    return db.clientMembership.findMany({
      where: { clientId, ...(status ? { status } : {}) },
      include: clientMembershipInclude,
      orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
    });
  },

  getById: (id: number, db: Db = prisma) =>
    db.clientMembership.findUnique({ where: { id }, include: clientMembershipInclude }),

  async activeBookingCounts(ids: number[], db: Db = prisma): Promise<Map<number, number>> {
    if (ids.length === 0) return new Map();
    const groups = await db.booking.groupBy({
      by: ['clientMembershipId'],
      where: {
        clientMembershipId: { in: ids },
        status: 'BOOKED',
        workout: { startTime: { gt: new Date() }, status: 'SCHEDULED' },
      },
      _count: { _all: true },
    });
    return new Map(groups.map((g) => [g.clientMembershipId, g._count._all]));
  },
};
