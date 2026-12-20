import { z } from 'zod';
import { districtSchema, phoneSchema } from '../../auth/validation.js';
import { ORDER_STATUSES } from '../../config/constants.js';
import { objectIdSchema, paginationSchema } from '../../utils/http.js';

/** Strict: price, total, buyer identity, status and tranId are never accepted from the client. quantityKg must be a JSON number (no strings). */
export const createOrderSchema = z
  .object({
    batchId: objectIdSchema,
    quantityKg: z.number({ invalid_type_error: 'quantityKg must be a number' }).int('quantityKg must be a whole number').positive('quantityKg must be greater than 0').max(1_000_000),
    buyerPhone: phoneSchema,
    deliveryAddress: z.string().trim().min(5).max(300),
    deliveryDistrict: districtSchema,
  })
  .strict();

export const myOrdersQuerySchema = paginationSchema(10, 50).extend({ status: z.enum(ORDER_STATUSES).optional() });
export const myPaymentsQuerySchema = paginationSchema(10, 50).extend({ status: z.enum(['VALID', 'FAILED', 'CANCELLED']).optional() });
export const batchOrdersQuerySchema = paginationSchema(10, 50);
