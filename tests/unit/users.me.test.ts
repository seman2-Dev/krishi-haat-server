import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { makeTestApp } from '../support/testApp.js';
import { setStored, signUp } from '../support/authFlow.js';

const auth = (jwt: string) => ({ Authorization: `Bearer ${jwt}` });

describe('GET /api/users/me', () => {
  it('401 without a token', async () => {
    const t = makeTestApp();
    expect((await request(t.app).get('/api/users/me')).status).toBe(401);
  });
  it('returns the caller profile with role from the DB and no secrets', async () => {
    const t = makeTestApp();
    const s = await signUp(t, { role: 'operator', farmName: 'Green Farm' });
    const res = await request(t.app).get('/api/users/me').set(auth(s.jwt));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'rahim@example.com', role: 'operator', isVerified: false, farmName: 'Green Farm', district: 'Dhaka' });
    expect(JSON.stringify(res.body)).not.toMatch(/password|token|secret/i);
  });
  it('reflects an admin verification immediately', async () => {
    const t = makeTestApp();
    const s = await signUp(t, { role: 'operator', farmName: 'Green Farm' });
    setStored(t, 'rahim@example.com', { isVerified: true });
    expect((await request(t.app).get('/api/users/me').set(auth(s.jwt))).body.user.isVerified).toBe(true);
  });
});

describe('PATCH /api/users/me (field whitelist — S-Z2)', () => {
  it('updates allowed fields', async () => {
    const t = makeTestApp();
    const s = await signUp(t);
    const res = await request(t.app).patch('/api/users/me').set(auth(s.jwt)).send({ name: 'Rahim Khan', phone: '01898765432', district: 'Sylhet', address: 'House 5, Road 9', image: 'https://example.com/a.jpg' });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ name: 'Rahim Khan', phone: '01898765432', district: 'Sylhet', address: 'House 5, Road 9', image: 'https://example.com/a.jpg' });
  });
  it('ESCALATION: role / isVerified / email / id / createdAt in the body -> 400 and nothing changes', async () => {
    const t = makeTestApp();
    const s = await signUp(t);
    for (const body of [{ role: 'admin' }, { isVerified: true }, { email: 'evil@example.com' }, { id: 'x' }, { _id: 'x' }, { createdAt: '2020-01-01' }, { name: 'Ok Name', role: 'operator' }]) {
      const res = await request(t.app).patch('/api/users/me').set(auth(s.jwt)).send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(t.db.users[0]).toMatchObject({ role: 'user', isVerified: false, email: 'rahim@example.com', name: 'Rahim Uddin' });
  });
  it('validates phone, district, https image and name length', async () => {
    const t = makeTestApp();
    const s = await signUp(t);
    for (const body of [{ phone: '123' }, { district: 'Atlantis' }, { image: 'http://example.com/a.jpg' }, { image: 'javascript:alert(1)' }, { name: 'A' }, { address: 'x'.repeat(301) }]) {
      expect((await request(t.app).patch('/api/users/me').set(auth(s.jwt)).send(body)).status, JSON.stringify(body)).toBe(400);
    }
  });
  it('farmName: allowed for operators, 400 for buyers', async () => {
    const t = makeTestApp();
    const buyer = await signUp(t, { email: 'b@example.com' });
    const op = await signUp(t, { email: 'o@example.com', role: 'operator', farmName: 'Old Farm' });
    expect((await request(t.app).patch('/api/users/me').set(auth(buyer.jwt)).send({ farmName: 'My Farm' })).status).toBe(400);
    const res = await request(t.app).patch('/api/users/me').set(auth(op.jwt)).send({ farmName: 'New Farm' });
    expect(res.status).toBe(200);
    expect(res.body.user.farmName).toBe('New Farm');
  });
  it('only ever edits the caller (identity from the token, never the body)', async () => {
    const t = makeTestApp();
    await signUp(t, { email: 'victim@example.com' });
    const attacker = await signUp(t, { email: 'attacker@example.com' });
    await request(t.app).patch('/api/users/me').set(auth(attacker.jwt)).send({ name: 'Attacker Name' });
    expect(t.db.users.find((u) => u.email === 'victim@example.com')?.name).toBe('Rahim Uddin');
    expect(t.db.users.find((u) => u.email === 'attacker@example.com')?.name).toBe('Attacker Name');
  });
  it('401 without a token; malformed JSON -> 400', async () => {
    const t = makeTestApp();
    const s = await signUp(t);
    expect((await request(t.app).patch('/api/users/me').send({ name: 'Zed Name' })).status).toBe(401);
    expect((await request(t.app).patch('/api/users/me').set(auth(s.jwt)).set('Content-Type', 'application/json').send('{bad')).status).toBe(400);
  });
});
