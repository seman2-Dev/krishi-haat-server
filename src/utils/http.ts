import { z } from 'zod';
import { ApiError } from './ApiError.js';

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/** Route params / ids: anything that is not exactly 24 hex chars is a 400 INVALID_ID (never reaches a query). */
export function parseId(raw: unknown): string {
  if (typeof raw !== 'string' || !OBJECT_ID.test(raw)) throw new ApiError(400, 'INVALID_ID', 'Invalid id');
  return raw.toLowerCase();
}

export const objectIdSchema = z.string().regex(OBJECT_ID, 'Invalid id').transform((v) => v.toLowerCase());

/** Escape user text before it is placed inside a RegExp (prevents regex injection / ReDoS-style patterns). */
export const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Query params arrive as string | string[] | object. Every param is validated as a plain string first (blocks ?x[$ne]=1 and ?x=a&x=b). */
const plainInt = (label: string) =>
  z
    .string({ invalid_type_error: `${label} must be a single value` })
    .regex(/^\d{1,7}$/, `${label} must be a whole number`)
    .transform(Number);

export function paginationSchema(defaultLimit: number, maxLimit: number) {
  return z.object({
    page: plainInt('page').pipe(z.number().int().min(1, 'page must be at least 1')).default('1'),
    // limit above the maximum is clamped (documented), limit < 1 is rejected.
    limit: plainInt('limit')
      .pipe(z.number().int().min(1, 'limit must be at least 1'))
      .transform((n) => Math.min(n, maxLimit))
      .default(String(defaultLimit)),
  });
}

export const totalPages = (total: number, limit: number) => Math.ceil(total / limit);
