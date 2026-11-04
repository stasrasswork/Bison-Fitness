import type { ZodType } from 'zod';
import { AppError } from '../errors.js';

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  throw new AppError(422, 'VALIDATION_ERROR', 'Некорректные данные запроса', details);
}
