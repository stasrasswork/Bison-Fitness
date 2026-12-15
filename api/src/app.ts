import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { createApiRouter } from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { buildOpenApi } from './docs/openapi.js';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
      exposedHeaders: ['X-Cache'],
    }),
  );
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/health' } }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  // Personal data and tokens must not be stored by browsers or intermediate proxies.
  app.use('/api', (req, res, next) => {
    if (/^\/(auth|my|orders|security|payments|users|clients|bookings|visits)(\/|$)/.test(req.path))
      res.set('Cache-Control', 'no-store');
    next();
  });

  const spec = buildOpenApi();
  app.get('/api/openapi.json', (_req, res) => {
    res.json(spec);
  });
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(spec, { customSiteTitle: 'Bison Fitness API' }),
  );

  app.use('/api', createApiRouter());
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
