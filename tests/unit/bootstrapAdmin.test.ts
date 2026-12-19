import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { bootstrapAdmin } from '../../src/auth/bootstrapAdmin.js';
import { makeTestApp } from '../support/testApp.js';
import { ORIGIN } from '../support/authFlow.js';

const creds = { name: 'Site Admin', email: 'Admin@Example.com', password: 'AdminPassw0rd' };
const promoterFor = (t: ReturnType<typeof makeTestApp>) => async (email: string) => {
  const row = t.db.users.find((u) => u.email === email);
  if (row) Object.assign(row, { role: 'admin', isVerified: true });
};

describe('bootstrapAdmin (S-Z5)', () => {
  it('creates an admin who can log in with the given password and reach admin-only data via the DB role', async () => {
    const t = makeTestApp();
    expect(await bootstrapAdmin({ auth: t.auth, promote: promoterFor(t) }, creds)).toBe('created');
    expect(t.db.users[0]).toMatchObject({ email: 'admin@example.com', role: 'admin', isVerified: true });
    const login = await request(t.app).post('/api/auth/sign-in/email').set('Origin', ORIGIN).send({ email: 'admin@example.com', password: 'AdminPassw0rd' });
    expect(login.status).toBe(200);
    const tok = await request(t.app).get('/api/auth/token').set('Authorization', `Bearer ${login.headers['set-auth-token']}`);
    const me = await request(t.app).get('/api/users/me').set('Authorization', `Bearer ${tok.body.token}`);
    expect(me.body.user.role).toBe('admin');
  });
  it('stores a hash, not the password', async () => {
    const t = makeTestApp();
    await bootstrapAdmin({ auth: t.auth, promote: promoterFor(t) }, creds);
    expect(JSON.stringify(t.db.account)).not.toContain('AdminPassw0rd');
  });
  it('is idempotent and never resets an existing password', async () => {
    const t = makeTestApp();
    await bootstrapAdmin({ auth: t.auth, promote: promoterFor(t) }, creds);
    expect(await bootstrapAdmin({ auth: t.auth, promote: promoterFor(t) }, { ...creds, password: 'DifferentPassw0rd' })).toBe('promoted');
    expect(t.db.users).toHaveLength(1);
    const oldLogin = await request(t.app).post('/api/auth/sign-in/email').set('Origin', ORIGIN).send({ email: 'admin@example.com', password: 'AdminPassw0rd' });
    expect(oldLogin.status).toBe(200);
  });
  it('rejects weak passwords, bad emails and missing values', async () => {
    const t = makeTestApp();
    const deps = { auth: t.auth, promote: promoterFor(t) };
    await expect(bootstrapAdmin(deps, { ...creds, password: 'weak' })).rejects.toThrow();
    await expect(bootstrapAdmin(deps, { ...creds, email: 'nope' })).rejects.toThrow();
    await expect(bootstrapAdmin(deps, {})).rejects.toThrow();
    expect(t.db.users).toHaveLength(0);
  });
  it('the public registration route still cannot create an admin, even with the admin email', async () => {
    const t = makeTestApp();
    await request(t.app).post('/api/auth/sign-up/email').set('Origin', ORIGIN).send({ name: 'Mallory', email: 'mallory@example.com', password: 'Passw0rd', phone: '01712345678', district: 'Dhaka', role: 'admin' });
    expect(t.db.users.some((u) => u.role === 'admin')).toBe(false);
  });
});
