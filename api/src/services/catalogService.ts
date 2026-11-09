import { notFound } from '../errors.js';
import {
  catalogRepository as repo,
  type MembershipRow,
  type TrainerRow,
} from '../repositories/catalogRepository.js';
import { money } from '../utils/dates.js';
import { newUserCredentials } from './newUserCredentials.js';

const need = <T>(row: T | null, what: string): T => {
  if (!row) throw notFound(`${what} не найден(а)`);
  return row;
};

const toWorkoutTypeDto = (t: {
  id: number;
  serviceId: number;
  name: string;
  description: string | null;
  isPersonal: boolean;
  service: { name: string };
}) => ({
  id: t.id,
  serviceId: t.serviceId,
  serviceName: t.service.name,
  name: t.name,
  description: t.description,
  isPersonal: t.isPersonal,
});

const toTrainerDto = (t: TrainerRow, includePrivate: boolean) => ({
  id: t.id,
  userId: t.userId,
  fullName: t.user.fullName,
  ...(includePrivate ? { email: t.user.email, phone: t.user.phone } : {}),
  specialization: t.specialization,
  bio: t.bio,
  isActive: t.isActive,
});

const toMembershipDto = (m: MembershipRow) => ({
  id: m.id,
  name: m.name,
  description: m.description,
  price: money(m.price),
  durationDays: m.durationDays,
  visitsTotal: m.visitsTotal,
  isActive: m.isActive,
  services: m.services.map((s) => ({ id: s.service.id, name: s.service.name })),
});

export const catalogService = {
  rooms: {
    list: (all: boolean) => repo.rooms.list(all),
    get: async (id: number) => need(await repo.rooms.get(id), 'Зал'),
    create: (d: { name: string; capacity: number }) => repo.rooms.create(d),
    update: (id: number, d: { name?: string; capacity?: number; isActive?: boolean }) =>
      repo.rooms.update(id, d),
    remove: (id: number) => repo.rooms.remove(id),
  },
  services: {
    list: (all: boolean) => repo.services.list(all),
    get: async (id: number) => need(await repo.services.get(id), 'Услуга'),
    create: (d: { name: string; description?: string | null }) => repo.services.create(d),
    update: (id: number, d: { name?: string; description?: string | null; isActive?: boolean }) =>
      repo.services.update(id, d),
    remove: (id: number) => repo.services.remove(id),
  },
  workoutTypes: {
    list: async (all: boolean, serviceId?: number) =>
      (await repo.workoutTypes.list(all, serviceId)).map(toWorkoutTypeDto),
    get: async (id: number) =>
      toWorkoutTypeDto(need(await repo.workoutTypes.get(id), 'Тип тренировки')),
    create: async (d: {
      serviceId: number;
      name: string;
      description?: string | null;
      isPersonal?: boolean;
    }) => toWorkoutTypeDto(await repo.workoutTypes.create(d)),
    update: async (
      id: number,
      d: { serviceId?: number; name?: string; description?: string | null; isPersonal?: boolean },
    ) => toWorkoutTypeDto(await repo.workoutTypes.update(id, d)),
    remove: (id: number) => repo.workoutTypes.remove(id),
  },
  trainers: {
    list: async (all: boolean, isAdmin: boolean) =>
      (await repo.trainers.list(all)).map((t) => toTrainerDto(t, isAdmin)),
    get: async (id: number, isAdmin: boolean) =>
      toTrainerDto(need(await repo.trainers.get(id), 'Тренер'), isAdmin),
    create: async (d: {
      email: string;
      password: string;
      fullName: string;
      phone?: string | null;
      specialization: string;
      bio?: string | null;
    }) =>
      toTrainerDto(
        await repo.trainers.create({ ...d, ...(await newUserCredentials(d.email, d.password)) }),
        true,
      ),
    update: async (
      id: number,
      d: {
        fullName?: string;
        phone?: string | null;
        specialization?: string;
        bio?: string | null;
        isActive?: boolean;
      },
    ) => toTrainerDto(await repo.trainers.update(id, d), true),
    remove: (id: number) => repo.trainers.removeWithUser(id),
  },
  memberships: {
    list: async (all: boolean) => (await repo.memberships.list(all)).map(toMembershipDto),
    get: async (id: number) => toMembershipDto(need(await repo.memberships.get(id), 'Абонемент')),
    create: async (d: Parameters<typeof repo.memberships.create>[0]) =>
      toMembershipDto(await repo.memberships.create(d)),
    update: async (id: number, d: Parameters<typeof repo.memberships.update>[1]) =>
      toMembershipDto(await repo.memberships.update(id, d)),
    remove: (id: number) => repo.memberships.remove(id),
  },
};
