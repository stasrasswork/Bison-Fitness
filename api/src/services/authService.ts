import bcrypt from 'bcryptjs';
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
import { parseDateOnly } from '../utils/dates.js';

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
  async register(input: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    birthDate?: string;
  }) {
    const user = await userRepository.createClientUser({
      ...(await newUserCredentials(input.email, input.password)),
      fullName: input.fullName,
      phone: input.phone ?? null,
      birthDate: input.birthDate ? parseDateOnly(input.birthDate) : null,
    });
    return { user: toUserDto(user), ...tokensFor(user) };
  },

  async login(email: string, password: string) {
    const user = await userRepository.findByEmail(email.toLowerCase());
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Неверный e-mail или пароль');
    if (!user.isActive)
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Учётная запись деактивирована');
    return { user: toUserDto(user), ...tokensFor(user) };
  },

  async refresh(refreshToken: string | undefined) {
    if (!refreshToken) throw unauthorized('Refresh-токен не передан');
    const claims = verifyRefreshToken(refreshToken);
    if (await isRefreshRevoked(claims.jti))
      throw new AppError(401, 'TOKEN_REVOKED', 'Токен уже использован или отозван');
    const user = await userRepository.findById(claims.userId);
    if (!user) throw unauthorized('Пользователь не найден');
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
    },
  ) {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        include: { client: true, trainer: true },
      });
      await tx.user.update({
        where: { id: userId },
        data: { fullName: input.fullName, phone: input.phone },
      });
      if (user.client && (input.birthDate !== undefined || input.notes !== undefined)) {
        await tx.client.update({
          where: { id: user.client.id },
          data: {
            birthDate:
              input.birthDate === undefined
                ? undefined
                : input.birthDate === null
                  ? null
                  : parseDateOnly(input.birthDate),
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
  ): Promise<void> {
    const user = await userRepository.findById(userId);
    if (!user) throw unauthorized('Пользователь не найден');
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Текущий пароль указан неверно');
    }
    await userRepository.updatePassword(userId, await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS));
  },
};
