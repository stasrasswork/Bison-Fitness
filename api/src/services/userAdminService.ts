import bcrypt from 'bcryptjs';
import { Prisma, type Role } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { notFound, unprocessable } from '../errors.js';
import { userRepository } from '../repositories/userRepository.js';
import { membershipRepository } from '../repositories/membershipRepository.js';
import { toUserDto } from './mappers.js';
import { newUserCredentials } from './newUserCredentials.js';
import { toClientMembershipDtos } from './membershipDto.js';
import { parseDateOnly, parseOptionalDateOnly, toDateOnly, todayUtc } from '../utils/dates.js';
import { pageResult } from '../utils/pagination.js';
import { auditService } from './auditService.js';
import { sendMailInBackground } from './mail/mailService.js';
import { mailTemplates } from './mail/templates.js';
import { normalizeLang } from '../i18n/server.js';

const USER_SORT = {
  id: 'id',
  email: 'email',
  fullName: 'fullName',
  createdAt: 'createdAt',
} as const;
const CLIENT_SORT = { id: 'id', fullName: 'fullName', registeredAt: 'registeredAt' } as const;

function userSearch(search?: string): Prisma.UserWhereInput {
  if (!search) return {};
  return {
    OR: [
      { email: { contains: search, mode: 'insensitive' } },
      { fullName: { contains: search, mode: 'insensitive' } },
    ],
  };
}

export type UserSort = keyof typeof USER_SORT;
export type ClientSort = keyof typeof CLIENT_SORT;

const clientInclude = { user: true } satisfies Prisma.ClientInclude;
type ClientRow = Prisma.ClientGetPayload<{ include: typeof clientInclude }>;

async function toClientDto(
  c: ClientRow,
  activeMembership: { id: number; name: string; endDate: string; status: string } | null,
) {
  return {
    id: c.id,
    userId: c.userId,
    fullName: c.user.fullName,
    email: c.user.email,
    phone: c.user.phone,
    birthDate: c.birthDate ? toDateOnly(c.birthDate) : null,
    registeredAt: c.registeredAt,
    notes: c.notes,
    isActive: c.user.isActive,
    activeMembership,
  };
}

async function activeMembershipMap(clientIds: number[]) {
  const rows = await prisma.clientMembership.findMany({
    where: {
      clientId: { in: clientIds },
      status: { in: ['ACTIVE', 'FROZEN'] },
      endDate: { gte: todayUtc() },
    },
    include: { membership: { select: { name: true } } },
    orderBy: { endDate: 'desc' },
  });
  const map = new Map<number, { id: number; name: string; endDate: string; status: string }>();
  for (const r of rows) {
    if (!map.has(r.clientId))
      map.set(r.clientId, {
        id: r.id,
        name: r.membership.name,
        endDate: toDateOnly(r.endDate),
        status: r.status,
      });
  }
  return map;
}

export const userAdminService = {
  async listUsers(q: {
    role?: Role;
    isActive?: boolean;
    search?: string;
    sort: UserSort;
    order: 'asc' | 'desc';
    page: number;
    pageSize: number;
  }) {
    const where: Prisma.UserWhereInput = {
      role: q.role,
      isActive: q.isActive,
      ...userSearch(q.search),
    };
    const { items, total } = await userRepository.list(
      where,
      { [USER_SORT[q.sort]]: q.order },
      (q.page - 1) * q.pageSize,
      q.pageSize,
    );
    return pageResult(items.map(toUserDto), q.page, q.pageSize, total);
  },

  async createUser(input: {
    email: string;
    password: string;
    fullName: string;
    phone?: string | null;
    role: 'CLIENT' | 'ADMIN' | 'MANAGER';
  }) {
    const credentials = await newUserCredentials(input.email, input.password);
    return toUserDto(
      await userRepository.createClientUser({
        ...credentials,
        fullName: input.fullName,
        phone: input.phone,
        role: input.role,
      }),
    );
  },

  async updateUser(
    actorId: number,
    id: number,
    input: {
      fullName?: string;
      phone?: string | null;
      role?: 'CLIENT' | 'ADMIN' | 'MANAGER';
      isActive?: boolean;
      password?: string;
    },
  ) {
    const user = await userRepository.findById(id);
    if (!user) throw notFound('Пользователь не найден');
    if (input.isActive === false && id === actorId)
      throw unprocessable('VALIDATION_ERROR', 'Нельзя деактивировать собственную учётную запись');
    if (input.role !== undefined && input.role !== user.role) {
      if (user.role === 'TRAINER')
        throw unprocessable('VALIDATION_ERROR', 'Роль тренера изменить нельзя');
      if (id === actorId)
        throw unprocessable('VALIDATION_ERROR', 'Нельзя изменить собственную роль');
    }
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          fullName: input.fullName,
          phone: input.phone,
          role: input.role,
          isActive: input.isActive,
          ...(input.password
            ? {
                passwordHash: await bcrypt.hash(input.password, env.BCRYPT_ROUNDS),
                passwordChangedAt: new Date(),
                failedLoginCount: 0,
                lockedUntil: null,
              }
            : {}),
        },
      });
      if (input.role === 'CLIENT' && !user.client) await tx.client.create({ data: { userId: id } });
    });
    const changed = Object.entries(input)
      .filter(([, v]) => v !== undefined)
      .map(([k]) => k);
    await auditService.log({
      userId: actorId,
      action: 'USER_UPDATED',
      entity: 'user',
      entityId: id,
      details: { fields: changed },
    });
    if (input.password) {
      sendMailInBackground(
        user.email,
        mailTemplates.passwordChanged(normalizeLang(user.locale), user.fullName, true),
      );
    }
    return toUserDto((await userRepository.findById(id))!);
  },

  async listClients(q: {
    search?: string;
    isActive?: boolean;
    churned?: boolean;
    sort: ClientSort;
    order: 'asc' | 'desc';
    page: number;
    pageSize: number;
  }) {
    const where: Prisma.ClientWhereInput = {
      user: {
        isActive: q.isActive,
        ...userSearch(q.search),
      },
    };
    if (q.churned !== undefined) {
      const rows = await prisma.$queryRaw<Array<{ client_id: number }>>(
        Prisma.sql`SELECT client_id FROM churn_clients(current_date)`,
      );
      const ids = rows.map((r) => r.client_id);
      where.id = q.churned ? { in: ids } : { notIn: ids };
    }
    const orderBy: Prisma.ClientOrderByWithRelationInput =
      q.sort === 'fullName' ? { user: { fullName: q.order } } : { [CLIENT_SORT[q.sort]]: q.order };
    const [rows, total] = await prisma.$transaction([
      prisma.client.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: clientInclude,
      }),
      prisma.client.count({ where }),
    ]);
    const memberships = await activeMembershipMap(rows.map((r) => r.id));
    return pageResult(
      await Promise.all(rows.map((r) => toClientDto(r, memberships.get(r.id) ?? null))),
      q.page,
      q.pageSize,
      total,
    );
  },

  async getClient(id: number) {
    const row = await prisma.client.findUnique({ where: { id }, include: clientInclude });
    if (!row) throw notFound('Клиент не найден');
    const memberships = await toClientMembershipDtos(await membershipRepository.listForClient(id));
    const active = (await activeMembershipMap([id])).get(id) ?? null;
    return { ...(await toClientDto(row, active)), memberships };
  },

  async createClient(input: {
    email: string;
    password: string;
    fullName: string;
    phone?: string | null;
    birthDate?: string | null;
    notes?: string | null;
  }) {
    const user = await userRepository.createClientUser({
      ...(await newUserCredentials(input.email, input.password)),
      fullName: input.fullName,
      phone: input.phone,
      birthDate: input.birthDate ? parseDateOnly(input.birthDate) : null,
      notes: input.notes,
    });
    return this.getClient(user.client!.id);
  },

  async updateClient(
    id: number,
    input: {
      fullName?: string;
      phone?: string | null;
      birthDate?: string | null;
      notes?: string | null;
      isActive?: boolean;
    },
  ) {
    const client = await prisma.client.findUnique({ where: { id } });
    if (!client) throw notFound('Клиент не найден');
    await prisma.client.update({
      where: { id },
      data: {
        birthDate: parseOptionalDateOnly(input.birthDate),
        notes: input.notes,
        user: {
          update: { fullName: input.fullName, phone: input.phone, isActive: input.isActive },
        },
      },
    });
    return this.getClient(id);
  },
};
