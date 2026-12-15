import type { Request, Response } from 'express';
import { z } from 'zod';
import { isCalendarDate } from '../utils/dates.js';
import { emailSchema } from '../utils/email.js';
import { env, ttlToSeconds } from '../config/env.js';
import { authService } from '../services/authService.js';
import { parse } from '../middleware/validate.js';
import { clientIp } from '../services/auditService.js';

const REFRESH_COOKIE = 'bf_refresh';

const password = z
  .string()
  .min(8, 'Пароль должен содержать не менее 8 символов')
  .max(100)
  .regex(/[A-Za-zА-Яа-я]/, 'Пароль должен содержать букву')
  .regex(/\d/, 'Пароль должен содержать цифру');
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ожидается дата YYYY-MM-DD')
  .refine(isCalendarDate, 'Некорректная дата');
const phone = z.string().trim().max(30);

const registerSchema = z.object({
  email: emailSchema,
  password,
  fullName: z.string().trim().min(2).max(150),
  phone: phone.optional(),
  birthDate: dateOnly.optional(),
  locale: z.enum(['ru', 'en']).optional(),
});
const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
  portal: z.enum(['client', 'staff']).optional(),
});
const forgotSchema = z.object({ email: emailSchema });
const resetSchema = z.object({ token: z.string().min(20).max(200), newPassword: password });
const refreshSchema = z.object({ refreshToken: z.string().optional() }).optional();
const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  phone: phone.nullable().optional(),
  birthDate: dateOnly.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  specialization: z.string().trim().min(2).max(150).optional(),
  bio: z.string().max(4000).nullable().optional(),
  locale: z.enum(['ru', 'en']).optional(),
});
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: password,
});

function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: '/api/auth',
    maxAge: ttlToSeconds(env.JWT_REFRESH_TTL) * 1000,
  });
}

function refreshTokenFrom(req: Request): string | undefined {
  const body = parse(refreshSchema, req.body);
  return (
    body?.refreshToken ?? (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE]
  );
}

export const authController = {
  async register(req: Request, res: Response) {
    const result = await authService.register(parse(registerSchema, req.body), clientIp(req));
    setRefreshCookie(res, result.refreshToken);
    res.status(201).json(result);
  },
  async login(req: Request, res: Response) {
    const body = parse(loginSchema, req.body);
    const result = await authService.login(body.email, body.password, body.portal, clientIp(req));
    setRefreshCookie(res, result.refreshToken);
    res.json(result);
  },
  async refresh(req: Request, res: Response) {
    const tokens = await authService.refresh(refreshTokenFrom(req));
    setRefreshCookie(res, tokens.refreshToken);
    res.json(tokens);
  },
  async logout(req: Request, res: Response) {
    await authService.logout(refreshTokenFrom(req));
    res.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
    res.status(204).end();
  },
  async me(req: Request, res: Response) {
    res.json(await authService.me(req.user!.id));
  },
  async updateMe(req: Request, res: Response) {
    res.json(await authService.updateProfile(req.user!.id, parse(profileSchema, req.body)));
  },
  async changePassword(req: Request, res: Response) {
    const body = parse(changePasswordSchema, req.body);
    await authService.changePassword(
      req.user!.id,
      body.currentPassword,
      body.newPassword,
      clientIp(req),
    );
    res.status(204).end();
  },
  async forgotPassword(req: Request, res: Response) {
    await authService.forgotPassword(parse(forgotSchema, req.body).email, clientIp(req));
    res.status(204).end();
  },
  async resetPassword(req: Request, res: Response) {
    const body = parse(resetSchema, req.body);
    await authService.resetPassword(body.token, body.newPassword, clientIp(req));
    res.status(204).end();
  },
};
