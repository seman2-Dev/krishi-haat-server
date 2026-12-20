import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { makeTestApp } from '../support/testApp.js';
import { bearer, makeActors } from '../support/actors.js';
import { buildUserFilter } from '../../src/modules/user/user.repo.js';
import { setStored, signUp } from '../support/authFlow.js';

const setup = async () => { const t = makeTestApp(); const a = await makeActors(t); return { t, a }; };
const ID = { buyer: '1', op: '2', op2: '3', unverified: '4', admin: '5' } as const;
const id = (k: keyof typeof ID) => ID[k].padStart(24, '0');

describe('GET /api/admin/users', () => {
  it('admin only: anonymous 401, buyer/operator 403', async () => {
    const { t, a } = await setup();
    expect((await request(t.app).get('/api/admin/users')).status).toBe(401);
    expect((await request(t.app).get('/api/admin/users').set(bearer(a.buyer))).status).toBe(403);
    expect((await request(t.app).get('/api/admin/users').set(bearer(a.op))).status).toBe(403);
    expect((await request(t.app).get('/api/admin/users').set('Authorization', 'Bearer garbage')).status).toBe(401);
  });
  it('lists all accounts with pagination and contract fields only (no secrets)', async () => {
    const { t, a } = await setup();
    const res = await request(t.app).get('/api/admin/users?limit=2').set(bearer(a.admin));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, total: 5, page: 1, limit: 2, totalPages: 3 });
    expect(res.body.users).toHaveLength(2);
    const keys = Object.keys(res.body.users[0]).sort();
    expect(keys).toEqual(['createdAt', 'district', 'email', 'farmName', 'id', 'image', 'isVerified', 'name', 'role'].sort());
    expect(JSON.stringify(res.body)).not.toMatch(/password|token|secret|hash/i);
    const p3 = await request(t.app).get('/api/admin/users?limit=2&page=3').set(bearer(a.admin));
    expect(p3.body.users).toHaveLength(1);
  });
  it('defaults: limit 10; limit clamps to 50; invalid page/limit/role/search -> 400; arrays and bracket objects rejected or ignored', async () => {
    const { t, a } = await setup();
    const get = (q: string) => request(t.app).get(`/api/admin/users${q}`).set(bearer(a.admin));
    expect((await get('')).body.limit).toBe(10);
    expect((await get('?limit=999')).body.limit).toBe(50);
    for (const q of ['?page=0', '?limit=0', '?page=x', '?role=superadmin', '?role=user&role=admin', '?search=', '?search=' + 'x'.repeat(101)]) expect((await get(q)).status, q).toBe(400);
    const inj = await get('?role[$ne]=admin');
    expect(inj.status).toBe(200);
    expect(inj.body.total).toBe(5);
  });
  it('role filter and search (name or email, case-insensitive, regex characters literal)', async () => {
    const { t, a } = await setup();
    const get = (q: string) => request(t.app).get(`/api/admin/users${q}`).set(bearer(a.admin));
    expect((await get('?role=operator')).body.total).toBe(3);
    expect((await get('?role=admin')).body.total).toBe(1);
    expect((await get('?search=OPERATOR')).body.total).toBe(3);
    expect((await get('?search=buyer@example')).body.total).toBe(1);
    expect((await get('?search=.*')).body.total).toBe(0);
    expect((await get('?role=operator&search=two')).body.users[0].email).toBe('op2@example.com');
  });
  it('buildUserFilter escapes the search and never copies client keys', () => {
    expect(buildUserFilter({ role: 'user', search: 'a.b' })).toEqual({ role: 'user', $or: [{ name: { $regex: 'a\\.b', $options: 'i' } }, { email: { $regex: 'a\\.b', $options: 'i' } }] });
    expect(buildUserFilter({})).toEqual({});
  });
});

describe('GET /api/admin/users/:id', () => {
  it('returns details for admin; 403/401 for others; 404 unknown or malformed id', async () => {
    const { t, a } = await setup();
    const url = `/api/admin/users/${id('op')}`;
    const res = await request(t.app).get(url).set(bearer(a.admin));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: id('op'), email: 'op@example.com', role: 'operator', farmName: 'Green Farm', isVerified: true, phone: '01712345678' });
    expect(JSON.stringify(res.body)).not.toMatch(/password|token|secret|hash/i);
    expect((await request(t.app).get(url).set(bearer(a.buyer))).status).toBe(403);
    expect((await request(t.app).get(url).set(bearer(a.op))).status).toBe(403);
    expect((await request(t.app).get(url)).status).toBe(401);
    expect((await request(t.app).get(`/api/admin/users/${'f'.repeat(24)}`).set(bearer(a.admin))).status).toBe(404);
    expect((await request(t.app).get('/api/admin/users/not-an-id').set(bearer(a.admin))).status).toBe(404);
  });
});

describe('PATCH /api/admin/users/:id/verify', () => {
  const verify = (t: Awaited<ReturnType<typeof setup>>['t'], target: string, who: Record<string, string> | null, body: unknown) =>
    request(t.app).patch(`/api/admin/users/${target}/verify`).set(who ?? {}).send(body as object);

  it('admin verifies then unverifies an operator; the change is visible on the very next request (DB-read per request)', async () => {
    const { t, a } = await setup();
    const crop = (await request(t.app).post('/api/crops').set(bearer(a.admin)).send({ name: 'Mango', category: 'Fruit', image: 'https://i.example.com/m.jpg' })).body.crop;
    const body = { cropId: crop.id, title: 'Mango harvest lot', description: 'Sweet tree-ripened mangoes from our orchard.', image: 'https://i.example.com/m.jpg', district: 'Rajshahi', harvestDate: '2027-01-10', totalKg: 10, pricePerKg: 100, minOrderKg: 1, deliveryCharge: 50 };
    const create = () => request(t.app).post('/api/batches').set(bearer(a.unverified)).send(body);
    expect((await create()).status).toBe(403); // new operators are unverified by default
    const on = await verify(t, id('unverified'), bearer(a.admin), { isVerified: true });
    expect(on.status).toBe(200);
    expect(on.body.user).toMatchObject({ id: id('unverified'), role: 'operator', isVerified: true });
    expect((await create()).status).toBe(201); // same token, now allowed
    expect((await verify(t, id('unverified'), bearer(a.admin), { isVerified: false })).body.user.isVerified).toBe(false);
    expect((await create()).status).toBe(403);
    expect((await verify(t, id('unverified'), bearer(a.admin), { isVerified: false })).status).toBe(200); // idempotent
  });
  it('only admins: anonymous 401; buyer, operator (even verifying themselves) 403', async () => {
    const { t, a } = await setup();
    expect((await verify(t, id('unverified'), null, { isVerified: true })).status).toBe(401);
    expect((await verify(t, id('unverified'), bearer(a.buyer), { isVerified: true })).status).toBe(403);
    expect((await verify(t, id('unverified'), bearer(a.unverified), { isVerified: true })).status).toBe(403);
    expect((await verify(t, id('unverified'), bearer(a.op), { isVerified: true })).status).toBe(403);
    expect(t.db.users.find((u) => u.email === 'new@example.com')!.isVerified).toBe(false);
  });
  it('targets must be operators: users and admins (incl. self) -> 409 NOT_AN_OPERATOR, unchanged; unknown 404; malformed id 400', async () => {
    const { t, a } = await setup();
    for (const k of ['buyer', 'admin'] as const) {
      const res = await verify(t, id(k), bearer(a.admin), { isVerified: true });
      expect([res.status, res.body.error.code], k).toEqual([409, 'NOT_AN_OPERATOR']);
    }
    expect(t.db.users.find((u) => u.email === 'buyer@example.com')!.isVerified).toBe(false);
    expect((await verify(t, 'f'.repeat(24), bearer(a.admin), { isVerified: true })).status).toBe(404);
    expect((await verify(t, 'bad', bearer(a.admin), { isVerified: true })).status).toBe(400);
  });
  it('strict body: only {isVerified:boolean}; role/email/extra keys, strings and empty bodies -> 400 and nothing changes', async () => {
    const { t, a } = await setup();
    for (const body of [{}, { isVerified: 'true' }, { isVerified: 1 }, { isVerified: null }, { isVerified: true, role: 'admin' }, { isVerified: true, email: 'x@y.z' }, { role: 'admin' }, []]) {
      expect((await verify(t, id('unverified'), bearer(a.admin), body)).status, JSON.stringify(body)).toBe(400);
    }
    const row = t.db.users.find((u) => u.email === 'new@example.com')!;
    expect([row.role, row.isVerified]).toEqual(['operator', false]);
  });
  it('a newly registered operator is unverified and cannot self-verify via /users/me or sign-up', async () => {
    const { t, a } = await setup();
    const s = await signUp(t, { email: 'fresh@example.com', name: 'Fresh Op', role: 'operator', farmName: 'Fresh Farm' });
    expect(t.db.users.find((u) => u.email === 'fresh@example.com')!.isVerified).toBe(false);
    expect((await request(t.app).patch('/api/users/me').set(bearer(s)).send({ isVerified: true })).status).toBe(400);
    expect((await request(t.app).patch('/api/users/me').set(bearer(s)).send({ role: 'admin' })).status).toBe(400);
    setStored(t, 'fresh@example.com', {});
    void a;
  });
  it('an unverified operator keeps non-create/update actions (I-2): can read own batches', async () => {
    const { t, a } = await setup();
    expect((await request(t.app).get('/api/operator/batches').set(bearer(a.unverified))).status).toBe(200);
  });
});
