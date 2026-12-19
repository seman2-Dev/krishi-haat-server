import { z } from 'zod';
import type { Auth } from './auth.js';
import { passwordSchema } from './validation.js';

export const adminCredsSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: passwordSchema,
});
export type AdminCreds = z.infer<typeof adminCredsSchema>;

/**
 * The ONLY way an admin account comes into existence (registration can never produce one).
 * Creates the user + credential account through BetterAuth's internal adapter (so the password hash is valid),
 * then promotes via `promote` (a direct DB update). If the email already exists the password is NOT touched; the account is just promoted.
 */
export async function bootstrapAdmin(
  deps: { auth: Auth; promote: (email: string) => Promise<void> },
  rawCreds: unknown,
): Promise<'created' | 'promoted'> {
  const creds = adminCredsSchema.parse(rawCreds);
  const ctx = await deps.auth.$context;
  const adapter = ctx.internalAdapter as unknown as {
    findUserByEmail(email: string): Promise<{ user: { id: string } } | null>;
    createUser(u: Record<string, unknown>): Promise<{ id: string }>;
    linkAccount(a: Record<string, unknown>): Promise<unknown>;
  };
  const existing = await adapter.findUserByEmail(creds.email);
  let outcome: 'created' | 'promoted' = 'promoted';
  if (!existing) {
    const user = await adapter.createUser({ name: creds.name, email: creds.email, emailVerified: true });
    await adapter.linkAccount({ userId: user.id, providerId: 'credential', accountId: user.id, password: await ctx.password.hash(creds.password) });
    outcome = 'created';
  }
  await deps.promote(creds.email);
  return outcome;
}
