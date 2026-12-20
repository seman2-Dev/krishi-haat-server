import { z } from 'zod';
import { CROP_CATEGORIES, DISTRICTS } from '../../config/constants.js';
import { objectIdSchema, paginationSchema } from '../../utils/http.js';
import { parseDhakaDate } from '../../utils/dhakaDate.js';

const positiveInt = (label: string, max: number) =>
  z.number({ invalid_type_error: `${label} must be a number` }).int(`${label} must be a whole number`).positive(`${label} must be greater than 0`).max(max);

const money = (label: string, max: number) =>
  z
    .number({ invalid_type_error: `${label} must be a number` })
    .positive(`${label} must be greater than 0`)
    .max(max)
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, `${label} can have at most 2 decimal places`);

const ymd = z
  .string()
  .refine((v) => parseDhakaDate(v) !== null, 'harvestDate must be a real date in YYYY-MM-DD format')
  .transform((v) => parseDhakaDate(v) as Date);

const fields = {
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(20).max(1500),
  image: z.string().trim().max(500).regex(/^https:\/\/\S+$/i, 'image must be an https URL'),
  district: z.enum(DISTRICTS as unknown as [string, ...string[]]),
  harvestDate: ymd,
  totalKg: positiveInt('totalKg', 1_000_000),
  pricePerKg: money('pricePerKg', 1_000_000),
  minOrderKg: positiveInt('minOrderKg', 1_000_000),
  deliveryCharge: money('deliveryCharge', 100_000),
};

/** Strict bodies: owner/identity fields, status, availableKg, cropName etc. are NOT accepted -> 400. */
export const createBatchSchema = z.object({ cropId: objectIdSchema, ...fields }).strict()
  .refine((v) => v.minOrderKg <= v.totalKg, { path: ['minOrderKg'], message: 'minOrderKg cannot exceed totalKg' });

export const updateBatchSchema = z.object(fields).partial().strict()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update');

export const statusBodySchema = z.object({ status: z.enum(['dispatched', 'delivered', 'cancelled']) }).strict();

const searchParam = z.string({ invalid_type_error: 'search must be a single value' }).trim().max(100);

export const SORTS = ['latest', 'price-asc', 'price-desc', 'harvest-asc'] as const;
export type SortKey = (typeof SORTS)[number];

export const publicBatchQuerySchema = paginationSchema(9, 50).extend({
  search: searchParam.optional(),
  category: z.enum(CROP_CATEGORIES).optional(),
  district: z.enum(DISTRICTS as unknown as [string, ...string[]]).optional(),
  sort: z.enum(SORTS).default('latest'),
  inStock: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});

const statusParam = z.enum(['open', 'dispatched', 'delivered', 'cancelled']);
export const operatorBatchQuerySchema = paginationSchema(10, 50).extend({ status: statusParam.optional(), search: searchParam.optional() });
export const adminBatchQuerySchema = operatorBatchQuerySchema;
