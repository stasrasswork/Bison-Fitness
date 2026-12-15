import type { Request, Response } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { auditService, AUDIT_ACTIONS } from '../services/auditService.js';
import {
  mailConfigured,
  recordMailFailure,
  sendMail,
  verifyMailTransport,
} from '../services/mail/mailService.js';
import { mailTemplates } from '../services/mail/templates.js';
import { parse } from '../middleware/validate.js';
import { orderSchema, pageResult, paginationSchema } from '../utils/pagination.js';
import { normalizeLang } from '../i18n/server.js';
import { notFound } from '../errors.js';

const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
const auditQuery = paginationSchema.extend({
  action: z.enum(AUDIT_ACTIONS).optional(),
  userId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().max(100).optional(),
  from: instant.optional(),
  to: instant.optional(),
  order: orderSchema.default('desc'),
});
const emailQuery = paginationSchema.extend({
  status: z.enum(['SENT', 'FAILED', 'SKIPPED']).optional(),
  search: z.string().trim().max(100).optional(),
});

export const securityController = {
  async audit(req: Request, res: Response) {
    res.json(await auditService.list(parse(auditQuery, req.query)));
  },

  async emailLog(req: Request, res: Response) {
    const q = parse(emailQuery, req.query);
    const where: Prisma.EmailLogWhereInput = {
      status: q.status,
      ...(q.search
        ? {
            OR: [
              { toEmail: { contains: q.search, mode: 'insensitive' } },
              { subject: { contains: q.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.emailLog.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.emailLog.count({ where }),
    ]);
    res.json({ ...pageResult(rows, q.page, q.pageSize, total), smtpConfigured: mailConfigured() });
  },

  /** Sends a test letter to the administrator's own address. */
  async testEmail(req: Request, res: Response) {
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) throw notFound('Пользователь не найден');
    const mail = mailTemplates.test(normalizeLang(user.locale), user.fullName);
    const connectionError = await verifyMailTransport();
    if (connectionError) {
      await recordMailFailure(user.email, mail, connectionError);
      res.json({
        status: 'FAILED',
        to: user.email,
        smtpConfigured: true,
        error: connectionError,
      });
      return;
    }
    const status = await sendMail(user.email, mail);
    res.json({ status, to: user.email, smtpConfigured: mailConfigured() });
  },
};
