import {
  membershipRepository,
  type ClientMembershipRow,
} from '../repositories/membershipRepository.js';
import type { Db } from '../repositories/db.js';
import { prisma } from '../config/prisma.js';
import { money, toDateOnly } from '../utils/dates.js';

export const toFreezeDto = (f: {
  id: number;
  clientMembershipId: number;
  startDate: Date;
  endDate: Date;
  days: number;
  status: string;
  createdAt: Date;
}) => ({
  id: f.id,
  clientMembershipId: f.clientMembershipId,
  startDate: toDateOnly(f.startDate),
  endDate: toDateOnly(f.endDate),
  days: f.days,
  status: f.status,
  createdAt: f.createdAt,
});

function toClientMembershipDto(row: ClientMembershipRow, activeBookings: number) {
  const total = row.membership.visitsTotal;
  return {
    id: row.id,
    clientId: row.clientId,
    membershipId: row.membershipId,
    name: row.membership.name,
    price: money(row.membership.price),
    startDate: toDateOnly(row.startDate),
    endDate: toDateOnly(row.endDate),
    status: row.status,
    visitsUsed: row.visitsUsed,
    visitsTotal: total,
    visitsLeft: total === null ? null : Math.max(total - row.visitsUsed - activeBookings, 0),
    activeBookings,
    createdAt: row.createdAt,
    services: row.membership.services.map((s) => ({ id: s.service.id, name: s.service.name })),
    activeFreeze: row.freezes[0] ? toFreezeDto(row.freezes[0]) : null,
  };
}

export async function toClientMembershipDtos(rows: ClientMembershipRow[], db: Db = prisma) {
  const counts = await membershipRepository.activeBookingCounts(
    rows.map((r) => r.id),
    db,
  );
  return rows.map((r) => toClientMembershipDto(r, counts.get(r.id) ?? 0));
}
