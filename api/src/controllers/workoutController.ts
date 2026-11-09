import type { Request, Response } from 'express';
import { z } from 'zod';
import { workoutService } from '../services/workoutService.js';
import { parse } from '../middleware/validate.js';
import { boolParam, paginationSchema } from '../utils/pagination.js';
import { addDays, todayUtc, minskDayStart } from '../utils/dates.js';
import { unprocessable } from '../errors.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ожидается дата YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Некорректная дата');
const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
const posInt = z.coerce.number().int().positive();

const listQuery = z.object({
  week: dateOnly.optional(),
  date: dateOnly.optional(),
  from: instant.optional(),
  to: instant.optional(),
  typeId: posInt.optional(),
  trainerId: posInt.optional(),
  roomId: posInt.optional(),
  onlyFree: boolParam.optional(),
  status: z.enum(['SCHEDULED', 'CANCELLED', 'COMPLETED']).optional(),
});

const workoutBase = z.object({
  typeId: z.number().int().positive(),
  roomId: z.number().int().positive(),
  trainerId: z.number().int().positive(),
  startTime: instant,
  endTime: instant,
  capacity: z.number().int().positive().max(1000).optional(),
});
const workoutUpdate = workoutBase.partial();

const trainerQuery = paginationSchema.extend({ from: instant.optional(), to: instant.optional() });

export const workoutController = {
  async list(req: Request, res: Response) {
    const q = parse(listQuery, req.query);
    if ((q.from && !q.to) || (!q.from && q.to))
      throw unprocessable('VALIDATION_ERROR', 'Параметры from и to задаются вместе');
    const result = await workoutService.schedule(q);
    res.set('X-Cache', result.cache);
    res.json({ items: result.items, meta: result.meta });
  },
  async get(req: Request, res: Response) {
    res.json(await workoutService.get(parse(idParam, req.params).id));
  },
  async create(req: Request, res: Response) {
    const body = parse(workoutBase, req.body);
    if (body.endTime.getTime() <= body.startTime.getTime())
      throw unprocessable('VALIDATION_ERROR', 'Время окончания должно быть позже времени начала');
    res.status(201).json(await workoutService.create(body));
  },
  async update(req: Request, res: Response) {
    res.json(
      await workoutService.update(parse(idParam, req.params).id, parse(workoutUpdate, req.body)),
    );
  },
  async cancel(req: Request, res: Response) {
    res.json(await workoutService.cancel(parse(idParam, req.params).id));
  },
  async remove(req: Request, res: Response) {
    await workoutService.remove(parse(idParam, req.params).id);
    res.status(204).end();
  },
  async roster(req: Request, res: Response) {
    res.json(await workoutService.roster(req.user!, parse(idParam, req.params).id));
  },
  async trainerWorkouts(req: Request, res: Response) {
    const q = parse(trainerQuery, req.query);
    const from = q.from ?? minskDayStart(todayUtc());
    const to = q.to ?? addDays(from, 14);
    res.json(
      await workoutService.trainerSchedule(req.user!.trainerId!, from, to, q.page, q.pageSize),
    );
  },
};
