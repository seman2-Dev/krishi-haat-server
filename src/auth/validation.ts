import { z } from 'zod';
import { BD_PHONE_REGEX, DISTRICTS } from '../config/constants.js';

/** Password: >= 6 chars with at least one lowercase and one uppercase letter (assignment rule). Enforced here, not only in the UI. */
export const passwordSchema = z
  .string()
  .min(6, 'Password must be at least 6 characters')
  .max(128, 'Password must be at most 128 characters')
  .refine((v) => /[a-z]/.test(v), 'Password must contain a lowercase letter')
  .refine((v) => /[A-Z]/.test(v), 'Password must contain an uppercase letter');

export const normalizePhone = (v: string) => v.replace(/[\s-]/g, '');

export const phoneSchema = z
  .string()
  .transform(normalizePhone)
  .refine((v) => BD_PHONE_REGEX.test(v), 'Invalid Bangladesh mobile number');

export const districtSchema = z.enum(DISTRICTS as unknown as [string, ...string[]], {
  errorMap: () => ({ message: 'District must be one of the 64 districts of Bangladesh' }),
});

/** Email sign-up body as accepted by this app. `role` may be anything; the create hook coerces it. isVerified is never accepted. */
export const signUpSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().toLowerCase().email().max(254),
    password: passwordSchema,
    phone: phoneSchema,
    district: districtSchema,
    role: z.unknown().optional(),
    address: z.string().trim().max(300).optional(),
    farmName: z.string().trim().min(2).max(100).optional(),
    image: z.string().max(500).optional(),
    callbackURL: z.string().optional(),
    rememberMe: z.boolean().optional(),
  })
  .passthrough()
  .superRefine((v, ctx) => {
    if (v.role === 'operator' && !v.farmName) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['farmName'], message: 'farmName is required for operators' });
    }
  });

/** Role granted at registration: only 'operator' can be requested; everything else (incl. 'admin') becomes 'user'. */
export const coerceSignUpRole = (role: unknown): 'user' | 'operator' => (role === 'operator' ? 'operator' : 'user');
