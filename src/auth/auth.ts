import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { bearer, jwt } from 'better-auth/plugins';
import type { Env } from '../config/env.js';
import { coerceSignUpRole, passwordSchema, signUpSchema } from './validation.js';

export const AUTH_BASE_PATH = '/api/auth';
export const JWT_AUDIENCE = 'krishihaat-api';
export const JWT_EXPIRATION = '15m';
export const AUTH_USERS_COLLECTION = 'users';

export type DatabaseOption = BetterAuthOptions['database'];

export function authIssuer(env: Env): string {
  return (env.BETTER_AUTH_URL ?? env.SERVER_PUBLIC_URL).replace(/\/$/, '');
}

/**
 * Builds the single BetterAuth instance. `database` is injected: the MongoDB adapter in production
 * (see mongoAuthDatabase) or BetterAuth's in-memory adapter in local tests.
 */
export function createAuth(env: Env, database: DatabaseOption) {
  const baseURL = authIssuer(env);
  const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

  return betterAuth({
    appName: 'KrishiHaat',
    baseURL,
    basePath: AUTH_BASE_PATH,
    secret: env.BETTER_AUTH_SECRET,
    database,
    trustedOrigins: env.CORS_ORIGINS,

    user: {
      modelName: AUTH_USERS_COLLECTION,
      additionalFields: {
        role: { type: 'string', required: false, defaultValue: 'user', input: true },
        phone: { type: 'string', required: false, input: true },
        district: { type: 'string', required: false, input: true },
        address: { type: 'string', required: false, input: true },
        farmName: { type: 'string', required: false, input: true },
        isVerified: { type: 'boolean', required: false, defaultValue: false, input: false },
      },
    },

    emailAndPassword: { enabled: true, minPasswordLength: 6, maxPasswordLength: 128, autoSignIn: true },

    ...(googleEnabled
      ? { socialProviders: { google: { clientId: env.GOOGLE_CLIENT_ID as string, clientSecret: env.GOOGLE_CLIENT_SECRET as string } } }
      : {}),

    // Anti-escalation: these endpoints can change email/role-adjacent data, so they are switched off (404).
    // Profile edits go only through PATCH /api/users/me (field whitelist).
    disabledPaths: ['/update-user', '/change-email', '/delete-user', '/delete-user/callback'],

    plugins: [
      bearer(),
      jwt({
        jwt: {
          issuer: baseURL,
          audience: JWT_AUDIENCE,
          expirationTime: JWT_EXPIRATION,
          // Minimal claims. The ROLE IS NEVER A CLAIM: it is read from the database on every protected request.
          definePayload: ({ user }) => ({ email: user.email }),
          getSubject: ({ user }) => user.id,
        },
      }),
    ],

    hooks: {
      // Second validation layer, inside BetterAuth, before anything is written.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === '/sign-up/email') {
          const parsed = signUpSchema.safeParse(ctx.body);
          if (!parsed.success) {
            throw new APIError('BAD_REQUEST', {
              message: parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
              code: 'VALIDATION_ERROR',
            });
          }
          return;
        }
        if (ctx.path === '/change-password' || ctx.path === '/reset-password' || ctx.path === '/set-password') {
          const pw = (ctx.body as { newPassword?: unknown } | undefined)?.newPassword;
          const parsed = passwordSchema.safeParse(pw);
          if (!parsed.success) {
            throw new APIError('BAD_REQUEST', { message: parsed.error.issues[0]?.message ?? 'Invalid password', code: 'WEAK_PASSWORD' });
          }
        }
      }),
    },

    databaseHooks: {
      user: {
        create: {
          before: async (user, ctx) => {
            const isEmailSignUp = ctx?.path === '/sign-up/email';
            const u = user as Record<string, unknown>;
            // Social (Google) sign-ups can never choose a role; email sign-up may only choose operator.
            const role = isEmailSignUp ? coerceSignUpRole(u.role) : 'user';
            const data: Record<string, unknown> = { ...u, role, isVerified: false };
            if (role !== 'operator') delete data.farmName; // farmName only matters for operators
            return { data };
          },
        },
        update: {
          // Defence in depth in case an update path is ever enabled: privileged fields are stripped.
          before: async (data) => {
            const d = { ...(data as Record<string, unknown>) };
            delete d.role;
            delete d.isVerified;
            delete d.email;
            return { data: d };
          },
        },
      },
    },

    advanced: {
      // Explicit (BetterAuth silently skips origin/CSRF checks when NODE_ENV=test; we never want that implicit).
      disableOriginCheck: false,
      disableCSRFCheck: false,
      useSecureCookies: env.NODE_ENV === 'production',
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure: env.NODE_ENV === 'production' },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
