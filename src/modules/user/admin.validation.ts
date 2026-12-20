import { z } from 'zod';
import { ROLES } from '../../config/constants.js';
import { paginationSchema } from '../../utils/http.js';

/** Query params are plain single strings (arrays/objects are rejected); limit is clamped to 50, default 10. */
export const adminUserQuerySchema = paginationSchema(10, 50).extend({
  role: z.enum(ROLES).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

/** Strict: the only thing an admin can change on another account is the operator verification flag. */
export const verifyBodySchema = z.object({ isVerified: z.boolean() }).strict();
