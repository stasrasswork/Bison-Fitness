import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { env, ttlToSeconds } from '../config/env.js';
import { AppError, unauthorized } from '../errors.js';
import type { AuthUser } from '../types.js';
import { rawGet, rawSet } from '../cache/cache.js';

interface AccessPayload {
  sub: string;
  role: Role;
  cid: number | null;
  tid: number | null;
  typ: 'access';
}

interface RefreshPayload {
  sub: string;
  jti: string;
  typ: 'refresh';
  exp: number;
  iat: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export function signTokens(user: AuthUser): TokenPair {
  const access: AccessPayload = {
    sub: String(user.id),
    role: user.role,
    cid: user.clientId,
    tid: user.trainerId,
    typ: 'access',
  };
  const accessToken = jwt.sign(access, env.JWT_ACCESS_SECRET, {
    expiresIn: ttlToSeconds(env.JWT_ACCESS_TTL),
  });
  const refreshToken = jwt.sign({ sub: String(user.id), typ: 'refresh' }, env.JWT_REFRESH_SECRET, {
    expiresIn: ttlToSeconds(env.JWT_REFRESH_TTL),
    jwtid: randomUUID(),
  });
  return { accessToken, refreshToken };
}

export function verifyAccessToken(token: string): AuthUser {
  try {
    const p = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessPayload;
    if (p.typ !== 'access') throw unauthorized();
    return { id: Number(p.sub), role: p.role, clientId: p.cid, trainerId: p.tid };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof jwt.TokenExpiredError)
      throw new AppError(401, 'TOKEN_EXPIRED', 'Срок действия токена истёк');
    throw unauthorized('Недействительный токен');
  }
}

interface RefreshClaims {
  userId: number;
  jti: string;
  expiresAt: number;
  issuedAt: number;
}

export function verifyRefreshToken(token: string): RefreshClaims {
  try {
    const p = jwt.verify(token, env.JWT_REFRESH_SECRET) as RefreshPayload;
    if (p.typ !== 'refresh' || !p.jti) throw unauthorized('Недействительный токен');
    return { userId: Number(p.sub), jti: p.jti, expiresAt: p.exp, issuedAt: p.iat };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof jwt.TokenExpiredError)
      throw new AppError(401, 'TOKEN_EXPIRED', 'Срок действия токена истёк');
    throw unauthorized('Недействительный токен');
  }
}

const denyKey = (jti: string) => `auth:deny:${jti}`;

export async function revokeRefresh(claims: RefreshClaims): Promise<void> {
  const ttl = Math.max(claims.expiresAt - Math.floor(Date.now() / 1000), 1);
  await rawSet(denyKey(claims.jti), '1', ttl);
}

export async function isRefreshRevoked(jti: string): Promise<boolean> {
  return (await rawGet(denyKey(jti))) !== null;
}
