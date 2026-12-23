import { createImgbbHost } from '../../src/modules/upload/upload.js';
import { createGeminiClient } from '../../src/modules/ai/ai.client.js';
import { mongooseStatsRepo } from '../../src/modules/stats/stats.repo.js';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createAuth } from '../../src/auth/auth.js';
import { bootstrapAdmin } from '../../src/auth/bootstrapAdmin.js';
import { mongoAuthDatabase } from '../../src/auth/mongoDatabase.js';
import { User } from '../../src/modules/user/user.model.js';
import { mongooseUserRepo } from '../../src/modules/user/user.repo.js';
import { mongooseCropRepo } from '../../src/modules/crop/crop.repo.js';
import { mongooseBatchRepo } from '../../src/modules/batch/batch.repo.js';
import { mongooseOrderRepo } from '../../src/modules/order/order.repo.js';
import { createSslcommerzClient } from '../../src/modules/payment/sslcommerz.client.js';
import { testEnv } from '../helpers.js';
import { connectTestDb, dropAndDisconnect, hasMongo } from './setup.js';

const ORIGIN = 'http://localhost:3000';
const body = (o: Record<string, unknown> = {}) => ({ name: 'Rahim Uddin', email: 'rahim@example.com', password: 'Passw0rd', phone: '01712345678', district: 'Dhaka', ...o });

/**
 * RUNTIME tests of BetterAuth's MongoDB ADAPTER + Mongoose mapping + ObjectId compatibility + cookies on a REAL MongoDB replica set.
 * STATUS: WRITTEN, UNVERIFIED. Skipped locally (no MongoDB reachable from the build workspace); verified only when
 * TEST_MONGODB_URI points at a replica set (GitHub Actions workflow) and the passing output is shown.
 */
describe.skipIf(!hasMongo)('BetterAuth on the MongoDB adapter (real replica set)', () => {
  let app: ReturnType<typeof createApp>;
  let auth: ReturnType<typeof createAuth>;
  const db = () => mongoose.connection.db!;

  beforeAll(async () => {
    await connectTestDb();
    const env = testEnv();
    auth = createAuth(env, mongoAuthDatabase(env));
    app = createApp(env, { auth, users: mongooseUserRepo, crops: mongooseCropRepo, batches: mongooseBatchRepo, stats: mongooseStatsRepo, ai: createGeminiClient({ model: 'x' }), imageHost: createImgbbHost(undefined), orders: mongooseOrderRepo, gateway: createSslcommerzClient(env), limits: { global: 100000, auth: 100000 } });
  });
  afterAll(dropAndDisconnect);

  it('sign-up writes ONE users document with an ObjectId _id and the app fields', async () => {
    const res = await request(app).post('/api/auth/sign-up/email').set('Origin', ORIGIN).send(body({ role: 'admin' }));
    expect(res.status).toBe(200);
    const doc = await db().collection('users').findOne({ email: 'rahim@example.com' });
    expect(doc).toBeTruthy();
    expect(doc!._id).toBeInstanceOf(Types.ObjectId);
    expect(doc).toMatchObject({ role: 'user', isVerified: false, phone: '01712345678', district: 'Dhaka', name: 'Rahim Uddin' });
    const names = (await db().listCollections().toArray()).map((c) => c.name);
    expect(names).toContain('users');
    expect(names).not.toContain('user'); // no duplicate user collection
  });

  it('ObjectId compatibility: session.userId / account.userId are ObjectIds equal to users._id', async () => {
    const user = await db().collection('users').findOne({ email: 'rahim@example.com' });
    const session = await db().collection('session').findOne({ userId: user!._id });
    const account = await db().collection('account').findOne({ userId: user!._id });
    expect(session?.userId).toBeInstanceOf(Types.ObjectId);
    expect(account?.userId).toBeInstanceOf(Types.ObjectId);
    expect(account?.providerId).toBe('credential');
    expect(account?.password).not.toContain('Passw0rd');
  });

  it('user model mapping: the Mongoose User model reads the same document', async () => {
    const m = await User.findOne({ email: 'rahim@example.com' });
    const raw = await db().collection('users').findOne({ email: 'rahim@example.com' });
    expect(m).toBeTruthy();
    expect(m!._id.equals(raw!._id)).toBe(true);
    expect(m).toMatchObject({ role: 'user', isVerified: false, phone: '01712345678', district: 'Dhaka' });
    expect(User.collection.name).toBe('users');
  });

  it('JWT sub equals the users._id hex and /api/users/me resolves through Mongoose', async () => {
    const login = await request(app).post('/api/auth/sign-in/email').set('Origin', ORIGIN).send({ email: 'rahim@example.com', password: 'Passw0rd' });
    expect(login.status).toBe(200);
    const tok = await request(app).get('/api/auth/token').set('Authorization', `Bearer ${login.headers['set-auth-token']}`);
    expect(tok.status).toBe(200);
    const payload = JSON.parse(Buffer.from(String(tok.body.token).split('.')[1] as string, 'base64url').toString());
    const raw = await db().collection('users').findOne({ email: 'rahim@example.com' });
    expect(payload.sub).toBe(String(raw!._id));
    const me = await request(app).get('/api/users/me').set('Authorization', `Bearer ${tok.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ id: String(raw!._id), email: 'rahim@example.com', role: 'user' });
  });

  it('role changes made with Mongoose apply immediately (role read from DB)', async () => {
    const login = await request(app).post('/api/auth/sign-in/email').set('Origin', ORIGIN).send({ email: 'rahim@example.com', password: 'Passw0rd' });
    const tok = (await request(app).get('/api/auth/token').set('Authorization', `Bearer ${login.headers['set-auth-token']}`)).body.token;
    await User.updateOne({ email: 'rahim@example.com' }, { $set: { role: 'operator', farmName: 'Green Farm' } });
    const me = await request(app).get('/api/users/me').set('Authorization', `Bearer ${tok}`);
    expect(me.body.user.role).toBe('operator');
  });

  it('jwks collection holds the signing key (public key readable, no plaintext private JWK)', async () => {
    const key = await db().collection('jwks').findOne({});
    expect(key).toBeTruthy();
    expect(JSON.stringify(key)).not.toMatch(/"d":/);
    const jwks = await request(app).get('/api/auth/jwks');
    expect(jwks.body.keys[0].d).toBeUndefined();
  });

  it('update-user stays disabled on the Mongo-backed app', async () => {
    const login = await request(app).post('/api/auth/sign-in/email').set('Origin', ORIGIN).send({ email: 'rahim@example.com', password: 'Passw0rd' });
    const res = await request(app).post('/api/auth/update-user').set('Origin', ORIGIN).set('Authorization', `Bearer ${login.headers['set-auth-token']}`).send({ role: 'admin' });
    expect(res.status).toBe(404);
  });

  it('cookie behaviour over the real adapter: HttpOnly, SameSite=Lax, round-trips to get-session', async () => {
    const login = await request(app).post('/api/auth/sign-in/email').set('Origin', ORIGIN).send({ email: 'rahim@example.com', password: 'Passw0rd' });
    const raw = String(login.headers['set-cookie']?.[0]);
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Lax/i);
    const cookie = raw.split(';')[0]!;
    const sess = await request(app).get('/api/auth/get-session').set('Cookie', cookie);
    expect(sess.body.user.email).toBe('rahim@example.com');
  });

  it('bootstrapAdmin works on Mongo and the new admin can log in', async () => {
    const outcome = await bootstrapAdmin(
      { auth, promote: async (email) => { await User.updateOne({ email }, { $set: { role: 'admin', isVerified: true } }); } },
      { name: 'Site Admin', email: 'admin@example.com', password: 'AdminPassw0rd' },
    );
    expect(outcome).toBe('created');
    const login = await request(app).post('/api/auth/sign-in/email').set('Origin', ORIGIN).send({ email: 'admin@example.com', password: 'AdminPassw0rd' });
    expect(login.status).toBe(200);
    expect((await User.findOne({ email: 'admin@example.com' }))!.role).toBe('admin');
  });

  it('only the expected collections exist (5 app collections + BetterAuth-managed ones)', async () => {
    const names = (await db().listCollections().toArray()).map((c) => c.name).filter((n) => !n.startsWith('system.'));
    const allowed = new Set(['users', 'crops', 'batches', 'orders', 'payments', 'session', 'account', 'verification', 'jwks']);
    expect(names.filter((n) => !allowed.has(n))).toEqual([]);
  });
});
