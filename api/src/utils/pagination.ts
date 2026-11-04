import { z } from 'zod';

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const orderSchema = z.enum(['asc', 'desc']).default('asc');

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export function pageResult<T>(items: T[], page: number, pageSize: number, total: number): { items: T[]; meta: PageMeta } {
  return { items, meta: { page, pageSize, total } };
}

export const boolParam = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true');
