import type { Request, Response } from 'express';
import { prisma } from '../config/prisma.js';
import { redisStatus } from '../cache/redis.js';

export const healthController = {
  async health(_req: Request, res: Response) {
    let db: 'up' | 'down' = 'up';
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      db = 'down';
    }
    const redis = await redisStatus();
    res.status(db === 'up' ? 200 : 503).json({
      status: db === 'up' ? 'ok' : 'degraded',
      db,
      redis,
      uptime: Math.round(process.uptime()),
    });
  },
};
