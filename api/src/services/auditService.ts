import type { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { prisma } from '../config/prisma.js';
import { logger } from '../config/logger.js';
import { pageResult } from '../utils/pagination.js';

export const AUDIT_ACTIONS = [
  'REGISTER',
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'LOGIN_LOCKED',
  'LOGIN_WRONG_PORTAL',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET_REQUESTED',
  'PASSWORD_RESET',
  'USER_UPDATED',
  'ORDER_PAID',
  'ORDER_FAILED',
  'ORDER_REFUNDED',
  'DISCOUNT_CREATED',
  'DISCOUNT_UPDATED',
  'DISCOUNT_DELETED',
  'CURRENCY_UPDATED',
  'REPORT_EXPORTED',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

interface AuditEntry {
  userId?: number | null;
  action: AuditAction;
  entity?: string;
  entityId?: number;
  ip?: string | null;
  details?: Prisma.InputJsonValue;
}

export function clientIp(req: Request): string | null {
  return (req.ip ?? req.socket.remoteAddress ?? null)?.slice(0, 64) ?? null;
}

export const auditService = {
  /** Writes an audit record. Never throws: a failed audit write must not break the request. */
  async log(entry: AuditEntry): Promise<void> {
    try {
      await prisma.auditLog.create({
        data: {
          userId: entry.userId ?? null,
          action: entry.action,
          entity: entry.entity ?? null,
          entityId: entry.entityId ?? null,
          ip: entry.ip ?? null,
          details: entry.details,
        },
      });
    } catch (err) {
      logger.error({ err, action: entry.action }, 'Не удалось записать событие аудита');
    }
  },

  async list(q: {
    action?: string;
    userId?: number;
    search?: string;
    from?: Date;
    to?: Date;
    order: 'asc' | 'desc';
    page: number;
    pageSize: number;
  }) {
    const where: Prisma.AuditLogWhereInput = {
      action: q.action,
      userId: q.userId,
      ...(q.from || q.to ? { createdAt: { gte: q.from, lte: q.to } } : {}),
      ...(q.search
        ? {
            OR: [
              { ip: { contains: q.search } },
              { user: { email: { contains: q.search, mode: 'insensitive' } } },
              { user: { fullName: { contains: q.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await prisma.$transaction([
      prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: q.order }, { id: q.order }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { user: { select: { email: true, fullName: true, role: true } } },
      }),
      prisma.auditLog.count({ where }),
    ]);
    return pageResult(
      rows.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        action: r.action,
        userId: r.userId,
        userEmail: r.user?.email ?? null,
        userName: r.user?.fullName ?? null,
        userRole: r.user?.role ?? null,
        entity: r.entity,
        entityId: r.entityId,
        ip: r.ip,
        details: r.details,
      })),
      q.page,
      q.pageSize,
      total,
    );
  },
};
