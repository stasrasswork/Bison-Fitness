import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { conflict } from '../errors.js';
import { userRepository } from '../repositories/userRepository.js';

/** Normalizes the e-mail, rejects duplicates and hashes the password for any newly created user. */
export async function newUserCredentials(email: string, password: string) {
  const normalized = email.toLowerCase();
  if (await userRepository.findByEmail(normalized))
    throw conflict('EMAIL_TAKEN', 'Пользователь с таким e-mail уже зарегистрирован');
  return { email: normalized, passwordHash: await bcrypt.hash(password, env.BCRYPT_ROUNDS) };
}
