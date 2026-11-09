import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';

const trainerInclude = {
  user: { select: { fullName: true, email: true, phone: true } },
} satisfies Prisma.TrainerInclude;
const membershipInclude = {
  services: { include: { service: { select: { id: true, name: true } } } },
} satisfies Prisma.MembershipInclude;
const workoutTypeInclude = {
  service: { select: { name: true } },
} satisfies Prisma.WorkoutTypeInclude;

export type TrainerRow = Prisma.TrainerGetPayload<{ include: typeof trainerInclude }>;
export type MembershipRow = Prisma.MembershipGetPayload<{ include: typeof membershipInclude }>;

const activeOnly = (all: boolean) => (all ? {} : { isActive: true });

export const catalogRepository = {
  rooms: {
    list: (all: boolean) =>
      prisma.room.findMany({ where: activeOnly(all), orderBy: { name: 'asc' } }),
    get: (id: number) => prisma.room.findUnique({ where: { id } }),
    create: (data: Prisma.RoomCreateInput) => prisma.room.create({ data }),
    update: (id: number, data: Prisma.RoomUpdateInput) =>
      prisma.room.update({ where: { id }, data }),
    remove: (id: number) => prisma.room.delete({ where: { id } }),
  },
  services: {
    list: (all: boolean) =>
      prisma.service.findMany({ where: activeOnly(all), orderBy: { name: 'asc' } }),
    get: (id: number) => prisma.service.findUnique({ where: { id } }),
    create: (data: Prisma.ServiceCreateInput) => prisma.service.create({ data }),
    update: (id: number, data: Prisma.ServiceUpdateInput) =>
      prisma.service.update({ where: { id }, data }),
    remove: (id: number) => prisma.service.delete({ where: { id } }),
  },
  workoutTypes: {
    list: (all: boolean, serviceId?: number) =>
      prisma.workoutType.findMany({
        where: {
          ...(serviceId ? { serviceId } : {}),
          ...(all ? {} : { service: { isActive: true } }),
        },
        include: workoutTypeInclude,
        orderBy: { name: 'asc' },
      }),
    get: (id: number) =>
      prisma.workoutType.findUnique({ where: { id }, include: workoutTypeInclude }),
    create: (data: Prisma.WorkoutTypeUncheckedCreateInput) =>
      prisma.workoutType.create({ data, include: workoutTypeInclude }),
    update: (id: number, data: Prisma.WorkoutTypeUncheckedUpdateInput) =>
      prisma.workoutType.update({ where: { id }, data, include: workoutTypeInclude }),
    remove: (id: number) => prisma.workoutType.delete({ where: { id } }),
  },
  trainers: {
    list: (all: boolean) =>
      prisma.trainer.findMany({
        where: activeOnly(all),
        include: trainerInclude,
        orderBy: { user: { fullName: 'asc' } },
      }),
    get: (id: number) => prisma.trainer.findUnique({ where: { id }, include: trainerInclude }),
    create: (data: {
      email: string;
      passwordHash: string;
      fullName: string;
      phone?: string | null;
      specialization: string;
      bio?: string | null;
    }) =>
      prisma.trainer.create({
        data: {
          specialization: data.specialization,
          bio: data.bio ?? null,
          user: {
            create: {
              email: data.email,
              passwordHash: data.passwordHash,
              fullName: data.fullName,
              phone: data.phone ?? null,
              role: 'TRAINER',
            },
          },
        },
        include: trainerInclude,
      }),
    update: (
      id: number,
      data: {
        fullName?: string;
        phone?: string | null;
        specialization?: string;
        bio?: string | null;
        isActive?: boolean;
      },
    ) =>
      prisma.trainer.update({
        where: { id },
        data: {
          specialization: data.specialization,
          bio: data.bio,
          isActive: data.isActive,
          ...(data.fullName !== undefined || data.phone !== undefined
            ? { user: { update: { fullName: data.fullName, phone: data.phone } } }
            : {}),
        },
        include: trainerInclude,
      }),
    removeWithUser: async (id: number) => {
      const trainer = await prisma.trainer.findUniqueOrThrow({
        where: { id },
        select: { userId: true },
      });
      await prisma.user.delete({ where: { id: trainer.userId } });
    },
  },
  memberships: {
    list: (all: boolean) =>
      prisma.membership.findMany({
        where: activeOnly(all),
        include: membershipInclude,
        orderBy: [{ price: 'asc' }, { id: 'asc' }],
      }),
    get: (id: number) =>
      prisma.membership.findUnique({ where: { id }, include: membershipInclude }),
    create: (data: {
      name: string;
      description?: string | null;
      price: number;
      durationDays: number;
      visitsTotal?: number | null;
      serviceIds: number[];
    }) =>
      prisma.membership.create({
        data: {
          name: data.name,
          description: data.description ?? null,
          price: data.price,
          durationDays: data.durationDays,
          visitsTotal: data.visitsTotal ?? null,
          services: { create: data.serviceIds.map((serviceId) => ({ serviceId })) },
        },
        include: membershipInclude,
      }),
    update: (
      id: number,
      data: {
        name?: string;
        description?: string | null;
        price?: number;
        durationDays?: number;
        visitsTotal?: number | null;
        isActive?: boolean;
        serviceIds?: number[];
      },
    ) =>
      prisma.membership.update({
        where: { id },
        data: {
          name: data.name,
          description: data.description,
          price: data.price,
          durationDays: data.durationDays,
          visitsTotal: data.visitsTotal,
          isActive: data.isActive,
          ...(data.serviceIds
            ? {
                services: {
                  deleteMany: {},
                  create: data.serviceIds.map((serviceId) => ({ serviceId })),
                },
              }
            : {}),
        },
        include: membershipInclude,
      }),
    remove: (id: number) => prisma.membership.delete({ where: { id } }),
  },
};
