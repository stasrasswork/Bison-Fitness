import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  analyticsService,
  csvBuilders,
  type Analysed,
  type RangeParams,
} from '../services/analyticsService.js';
import { prisma } from '../config/prisma.js';
import { parse } from '../middleware/validate.js';
import {
  addDays,
  isCalendarDate,
  minskDateOf,
  parseDateOnly,
  toDateOnly,
} from '../utils/dates.js';
import { unprocessable } from '../errors.js';
import { orderSchema } from '../utils/pagination.js';
import { GROUP_UNITS } from '../repositories/analyticsRepository.js';
import {
  REPORT_SECTIONS,
  renderAnalyticsReportPdf,
  type ReportData,
} from '../pdf/analyticsReportPdf.js';
import { auditService, clientIp } from '../services/auditService.js';
import { normalizeLang } from '../i18n/server.js';

const reportSchema = z.object({
  lang: z.enum(['ru', 'en']).optional(),
  sections: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').map((x) => x.trim()) : [...REPORT_SECTIONS]))
    .pipe(z.array(z.enum(REPORT_SECTIONS)).min(1)),
});

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ожидается дата YYYY-MM-DD')
  .refine(isCalendarDate, 'Некорректная дата');

const rangeSchema = z.object({ from: dateOnly.optional(), to: dateOnly.optional() });
const unitSchema = z.object({ groupBy: z.enum(GROUP_UNITS).default('day') });
const trainerSchema = z.object({
  sort: z
    .enum(['workoutsCount', 'hours', 'avgFillPct', 'uniqueClients', 'fullName'])
    .default('workoutsCount'),
  order: orderSchema.default('desc'),
});
const churnSchema = z.object({
  asOf: dateOnly.optional(),
  months: z.coerce.number().int().min(1).max(24).default(6),
  sort: z
    .enum(['daysSinceVisit', 'fullName', 'lastMembershipEnd', 'totalPaid'])
    .default('daysSinceVisit'),
  order: orderSchema.default('desc'),
});
const hallSchema = z.object({ roomId: z.coerce.number().int().positive().optional() });

const MAX_RANGE_DAYS = 366;

function range(query: unknown): RangeParams {
  const q = parse(rangeSchema, query);
  const to = q.to ?? toDateOnly(minskDateOf(new Date()));
  const from = q.from ?? toDateOnly(addDays(parseDateOnly(to), -29));
  const span = (parseDateOnly(to).getTime() - parseDateOnly(from).getTime()) / 86_400_000;
  if (span < 0) throw unprocessable('VALIDATION_ERROR', 'Дата начала периода позже даты окончания');
  if (span > MAX_RANGE_DAYS)
    throw unprocessable('VALIDATION_ERROR', `Период не может превышать ${MAX_RANGE_DAYS} дней`);
  return { from, to };
}

function sendJson<T>(res: Response, result: Analysed<T>): void {
  res.set('X-Cache', result.cache);
  res.json(result.data);
}

function sendCsv(res: Response, name: string, csv: string, cache: string): void {
  res.set('X-Cache', cache);
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${name}.csv"`);
  res.send(csv);
}

const today = () => toDateOnly(minskDateOf(new Date()));

export const analyticsController = {
  async orders(req: Request, res: Response) {
    sendJson(
      res,
      await analyticsService.orders(range(req.query), parse(unitSchema, req.query).groupBy),
    );
  },
  async ordersCsv(req: Request, res: Response) {
    const r = range(req.query);
    const result = await analyticsService.orders(r, parse(unitSchema, req.query).groupBy);
    sendCsv(res, `orders_${r.from}_${r.to}`, csvBuilders.orders(result.data), result.cache);
  },

  /** Management report in PDF: KPI tiles, charts, tables and conclusions. */
  async reportPdf(req: Request, res: Response) {
    const r = range(req.query);
    const groupBy = parse(unitSchema, req.query).groupBy;
    const q = parse(reportSchema, req.query);
    const lang = q.lang ?? normalizeLang(req.headers['accept-language']);
    const sections = q.sections;
    const asOf = r.to < today() ? r.to : today();
    const want = (s: (typeof REPORT_SECTIONS)[number]) => sections.includes(s);
    const author = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { fullName: true },
    });
    const [summary, sales, orders, attendance, hallLoad, trainerLoad, churn] = await Promise.all([
      want('summary') ? analyticsService.summary(r, asOf) : null,
      want('sales') ? analyticsService.sales(r, groupBy) : null,
      want('orders') || want('summary') ? analyticsService.orders(r, groupBy) : null,
      want('attendance') ? analyticsService.attendance(r, groupBy) : null,
      want('hall-load') ? analyticsService.hallLoad(r) : null,
      want('trainer-load') ? analyticsService.trainerLoad(r, 'workoutsCount', 'desc') : null,
      want('churn') ? analyticsService.churn(asOf, 6, 'daysSinceVisit', 'desc') : null,
    ]);
    const data: ReportData = {
      from: r.from,
      to: r.to,
      groupBy,
      author: author?.fullName ?? '',
      sections,
      summary: summary?.data,
      sales: sales?.data,
      orders: orders?.data,
      attendance: attendance?.data,
      hallLoad: hallLoad?.data,
      trainerLoad: trainerLoad?.data,
      churn: churn?.data,
    };
    const pdf = await renderAnalyticsReportPdf(data, lang);
    await auditService.log({
      userId: req.user!.id,
      action: 'REPORT_EXPORTED',
      entity: 'report',
      ip: clientIp(req),
      details: { format: 'pdf', from: r.from, to: r.to, sections },
    });
    res.set('Content-Type', 'application/pdf');
    res.set(
      'Content-Disposition',
      `attachment; filename="bison-report_${sections.length === 1 ? sections[0] + '_' : ''}${r.from}_${r.to}.pdf"`,
    );
    res.set('Cache-Control', 'no-store');
    res.send(pdf);
  },

  async summary(req: Request, res: Response) {
    const r = range(req.query);
    sendJson(res, await analyticsService.summary(r, r.to < today() ? r.to : today()));
  },

  async hallLoad(req: Request, res: Response) {
    sendJson(
      res,
      await analyticsService.hallLoad(range(req.query), parse(hallSchema, req.query).roomId),
    );
  },
  async hallLoadCsv(req: Request, res: Response) {
    const r = range(req.query);
    const result = await analyticsService.hallLoad(r, parse(hallSchema, req.query).roomId);
    const rooms = await prisma.room.findMany({ select: { id: true, name: true } });
    sendCsv(
      res,
      `hall-load_${r.from}_${r.to}`,
      csvBuilders.hallLoad(result.data, new Map(rooms.map((x) => [x.id, x.name]))),
      result.cache,
    );
  },

  async trainerLoad(req: Request, res: Response) {
    const q = parse(trainerSchema, req.query);
    sendJson(res, await analyticsService.trainerLoad(range(req.query), q.sort, q.order));
  },
  async trainerLoadCsv(req: Request, res: Response) {
    const q = parse(trainerSchema, req.query);
    const r = range(req.query);
    const result = await analyticsService.trainerLoad(r, q.sort, q.order);
    sendCsv(
      res,
      `trainer-load_${r.from}_${r.to}`,
      csvBuilders.trainerLoad(result.data),
      result.cache,
    );
  },

  async churn(req: Request, res: Response) {
    const q = parse(churnSchema, req.query);
    sendJson(res, await analyticsService.churn(q.asOf ?? today(), q.months, q.sort, q.order));
  },
  async churnCsv(req: Request, res: Response) {
    const q = parse(churnSchema, req.query);
    const asOf = q.asOf ?? today();
    const result = await analyticsService.churn(asOf, q.months, q.sort, q.order);
    sendCsv(res, `churn_${asOf}`, csvBuilders.churn(result.data), result.cache);
  },

  async sales(req: Request, res: Response) {
    sendJson(
      res,
      await analyticsService.sales(range(req.query), parse(unitSchema, req.query).groupBy),
    );
  },
  async salesCsv(req: Request, res: Response) {
    const r = range(req.query);
    const result = await analyticsService.sales(r, parse(unitSchema, req.query).groupBy);
    sendCsv(res, `sales_${r.from}_${r.to}`, csvBuilders.sales(result.data), result.cache);
  },

  async attendance(req: Request, res: Response) {
    sendJson(
      res,
      await analyticsService.attendance(range(req.query), parse(unitSchema, req.query).groupBy),
    );
  },
  async attendanceCsv(req: Request, res: Response) {
    const r = range(req.query);
    const result = await analyticsService.attendance(r, parse(unitSchema, req.query).groupBy);
    sendCsv(res, `attendance_${r.from}_${r.to}`, csvBuilders.attendance(result.data), result.cache);
  },
};
