import { z } from 'zod';

const csv = (v: string) =>
  v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const optionalString = z.preprocess((v) => (v === '' ? undefined : v), z.string().min(1).optional());

const isLocalhost = (u: string) => {
  try {
    const h = new URL(u).hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
  } catch {
    return false;
  }
};

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    SERVER_PUBLIC_URL: z.string().url(),
    CLIENT_URL: z.string().url(),
    CORS_ORIGINS: z.string().min(1).transform(csv),
    MONGODB_URI: z.string().min(1),
    MONGODB_DB: z.string().min(1).default('krishihaat'),
    BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters (generate with: openssl rand -base64 32)'),
    /** Public URL of the AUTH origin. With the Next.js rewrite this is the CLIENT origin; defaults to SERVER_PUBLIC_URL. */
    BETTER_AUTH_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalString,
    /** Set to 'false' to turn BetterAuth adapter transactions off (needed only for a standalone, non-replica-set MongoDB in local dev). */
    AUTH_DB_TRANSACTIONS: z.enum(['true', 'false']).default('true'),
    /** Stripe server credentials. Both are required for checkout and signed webhook settlement. */
    STRIPE_SECRET_KEY: optionalString,
    STRIPE_WEBHOOK_SECRET: optionalString,
    /** Gemini (server-only). Without a key the AI endpoints answer 503 AI_DISABLED; model id is configurable because model names change. */
    GEMINI_API_KEY: optionalString,
    GEMINI_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
    AI_PUBLIC_ENABLED: z.enum(['true', 'false']).default('true'),
    /** ImgBB (server-only) for POST /api/uploads/image. */
    IMGBB_API_KEY: optionalString,
    LOG_LEVEL: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional()),
  })
  .superRefine((env, ctx) => {
    if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['GOOGLE_CLIENT_ID'], message: 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together' });
    }
    if (Boolean(env.STRIPE_SECRET_KEY) !== Boolean(env.STRIPE_WEBHOOK_SECRET)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['STRIPE_SECRET_KEY'], message: 'STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET must be set together' });
    }
    for (const o of env.CORS_ORIGINS) {
      let ok: boolean;
      try {
        const u = new URL(o);
        ok = (u.protocol === 'http:' || u.protocol === 'https:') && u.origin === o;
      } catch {
        ok = false;
      }
      if (!ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CORS_ORIGINS'],
          message: `Invalid origin "${o}" (use exact origins such as https://app.example.com, no wildcard, no trailing slash or path)`,
        });
      }
    }
    if (env.NODE_ENV === 'production') {
      if (isLocalhost(env.SERVER_PUBLIC_URL)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SERVER_PUBLIC_URL'],
          message: 'SERVER_PUBLIC_URL must not be localhost in production',
        });
      }
      if (!env.SERVER_PUBLIC_URL.startsWith('https://')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SERVER_PUBLIC_URL'],
          message: 'SERVER_PUBLIC_URL must be https in production',
        });
      }
      if (env.CORS_ORIGINS.some(isLocalhost)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CORS_ORIGINS'],
          message: 'CORS_ORIGINS must not contain localhost in production',
        });
      }
    }
  });

export type Env = z.infer<typeof schema>;

/** Pure and testable: validates a raw environment object. Throws a readable error without echoing values. */
export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}
