import type { Prisma, Role } from '@prisma/client';
import { prisma } from '../config/prisma.js';

const userInclude = {
  client: { select: { id: true } },
  trainer: { select: { id: true } },
} satisfies Prisma.UserInclude;
export type UserWithProfiles = Prisma.UserGetPayload<{ include: typeof userInclude }>;

export const userRepository = {
  findByEmail: (email: string) =>
    prisma.user.findUnique({ where: { email }, include: userInclude }),
  findById: (id: number) => prisma.user.findUnique({ where: { id }, include: userInclude }),

  createClientUser: (data: {
    email: string;
    passwordHash: string;
    fullName: string;
    phone?: string | null;
    role?: Role;
    birthDate?: Date | null;
    notes?: string | null;
  }) => {
    const role: Role = data.role ?? 'CLIENT';
    return prisma.user.create({
      data: {
        email: data.email,
        passwordHash: data.passwordHash,
        fullName: data.fullName,
        phone: data.phone ?? null,
        role,
        ...(role === 'CLIENT'
          ? { client: { create: { birthDate: data.birthDate ?? null, notes: data.notes ?? null } } }
          : {}),
      },
      include: userInclude,
    });
  },

  updatePassword: (id: number, passwordHash: string) =>
    prisma.user.update({
      where: { id },
      data: { passwordHash, passwordChangedAt: new Date(), failedLoginCount: 0, lockedUntil: null },
    }),

  list: async (
    where: Prisma.UserWhereInput,
    orderBy: Prisma.UserOrderByWithRelationInput,
    skip: number,
    take: number,
  ) => {
    const [items, total] = await prisma.$transaction([
      prisma.user.findMany({ where, orderBy, skip, take, include: userInclude }),
      prisma.user.count({ where }),
    ]);
    return { items, total };
  },
};
