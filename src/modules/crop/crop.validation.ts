import { z } from 'zod';
import { CROP_CATEGORIES } from '../../config/constants.js';
import { paginationSchema } from '../../utils/http.js';

const httpsImage = z.string().trim().max(500).regex(/^https:\/\/\S+$/i, 'image must be an https URL');

/** Strict: unknown keys are a 400, so clients cannot smuggle fields. */
export const createCropSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    category: z.enum(CROP_CATEGORIES),
    image: httpsImage,
    season: z.string().trim().max(60).optional(),
    description: z.string().trim().max(500).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateCropSchema = createCropSchema
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update');

const searchParam = z.string({ invalid_type_error: 'search must be a single value' }).trim().max(100);
const categoryParam = z.enum(CROP_CATEGORIES);

export const publicCropQuerySchema = paginationSchema(20, 100).extend({
  category: categoryParam.optional(),
  search: searchParam.optional(),
});

export const adminCropQuerySchema = publicCropQuerySchema.extend({
  status: z.enum(['all', 'active', 'inactive']).default('all'),
});

export type CreateCropInput = z.infer<typeof createCropSchema>;
export type UpdateCropInput = z.infer<typeof updateCropSchema>;
