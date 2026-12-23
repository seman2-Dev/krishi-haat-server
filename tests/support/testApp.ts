import { memoryAdapter } from 'better-auth/adapters/memory';
import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import { createAuth } from '../../src/auth/auth.js';
import { buildUserFilter, toAppUser, type AppUser, type ProfilePatch, type UserRepo } from '../../src/modules/user/user.repo.js';
import { testEnv } from '../helpers.js';
import { createMockImageHost } from './mockAi.js';
import { createMockAi } from './mockAi.js';
import { createFakeStatsRepo } from './fakeStats.js';
import { createFakeOrderRepo, createMockGateway } from './fakeOrders.js';
import { createFakeBatchRepo, createFakeCropRepo, emptyStore } from './fakeRepos.js';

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
    // STAND-IN for Mongo: the real filter from buildUserFilter is evaluated with mingo.
    async list(q) {
      const { Query } = await import('mingo');
      const f = new Query(buildUserFilter(q) as never);
      const rows = db.users.filter((u) => f.test(u as never)).sort((a, b) => +new Date(b.createdAt as string) - +new Date(a.createdAt as string) || String(b.id).localeCompare(String(a.id)));
      return { items: rows.slice((q.page - 1) * q.limit, q.page * q.limit).map((r) => toAppUser(r as never) as AppUser), total: rows.length };
    },
    async findById(id) {
      return toAppUser((db.users.find((u) => u.id === id) ?? null) as never);
    },
    async setOperatorVerified(id, isVerified) {
      const row = db.users.find((u) => u.id === id);
      if (!row) return { result: 'not_found' };
      if (row.role !== 'operator') return { result: 'not_operator' };
      row.isVerified = isVerified;
      return { result: 'ok', user: toAppUser(row as never) as AppUser };
    },
  };
}

export const FIXED_NOW = new Date('2026-12-19T08:00:00Z'); // 14:00 on 19 Dec 2026 in Dhaka

export function makeTestApp(over: Record<string, string> = {}, limits?: { global?: number; auth?: number; ai?: { public?: number; buyer?: number } }, now: () => Date = () => FIXED_NOW) {
  const env = testEnv(over);
  const db: MemoryDb = { users: [], session: [], account: [], verification: [], jwks: [] };
  const auth = createAuth(env, memoryAdapter(db));
  const users = createMemoryUserRepo(db);
  const store = emptyStore();
  const crops = createFakeCropRepo(store);
  const batches = createFakeBatchRepo(store);
  const orders = createFakeOrderRepo(store);
  const stats = createFakeStatsRepo(store, db);
  const ai = createMockAi();
  const imageHost = createMockImageHost();
  const gateway = createMockGateway();
  const app: Express = createApp(env, { auth, users, crops, batches, orders, stats, ai, imageHost, gateway, now, limits: { global: 100000, auth: 100000, ...limits } });
  return { app, auth, db, env, users, store, crops, batches, orders, stats, ai, imageHost, gateway };
}
export type TestApp = ReturnType<typeof makeTestApp>;
export type { AppUser };
