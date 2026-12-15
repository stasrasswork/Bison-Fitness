import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { conflict, unprocessable } from '../errors.js';
import { normalizeEmail } from '../utils/email.js';
import { userRepository } from '../repositories/userRepository.js';

export async function newUserCredentials(email: string, password: string) {
  const normalized = normalizeEmail(email);
  if (!normalized) throw unprocessable('VALIDATION_ERROR', 'Некорректный e-mail');
  if (await userRepository.findByEmail(normalized))
    throw conflict('EMAIL_TAKEN', 'Пользователь с таким e-mail уже зарегистрирован');
  return { email: normalized, passwordHash: await bcrypt.hash(password, env.BCRYPT_ROUNDS) };
}
