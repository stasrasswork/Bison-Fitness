import type { Request, Response } from 'express';
import { z } from 'zod';
import { emailSchema } from '../utils/email.js';
import { catalogService as svc } from '../services/catalogService.js';
import { parse } from '../middleware/validate.js';
import { boolParam } from '../utils/pagination.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({
  all: boolParam.optional(),
  serviceId: z.coerce.number().int().positive().optional(),
});
const name = z.string().trim().min(2).max(100);
const description = z.string().max(4000).nullable().optional();
const email = emailSchema;
const password = z
  .string()
  .min(8)
  .max(100)
  .regex(/[A-Za-zА-Яа-я]/, 'Пароль должен содержать букву')
  .regex(/\d/, 'Пароль должен содержать цифру');

const roomCreate = z.object({ name, capacity: z.number().int().positive().max(1000) });
const roomUpdate = roomCreate.partial().extend({ isActive: z.boolean().optional() });
const serviceCreate = z.object({ name, description });
const serviceUpdate = serviceCreate.partial().extend({ isActive: z.boolean().optional() });
const typeCreate = z.object({
  serviceId: z.number().int().positive(),
  name,
  description,
  isPersonal: z.boolean().optional(),
});
const typeUpdate = typeCreate.partial();
const trainerCreate = z.object({
  email,
  password,
  fullName: z.string().trim().min(2).max(150),
  phone: z.string().trim().max(30).nullable().optional(),
  specialization: z.string().trim().min(2).max(150),
  bio: z.string().max(4000).nullable().optional(),
});
const trainerUpdate = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  specialization: z.string().trim().min(2).max(150).optional(),
  bio: z.string().max(4000).nullable().optional(),
  isActive: z.boolean().optional(),
});
const membershipBase = z.object({
  name,
  description,
  price: z.number().min(0).max(1_000_000),
  durationDays: z.number().int().positive().max(3650),
  visitsTotal: z.number().int().positive().max(100_000).nullable().optional(),
  serviceIds: z.array(z.number().int().positive()).min(1),
});
const membershipUpdate = membershipBase.partial().extend({ isActive: z.boolean().optional() });

const wantsAll = (req: Request, all?: boolean) => !!all && req.user?.role === 'ADMIN';
const id = (req: Request) => parse(idParam, req.params).id;
const noContent = (res: Response) => res.status(204).end();

export const catalogController = {
  rooms: {
    list: async (req: Request, res: Response) =>
      res.json(await svc.rooms.list(wantsAll(req, parse(listQuery, req.query).all))),
    get: async (req: Request, res: Response) => res.json(await svc.rooms.get(id(req))),
    create: async (req: Request, res: Response) =>
      res.status(201).json(await svc.rooms.create(parse(roomCreate, req.body))),
    update: async (req: Request, res: Response) =>
      res.json(await svc.rooms.update(id(req), parse(roomUpdate, req.body))),
    remove: async (req: Request, res: Response) => {
      await svc.rooms.remove(id(req));
      noContent(res);
    },
  },
  services: {
    list: async (req: Request, res: Response) =>
      res.json(await svc.services.list(wantsAll(req, parse(listQuery, req.query).all))),
    get: async (req: Request, res: Response) => res.json(await svc.services.get(id(req))),
    create: async (req: Request, res: Response) =>
      res.status(201).json(await svc.services.create(parse(serviceCreate, req.body))),
    update: async (req: Request, res: Response) =>
      res.json(await svc.services.update(id(req), parse(serviceUpdate, req.body))),
    remove: async (req: Request, res: Response) => {
      await svc.services.remove(id(req));
      noContent(res);
    },
  },
  workoutTypes: {
    list: async (req: Request, res: Response) => {
      const q = parse(listQuery, req.query);
      res.json(await svc.workoutTypes.list(wantsAll(req, q.all), q.serviceId));
    },
    get: async (req: Request, res: Response) => res.json(await svc.workoutTypes.get(id(req))),
    create: async (req: Request, res: Response) =>
      res.status(201).json(await svc.workoutTypes.create(parse(typeCreate, req.body))),
    update: async (req: Request, res: Response) =>
      res.json(await svc.workoutTypes.update(id(req), parse(typeUpdate, req.body))),
    remove: async (req: Request, res: Response) => {
      await svc.workoutTypes.remove(id(req));
      noContent(res);
    },
  },
  trainers: {
    list: async (req: Request, res: Response) =>
      res.json(
        await svc.trainers.list(
          wantsAll(req, parse(listQuery, req.query).all),
          req.user?.role === 'ADMIN',
        ),
      ),
    get: async (req: Request, res: Response) =>
      res.json(await svc.trainers.get(id(req), req.user?.role === 'ADMIN')),
    create: async (req: Request, res: Response) =>
      res.status(201).json(await svc.trainers.create(parse(trainerCreate, req.body))),
    update: async (req: Request, res: Response) =>
      res.json(await svc.trainers.update(id(req), parse(trainerUpdate, req.body))),
    remove: async (req: Request, res: Response) => {
      await svc.trainers.remove(id(req));
      noContent(res);
    },
  },
  memberships: {
    list: async (req: Request, res: Response) =>
      res.json(await svc.memberships.list(wantsAll(req, parse(listQuery, req.query).all))),
    get: async (req: Request, res: Response) => res.json(await svc.memberships.get(id(req))),
    create: async (req: Request, res: Response) =>
      res.status(201).json(await svc.memberships.create(parse(membershipBase, req.body))),
    update: async (req: Request, res: Response) =>
      res.json(await svc.memberships.update(id(req), parse(membershipUpdate, req.body))),
    remove: async (req: Request, res: Response) => {
      await svc.memberships.remove(id(req));
      noContent(res);
    },
  },
};
