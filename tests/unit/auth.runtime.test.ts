import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { makeTestApp } from '../support/testApp.js';
import { ORIGIN, decodePayload, getJwt, signUp, validSignUp } from '../support/authFlow.js';

/**
 * RUNTIME tests of the real BetterAuth instance (hooks, jwt, bearer, cookies, origin check) running on BetterAuth's
 * IN-MEMORY adapter. Evidence level: LOCAL runtime — NOT the MongoDB adapter (see tests/integration/auth.mongo...).
 */
const post = (t: ReturnType<typeof makeTestApp>, path: string, body: unknown, origin: string | null = ORIGIN) => {
  const r = request(t.app).post(path);
  if (origin) r.set('Origin', origin);
  return r.send(body as object);
};

describe('registration and role hardening (S-Z2, S-Z4, S-Z5)', () => {
  it('registers a buyer with defaults: role user, isVerified false, email lower-cased', async () => {
    const t = makeTestApp();
    const res = await post(t, '/api/auth/sign-up/email', validSignUp({ email: 'Rahim@Example.COM' }));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'rahim@example.com', role: 'user', isVerified: false, phone: '01712345678', district: 'Dhaka' });
    expect(res.headers['set-auth-token']).toBeTruthy();
  });
  it('registers an operator (needs farmName) as UNVERIFIED', async () => {
    const t = makeTestApp();
    const res = await post(t, '/api/auth/sign-up/email', validSignUp({ role: 'operator', farmName: 'Green Farm' }));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ role: 'operator', isVerified: false, farmName: 'Green Farm' });
  });
  it('rejects an operator without farmName', async () => {
    const t = makeTestApp();
    const res = await post(t, '/api/auth/sign-up/email', validSignUp({ role: 'operator' }));
    expect(res.status).toBe(400);
    expect(t.db.users).toHaveLength(0);
  });
  it('ESCALATION: role "admin" at sign-up is saved as "user"', async () => {
    const t = makeTestApp();
    const res = await post(t, '/api/auth/sign-up/email', validSignUp({ role: 'admin' }));
    expect(res.status).toBe(200);
    expect(t.db.users[0]).toMatchObject({ role: 'user', isVerified: false });
  });
  it('ESCALATION: any unknown role value / non-string role becomes "user"', async () => {
    for (const [i, role] of ['superuser', 'ADMIN', 1, true, ['admin'], { a: 1 }].entries()) {
      const t = makeTestApp();
      const res = await post(t, '/api/auth/sign-up/email', validSignUp({ email: `x${i}@example.com`, role }));
      expect([200, 400]).toContain(res.status);
      if (res.status === 200) expect(t.db.users[0]?.role).toBe('user');
    }
  });
  it('ESCALATION: isVerified:true in the body is ignored (stored false)', async () => {
    const t = makeTestApp();
    await post(t, '/api/auth/sign-up/email', validSignUp({ role: 'operator', farmName: 'F Farm', isVerified: true }));
    expect(t.db.users[0]?.isVerified).toBe(false);
  });
  it('ESCALATION: a non-email-signup create path (e.g. social) can never produce operator/admin', async () => {
    const t = makeTestApp();
    const ctx = await t.auth.$context;
    const createUser = ctx.internalAdapter.createUser as unknown as (u: Record<string, unknown>) => Promise<Record<string, unknown>>;
    const created = await createUser({ name: 'G User', email: 'g@example.com', emailVerified: true, role: 'admin', isVerified: true });
    expect(created).toMatchObject({ role: 'user', isVerified: false });
  });
  it('registration can never produce an admin by any role spelling', async () => {
    const t = makeTestApp();
    for (const role of ['admin', 'Admin', ' admin', 'administrator']) {
      await post(t, '/api/auth/sign-up/email', validSignUp({ email: `${role.trim().toLowerCase()}@example.com`, role }));
    }
    expect(t.db.users.every((u) => u.role !== 'admin')).toBe(true);
  });
});

describe('sign-up validation (S-A1)', () => {
  const bad: Array<[string, Record<string, unknown>]> = [
    ['password too short', { password: 'Ab1' }],
    ['password without uppercase', { password: 'password1' }],
    ['password without lowercase', { password: 'PASSWORD1' }],
    ['invalid phone', { phone: '12345' }],
    ['district not in the 64', { district: 'Atlantis' }],
    ['missing phone', { phone: undefined }],
    ['missing district', { district: undefined }],
    ['invalid email', { email: 'not-an-email' }],
    ['short name', { name: 'A' }],
  ];
  for (const [label, over] of bad) {
    it(`rejects ${label}`, async () => {
      const t = makeTestApp();
      const res = await post(t, '/api/auth/sign-up/email', validSignUp(over));
      expect(res.status).toBe(400);
      expect(t.db.users).toHaveLength(0);
    });
  }
  it('rejects a duplicate email', async () => {
    const t = makeTestApp();
    await signUp(t);
    const res = await post(t, '/api/auth/sign-up/email', validSignUp({ email: 'RAHIM@example.com' }));
    expect(res.status).not.toBe(200);
    expect(t.db.users).toHaveLength(1);
  });
  it('normalises a spaced phone number', async () => {
    const t = makeTestApp();
    const res = await post(t, '/api/auth/sign-up/email', validSignUp({ phone: '01712 345678' }));
    // BetterAuth stores the original input; we assert validation accepts it (storage normalisation is done in the profile service).
    expect(res.status).toBe(200);
  });
});

describe('sign-in (no user enumeration)', () => {
  it('signs in with correct credentials', async () => {
    const t = makeTestApp();
    await signUp(t);
    const res = await post(t, '/api/auth/sign-in/email', { email: 'rahim@example.com', password: 'Passw0rd' });
    expect(res.status).toBe(200);
    expect(res.headers['set-auth-token']).toBeTruthy();
  });
  it('returns 401 for a wrong password and for an unknown email, with the same message', async () => {
    const t = makeTestApp();
    await signUp(t);
    const wrong = await post(t, '/api/auth/sign-in/email', { email: 'rahim@example.com', password: 'WrongPass1' });
    const unknown = await post(t, '/api/auth/sign-in/email', { email: 'nobody@example.com', password: 'WrongPass1' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.message).toBe(unknown.body.message);
  });
  it('stores passwords hashed, never in clear text', async () => {
    const t = makeTestApp();
    await signUp(t);
    const stored = JSON.stringify(t.db.account);
    expect(stored).not.toContain('Passw0rd');
    expect(t.db.account[0]?.password).toBeTypeOf('string');
  });
});

describe('JWT issuance (jwt + bearer plugins)', () => {
  it('issues an EdDSA JWT with only sub/email/iss/aud/iat/exp — NO role claim', async () => {
    const t = makeTestApp();
    const s = await signUp(t, { role: 'operator', farmName: 'Green Farm' });
    const payload = decodePayload(s.jwt);
    expect(Object.keys(payload).sort()).toEqual(['aud', 'email', 'exp', 'iat', 'iss', 'sub']);
    expect(payload).toMatchObject({ sub: s.userId, email: 'rahim@example.com', aud: 'krishihaat-api', iss: 'http://localhost:5000' });
    expect(payload.exp - payload.iat).toBe(900); // 15 minutes
    expect(JSON.parse(Buffer.from(s.jwt.split('.')[0] as string, 'base64url').toString()).alg).toBe('EdDSA');
  });
  it('requires a session to mint a token', async () => {
    const t = makeTestApp();
    expect((await request(t.app).get('/api/auth/token')).status).toBe(401);
    expect((await request(t.app).get('/api/auth/token').set('Authorization', 'Bearer garbage')).status).toBe(401);
  });
  it('mints a token from the session COOKIE too (cookie path used through the client rewrite)', async () => {
    const t = makeTestApp();
    const s = await signUp(t);
    const res = await request(t.app).get('/api/auth/token').set('Cookie', s.cookie);
    expect(res.status).toBe(200);
    expect(res.body.token.split('.')).toHaveLength(3);
  });
  it('publishes the JWKS with a public key only (no private material)', async () => {
    const t = makeTestApp();
    await signUp(t);
    const res = await request(t.app).get('/api/auth/jwks');
    expect(res.status).toBe(200);
    expect(res.body.keys[0]).toMatchObject({ kty: 'OKP', crv: 'Ed25519' });
    expect(res.body.keys[0].d).toBeUndefined();
  });
  it('get-session works with the bearer session token and sign-out invalidates it', async () => {
    const t = makeTestApp();
    const s = await signUp(t);
    const before = await request(t.app).get('/api/auth/get-session').set('Authorization', `Bearer ${s.sessionToken}`);
    expect(before.body?.user?.email).toBe('rahim@example.com');
    const out = await request(t.app).post('/api/auth/sign-out').set('Origin', ORIGIN).set('Authorization', `Bearer ${s.sessionToken}`).send({});
    expect(out.status).toBe(200);
    const after = await request(t.app).get('/api/auth/get-session').set('Authorization', `Bearer ${s.sessionToken}`);
    expect(after.body?.user ?? null).toBeNull();
    expect((await request(t.app).get('/api/auth/token').set('Authorization', `Bearer ${s.sessionToken}`)).status).toBe(401);
  });
});

describe('disabled endpoints (anti-escalation)', () => {
  it('update-user and change-email return 404 even for a logged-in user', async () => {
    const t = makeTestApp();
    const s = await signUp(t);
    const h = { Authorization: `Bearer ${s.sessionToken}` };
    for (const [path, body] of [['/api/auth/update-user', { role: 'admin', isVerified: true, name: 'X' }], ['/api/auth/change-email', { newEmail: 'evil@example.com' }], ['/api/auth/delete-user', {}]] as const) {
      const res = await request(t.app).post(path).set('Origin', ORIGIN).set(h).send(body);
      expect(res.status, path).toBe(404);
    }
    expect(t.db.users[0]).toMatchObject({ role: 'user', isVerified: false, email: 'rahim@example.com', name: 'Rahim Uddin' });
  });
  it('change-password enforces the password policy', async () => {
    const t = makeTestApp();
    const s = await signUp(t);
    const weak = await request(t.app).post('/api/auth/change-password').set('Origin', ORIGIN).set('Authorization', `Bearer ${s.sessionToken}`).send({ currentPassword: 'Passw0rd', newPassword: 'weakpass' });
    expect(weak.status).toBe(400);
    const ok = await request(t.app).post('/api/auth/change-password').set('Origin', ORIGIN).set('Authorization', `Bearer ${s.sessionToken}`).send({ currentPassword: 'Passw0rd', newPassword: 'NewPassw0rd' });
    expect(ok.status).toBe(200);
  });
});

describe('cookie behaviour (S-A5)', () => {
  it('development: HttpOnly, SameSite=Lax, Path=/, not Secure over http', async () => {
    const t = makeTestApp();
    const res = await post(t, '/api/auth/sign-up/email', validSignUp());
    const c = String(res.headers['set-cookie']?.[0]);
    expect(c).toMatch(/better-auth\.session_token=/);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Lax/i);
    expect(c).toMatch(/Path=\//);
    expect(c).not.toMatch(/Secure/i);
  });
  it('production: Secure + __Secure- prefix + HttpOnly + SameSite=Lax', async () => {
    const t = makeTestApp({
      NODE_ENV: 'production', SERVER_PUBLIC_URL: 'https://api.example.com', CLIENT_URL: 'https://app.example.com',
      CORS_ORIGINS: 'https://app.example.com', BETTER_AUTH_URL: 'https://app.example.com',
    });
    const res = await request(t.app).post('/api/auth/sign-up/email').set('Origin', 'https://app.example.com').send(validSignUp());
    expect(res.status).toBe(200);
    const c = String(res.headers['set-cookie']?.[0]);
    expect(c).toMatch(/__Secure-better-auth\.session_token=/);
    expect(c).toMatch(/Secure/);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Lax/i);
  });
  it('a cookie issued for one session works on /get-session (cookie round-trip)', async () => {
    const t = makeTestApp();
    const s = await signUp(t);
    const res = await request(t.app).get('/api/auth/get-session').set('Cookie', s.cookie);
    expect(res.body.user.email).toBe('rahim@example.com');
  });
});

describe('origin protection (trustedOrigins = CORS allow-list)', () => {
  // BetterAuth's CSRF origin check applies to requests that carry session cookies (a cookie-less request cannot be a CSRF attack).
  it('rejects a cookie-authenticated state-changing call from an untrusted Origin and keeps the session', async () => {
    const t = makeTestApp();
    const s = await signUp(t);
    const evil = await request(t.app).post('/api/auth/sign-out').set('Origin', 'https://evil.example.com').set('Cookie', s.cookie).send({});
    expect(evil.status).toBe(403);
    const still = await request(t.app).get('/api/auth/get-session').set('Cookie', s.cookie);
    expect(still.body.user.email).toBe('rahim@example.com');
  });
  it('accepts the same call from the configured client origin', async () => {
    const t = makeTestApp();
    const s = await signUp(t);
    const ok = await request(t.app).post('/api/auth/sign-out').set('Origin', ORIGIN).set('Cookie', s.cookie).send({});
    expect(ok.status).toBe(200);
  });
});

describe('rate limiting on /api/auth (S-A6)', () => {
  it('returns 429 RATE_LIMITED after the limit', async () => {
    const t = makeTestApp({}, { auth: 3 });
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await post(t, '/api/auth/sign-in/email', { email: 'a@example.com', password: 'Wrong1pass' })).status);
    expect(codes.slice(0, 3).every((c) => c !== 429)).toBe(true);
    expect(codes.slice(3)).toEqual([429, 429]);
    const last = await post(t, '/api/auth/sign-in/email', { email: 'a@example.com', password: 'Wrong1pass' });
    expect(last.body.error.code).toBe('RATE_LIMITED');
  });
  it('does not rate-limit /api/health under the auth limit', async () => {
    const t = makeTestApp({}, { auth: 1 });
    for (let i = 0; i < 4; i++) expect((await request(t.app).get('/api/health')).status).toBe(200);
  });
});

it('getJwt helper sanity: a second token for the same session is valid and differs by iat/exp only', async () => {
  const t = makeTestApp();
  const s = await signUp(t);
  const j2 = await getJwt(t, s.sessionToken);
  expect(decodePayload(j2).sub).toBe(decodePayload(s.jwt).sub);
});
