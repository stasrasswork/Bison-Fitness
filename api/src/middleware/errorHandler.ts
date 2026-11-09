import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { AppError, mapDbError, notFound } from '../errors.js';
import { logger } from '../config/logger.js';

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(notFound('Маршрут не найден'));
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  let appError: AppError | null = null;

  if (err instanceof AppError) {
    appError = err;
  } else if (isBodyParserError(err)) {
    appError = new AppError(400, 'BAD_REQUEST', 'Некорректный JSON в теле запроса');
  } else if (err instanceof Prisma.PrismaClientInitializationError || isConnectionError(err)) {
    appError = new AppError(503, 'SERVICE_UNAVAILABLE', 'База данных временно недоступна');
  } else {
    appError = mapDbError(err);
  }

  if (!appError) {
    logger.error({ err, path: req.path, method: req.method }, 'Unhandled error');
    appError = new AppError(500, 'INTERNAL_ERROR', 'Внутренняя ошибка сервера');
  } else if (appError.status >= 500) {
    logger.error({ err, path: req.path }, appError.message);
  } else {
    logger.debug({ code: appError.code, path: req.path }, 'Request rejected');
  }

  const body: { error: { code: string; message: string; details?: unknown } } = {
    error: { code: appError.code, message: appError.message },
  };
  if (appError.details !== undefined) body.error.details = appError.details;
  res.status(appError.status).json(body);
}

function isBodyParserError(err: unknown): boolean {
  const e = err as { type?: string; status?: number } | null;
  return (
    !!e &&
    (e.type === 'entity.parse.failed' || e.type === 'entity.too.large') &&
    typeof e.status === 'number'
  );
}

function isConnectionError(err: unknown): boolean {
  const e = err as { code?: string } | null;
  return e?.code === 'P1001' || e?.code === 'P1002' || e?.code === 'P1017';
}
