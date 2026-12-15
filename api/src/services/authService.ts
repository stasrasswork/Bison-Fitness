import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Role } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError, unauthorized } from '../errors.js';
import { userRepository, type UserWithProfiles } from '../repositories/userRepository.js';
import {
  isRefreshRevoked,
  revokeRefresh,
  signTokens,
  verifyRefreshToken,
  type TokenPair,
} from './tokenService.js';
import { toUserDto } from './mappers.js';
import { newUserCredentials } from './newUserCredentials.js';
import { parseDateOnly, parseOptionalDateOnly } from '../utils/dates.js';
import { auditService } from './auditService.js';
import { settingsService } from './settingsService.js';
import { sendMailInBackground } from './mail/mailService.js';
import { mailTemplates } from './mail/templates.js';
import { normalizeLang, type Lang } from '../i18n/server.js';

export type Portal = 'client' | 'staff';
const PORTAL_ROLES: Record<Portal, Role[]> = {
  client: ['CLIENT', 'TRAINER'],
  staff: ['ADMIN', 'MANAGER'],
};

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 4);

function tokensFor(user: UserWithProfiles): TokenPair {
  return signTokens({
    id: user.id,
    role: user.role,
    clientId: user.client?.id ?? null,
    trainerId: user.trainer?.id ?? null,
  });
}

export const authService = {
  async register(
    input: {
      email: string;
      password: string;
      fullName: string;
      phone?: string;
      birthDate?: string;
      locale?: Lang;
    },
    ip: string | null = null,
  ) {
    const locale = input.locale ?? 'ru';
    const created = await userRepository.createClientUser({
      ...(await newUserCredentials(input.email, input.password)),
      fullName: input.fullName,
      phone: input.phone ?? null,
      birthDate: input.birthDate ? parseDateOnly(input.birthDate) : null,
    });
    const user =
      locale === 'ru'
        ? created
        : await prisma.user.update({
            where: { id: created.id },
            data: { locale },
            include: { client: { select: { id: true } }, trainer: { select: { id: true } } },
          });
    await auditService.log({
      userId: user.id,
      action: 'REGISTER',
      entity: 'user',
      entityId: user.id,
      ip,
    });
    sendMailInBackground(user.email, mailTemplates.welcome(locale, user.fullName, user.email));
    return { user: toUserDto(user), ...tokensFor(user) };
  },

  async login(email: string, password: string, portal?: Portal, ip: string | null = null) {
    const user = await userRepository.findByEmail(email.toLowerCase());
    const now = new Date();
    if (user?.lockedUntil && user.lockedUntil > now) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 60_000);
      throw new AppError(
        423,
        'ACCOUNT_LOCKED',
        'Слишком много неудачных попыток. Вход временно заблокирован, повторите позже или восстановите пароль',
        { retryAfterMinutes: minutes },
      );
    }
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      if (user) await registerFailedLogin(user.id, ip);
      else
        await auditService.log({
          action: 'LOGIN_FAILED',
          ip,
          details: { email: email.slice(0, 255) },
        });
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Неверный e-mail или пароль');
    }
    if (!user.isActive)
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Учётная запись деактивирована');
    if (portal && !PORTAL_ROLES[portal].includes(user.role)) {
      await auditService.log({
        userId: user.id,
        action: 'LOGIN_WRONG_PORTAL',
        ip,
        details: { portal },
      });
      throw portal === 'client'
        ? new AppError(
            403,
            'WRONG_PORTAL',
            'Для сотрудников клуба предусмотрен отдельный вход: /admin/login',
          )
        : new AppError(
            403,
            'WRONG_PORTAL',
            'Вход для персонала доступен только администраторам и руководителям',
          );
    }
    if (user.failedLoginCount > 0 || user.lockedUntil) {
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null },
      });
    }
    await auditService.log({
      userId: user.id,
      action: 'LOGIN_SUCCESS',
      ip,
      details: { portal: portal ?? 'api' },
    });
    return { user: toUserDto(user), ...tokensFor(user) };
  },

  async refresh(refreshToken: string | undefined) {
    if (!refreshToken) throw unauthorized('Refresh-токен не передан');
    const claims = verifyRefreshToken(refreshToken);
    if (await isRefreshRevoked(claims.jti))
      throw new AppError(401, 'TOKEN_REVOKED', 'Токен уже использован или отозван');
    const user = await userRepository.findById(claims.userId);
    if (!user) throw unauthorized('Пользователь не найден');
    if (
      user.passwordChangedAt &&
      claims.issuedAt < Math.floor(user.passwordChangedAt.getTime() / 1000)
    )
      throw new AppError(401, 'TOKEN_REVOKED', 'Пароль был изменён, войдите заново');
    if (!user.isActive)
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Учётная запись деактивирована');
    await revokeRefresh(claims);
    return tokensFor(user);
  },

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    try {
      await revokeRefresh(verifyRefreshToken(refreshToken));
    } catch {
      return;
    }
  },

  async me(userId: number) {
    const user = await userRepository.findById(userId);
    if (!user) throw unauthorized('Пользователь не найден');
    return toUserDto(user);
  },

  async updateProfile(
    userId: number,
    input: {
      fullName?: string;
      phone?: string | null;
      birthDate?: string | null;
      notes?: string | null;
      specialization?: string;
      bio?: string | null;
      locale?: Lang;
    },
  ) {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        include: { client: true, trainer: true },
      });
      await tx.user.update({
        where: { id: userId },
        data: { fullName: input.fullName, phone: input.phone, locale: input.locale },
      });
      if (user.client && (input.birthDate !== undefined || input.notes !== undefined)) {
        await tx.client.update({
          where: { id: user.client.id },
          data: {
            birthDate: parseOptionalDateOnly(input.birthDate),
            notes: input.notes,
          },
        });
      }
      if (user.trainer && (input.specialization !== undefined || input.bio !== undefined)) {
        await tx.trainer.update({
          where: { id: user.trainer.id },
          data: { specialization: input.specialization, bio: input.bio },
        });
      }
    });
    return this.me(userId);
  },

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
    ip: string | null = null,
  ): Promise<void> {
    const user = await userRepository.findById(userId);
    if (!user) throw unauthorized('Пользователь не найден');
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Текущий пароль указан неверно');
    }
    if (await bcrypt.compare(newPassword, user.passwordHash))
      throw new AppError(422, 'SAME_PASSWORD', 'Новый пароль совпадает с текущим');
    await userRepository.updatePassword(userId, await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS));
    await auditService.log({
      userId,
      action: 'PASSWORD_CHANGED',
      entity: 'user',
      entityId: userId,
      ip,
    });
    sendMailInBackground(
      user.email,
      mailTemplates.passwordChanged(normalizeLang(user.locale), user.fullName, false),
    );
  },

  /**
   * Starts password recovery. The answer is the same whether or not the e-mail exists,
   * so the endpoint cannot be used to find out which addresses are registered.
   */
  async forgotPassword(email: string, ip: string | null = null): Promise<void> {
    const user = await userRepository.findByEmail(email.toLowerCase());
    if (!user || !user.isActive) {
      await auditService.log({
        action: 'PASSWORD_RESET_REQUESTED',
        ip,
        details: { email: email.slice(0, 255), known: false },
      });
      return;
    }
    const ttlMin = await settingsService.getInt('reset_token_ttl_min');
    const token = randomBytes(32).toString('base64url');
    await prisma.$transaction([
      // Only the latest link stays valid.
      prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + ttlMin * 60_000),
        },
      }),
    ]);
    await auditService.log({
      userId: user.id,
      action: 'PASSWORD_RESET_REQUESTED',
      ip,
      details: { known: true },
    });
    sendMailInBackground(
      user.email,
      mailTemplates.passwordReset(normalizeLang(user.locale), user.fullName, token, ttlMin),
    );
  },

  async resetPassword(token: string, newPassword: string, ip: string | null = null): Promise<void> {
    const row = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: true },
    });
    if (!row || row.usedAt || row.expiresAt < new Date() || !row.user.isActive)
      throw new AppError(
        400,
        'RESET_TOKEN_INVALID',
        'Ссылка для восстановления недействительна или устарела, запросите новую',
      );
    const hash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
    const used = await prisma.passwordResetToken.updateMany({
      where: { id: row.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (used.count === 0)
      throw new AppError(
        400,
        'RESET_TOKEN_INVALID',
        'Ссылка для восстановления недействительна или устарела, запросите новую',
      );
    await userRepository.updatePassword(row.userId, hash);
    await auditService.log({
      userId: row.userId,
      action: 'PASSWORD_RESET',
      entity: 'user',
      entityId: row.userId,
      ip,
    });
    sendMailInBackground(
      row.user.email,
      mailTemplates.passwordChanged(normalizeLang(row.user.locale), row.user.fullName, false),
    );
  },
};

async function registerFailedLogin(userId: number, ip: string | null): Promise<void> {
  const [max, lockMinutes] = await Promise.all([
    settingsService.getInt('login_max_failed'),
    settingsService.getInt('login_lock_minutes'),
  ]);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { failedLoginCount: { increment: 1 } },
  });
  if (updated.failedLoginCount >= max) {
    await prisma.user.update({
      where: { id: userId },
      data: { failedLoginCount: 0, lockedUntil: new Date(Date.now() + lockMinutes * 60_000) },
    });
    await auditService.log({
      userId,
      action: 'LOGIN_LOCKED',
      ip,
      details: { minutes: lockMinutes },
    });
  } else {
    await auditService.log({
      userId,
      action: 'LOGIN_FAILED',
      ip,
      details: { attempt: updated.failedLoginCount },
    });
  }
}
