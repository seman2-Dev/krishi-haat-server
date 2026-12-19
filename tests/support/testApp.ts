import { memoryAdapter } from 'better-auth/adapters/memory';
import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import { createAuth } from '../../src/auth/auth.js';
import { toAppUser, type AppUser, type ProfilePatch, type UserRepo } from '../../src/modules/user/user.repo.js';
import { testEnv } from '../helpers.js';

type Row = Record<string, unknown>;
export interface MemoryDb {
  users: Row[];
  session: Row[];
  account: Row[];
  verification: Row[];
  jwks: Row[];
  [k: string]: Row[];
}

/**
 * LOCAL runtime harness: REAL BetterAuth (hooks, jwt, bearer, cookies) on BetterAuth's IN-MEMORY adapter.
 * This does NOT exercise the MongoDB adapter, ObjectId storage or Mongoose mapping (those are the integration tests).
 */
export function createMemoryUserRepo(db: MemoryDb): UserRepo {
  return {
    async findByEmail(email) {
      return toAppUser(db.users.find((u) => u.email === email.toLowerCase()) as never);
    },
    async updateProfile(email, patch: ProfilePatch) {
      const row = db.users.find((u) => u.email === email.toLowerCase());
      if (!row) return null;
      Object.assign(row, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
      return toAppUser(row as never);
    },
  };
}

export function makeTestApp(over: Record<string, string> = {}, limits?: { global?: number; auth?: number }) {
  const env = testEnv(over);
  const db: MemoryDb = { users: [], session: [], account: [], verification: [], jwks: [] };
  const auth = createAuth(env, memoryAdapter(db));
  const users = createMemoryUserRepo(db);
  const app: Express = createApp(env, { auth, users, limits: { global: 100000, auth: 100000, ...limits } });
  return { app, auth, db, env, users };
}
export type TestApp = ReturnType<typeof makeTestApp>;
export type { AppUser };
