import type { Request, Response } from 'express';
import { z } from 'zod';
import { isCalendarDate } from '../utils/dates.js';
import { emailSchema } from '../utils/email.js';
import { userAdminService } from '../services/userAdminService.js';
import { settingsService } from '../services/settingsService.js';
import { parse } from '../middleware/validate.js';
import { boolParam, orderSchema, paginationSchema } from '../utils/pagination.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const keyParam = z.object({ key: z.string().min(1).max(64) });
const email = emailSchema;
const password = z
  .string()
  .min(8)
  .max(100)
  .regex(/[A-Za-zА-Яа-я]/, 'Пароль должен содержать букву')
  .regex(/\d/, 'Пароль должен содержать цифру');
const fullName = z.string().trim().min(2).max(150);
const phone = z.string().trim().max(30).nullable().optional();
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ожидается дата YYYY-MM-DD')
  .refine(isCalendarDate, 'Некорректная дата');

const userList = paginationSchema.extend({
  role: z.enum(['CLIENT', 'TRAINER', 'ADMIN', 'MANAGER']).optional(),
  isActive: boolParam.optional(),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['id', 'email', 'fullName', 'createdAt']).default('id'),
  order: orderSchema,
});
const userCreate = z.object({
  email,
  password,
  fullName,
  phone,
  role: z.enum(['CLIENT', 'ADMIN', 'MANAGER']),
});
const userUpdate = z.object({
  fullName: fullName.optional(),
  phone,
  role: z.enum(['CLIENT', 'ADMIN', 'MANAGER']).optional(),
  isActive: z.boolean().optional(),
  password: password.optional(),
});
const clientList = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  isActive: boolParam.optional(),
  churned: boolParam.optional(),
  sort: z.enum(['id', 'fullName', 'registeredAt']).default('id'),
  order: orderSchema,
});
const clientCreate = z.object({
  email,
  password,
  fullName,
  phone,
  birthDate: dateOnly.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});
const clientUpdate = z.object({
  fullName: fullName.optional(),
  phone,
  birthDate: dateOnly.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const adminController = {
  async listUsers(req: Request, res: Response) {
    res.json(await userAdminService.listUsers(parse(userList, req.query)));
  },
  async createUser(req: Request, res: Response) {
    res.status(201).json(await userAdminService.createUser(parse(userCreate, req.body)));
  },
  async updateUser(req: Request, res: Response) {
    res.json(
      await userAdminService.updateUser(
        req.user!.id,
        parse(idParam, req.params).id,
        parse(userUpdate, req.body),
      ),
    );
  },
  async listClients(req: Request, res: Response) {
    res.json(await userAdminService.listClients(parse(clientList, req.query)));
  },
  async getClient(req: Request, res: Response) {
    res.json(await userAdminService.getClient(parse(idParam, req.params).id));
  },
  async createClient(req: Request, res: Response) {
    res.status(201).json(await userAdminService.createClient(parse(clientCreate, req.body)));
  },
  async updateClient(req: Request, res: Response) {
    res.json(
      await userAdminService.updateClient(
        parse(idParam, req.params).id,
        parse(clientUpdate, req.body),
      ),
    );
  },
  async listSettings(_req: Request, res: Response) {
    res.json(await settingsService.list());
  },
  async updateSetting(req: Request, res: Response) {
    const { key } = parse(keyParam, req.params);
    const body = parse(
      z.object({ value: z.union([z.string(), z.number()]).transform(String) }),
      req.body,
    );
    res.json(await settingsService.update(key, body.value));
  },
};
