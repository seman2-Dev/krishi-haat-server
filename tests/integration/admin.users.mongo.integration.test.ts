import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mongooseUserRepo } from '../../src/modules/user/user.repo.js';
import { User } from '../../src/modules/user/user.model.js';
import { connectTestDb, dropAndDisconnect, hasMongo } from './setup.js';

/** Mongoose user repository (admin list / findById / conditional verify) on a REAL MongoDB. STATUS: WRITTEN, UNVERIFIED (skipped without TEST_MONGODB_URI). */
describe.skipIf(!hasMongo)('admin user repository (real MongoDB)', () => {
  beforeAll(connectTestDb);
  afterAll(dropAndDisconnect);
  beforeEach(async () => { await User.deleteMany({}); });
  const mk = (email: string, role: 'user' | 'operator' | 'admin', name = email) => User.create({ name, email, role, phone: '01712345678', district: 'Dhaka', ...(role === 'operator' ? { farmName: 'Farm One' } : {}) });

  it('list: role filter, escaped search, newest-first, stable pagination, total', async () => {
    for (let i = 0; i < 12; i++) await mk(`u${i}@example.com`, i % 3 === 0 ? 'operator' : 'user');
    const p1 = await mongooseUserRepo.list({ page: 1, limit: 5 });
    const p2 = await mongooseUserRepo.list({ page: 2, limit: 5 });
    const p3 = await mongooseUserRepo.list({ page: 3, limit: 5 });
    expect(p1.total).toBe(12);
    expect(new Set([...p1.items, ...p2.items, ...p3.items].map((u) => u.id)).size).toBe(12);
    expect((await mongooseUserRepo.list({ role: 'operator', page: 1, limit: 50 })).total).toBe(4);
    expect((await mongooseUserRepo.list({ search: 'U1', page: 1, limit: 50 })).total).toBe(3); // u1, u10, u11
    expect((await mongooseUserRepo.list({ search: '.*', page: 1, limit: 50 })).total).toBe(0);
  });
  it('findById returns the mapped user, null for unknown', async () => {
    const u = await mk('a@example.com', 'user');
    expect(await mongooseUserRepo.findById(u.id)).toMatchObject({ email: 'a@example.com', role: 'user', isVerified: false });
    expect(await mongooseUserRepo.findById(new mongoose.Types.ObjectId().toString())).toBeNull();
  });
  it('setOperatorVerified: only operators change; users/admins untouched; unknown id not_found', async () => {
    const op = await mk('op@example.com', 'operator');
    const user = await mk('u@example.com', 'user');
    const admin = await mk('ad@example.com', 'admin');
    expect(await mongooseUserRepo.setOperatorVerified(op.id, true)).toMatchObject({ result: 'ok', user: { isVerified: true } });
    expect(await mongooseUserRepo.setOperatorVerified(op.id, false)).toMatchObject({ result: 'ok', user: { isVerified: false } });
    expect((await mongooseUserRepo.setOperatorVerified(user.id, true)).result).toBe('not_operator');
    expect((await mongooseUserRepo.setOperatorVerified(admin.id, true)).result).toBe('not_operator');
    expect((await User.findById(user.id))!.isVerified).toBe(false);
    expect((await mongooseUserRepo.setOperatorVerified(new mongoose.Types.ObjectId().toString(), true)).result).toBe('not_found');
  });
});
