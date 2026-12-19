import { z } from 'zod';
import { districtSchema, phoneSchema } from '../../auth/validation.js';

/** Strict: unknown keys (email, role, isVerified, ...) are rejected with 400. */
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    image: z.string().trim().max(500).regex(/^https:\/\/\S+$/i, 'image must be an https URL').or(z.literal('')),
    phone: phoneSchema,
    district: districtSchema,
    address: z.string().trim().max(300),
    farmName: z.string().trim().min(2).max(100),
  })
  .partial()
  .strict();
