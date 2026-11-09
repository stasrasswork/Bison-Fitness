import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { AppError } from '../errors.js';
import { authenticate, optionalAuth, requireRole } from '../middleware/auth.js';
import { routeTable } from './routeTable.js';
import { healthController } from '../controllers/healthController.js';

export function createApiRouter(): Router {
  const router = Router();

  const loginLimiter = rateLimit({
    windowMs: env.RATE_LIMIT_LOGIN_WINDOW_MIN * 60_000,
    limit: env.RATE_LIMIT_LOGIN_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Слишком много попыток входа. Повторите позже')),
  });

  router.get('/health', healthController.health);

  for (const route of routeTable) {
    const chain = [];
    if (route.rateLimit === 'login') chain.push(loginLimiter);
    if (route.access === 'PUBLIC') chain.push(optionalAuth);
    else if (route.access === 'AUTH') chain.push(authenticate);
    else chain.push(authenticate, requireRole(...route.access));
    router[route.method](route.path, ...chain, route.handler);
  }
  return router;
}
