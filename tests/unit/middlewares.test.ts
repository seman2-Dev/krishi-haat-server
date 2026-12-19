import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { JWT_AUDIENCE, authIssuer } from '../../src/auth/auth.js';
import { createTokenVerifier } from '../../src/auth/tokenVerifier.js';
import { createAuthMiddlewares } from '../../src/middlewares/auth.js';
import { createErrorHandler } from '../../src/middlewares/errorHandler.js';
import { createLogger } from '../../src/utils/logger.js';
import { makeTestApp } from '../support/testApp.js';
import { signUp, setStored, type Session } from '../support/authFlow.js';

/** Real BetterAuth-issued tokens + the real middlewares, on probe routes. Role matrix for Challenge 2 (S-Z1, S-A4). */
function harness() {
  const t = makeTestApp();
  const verifier = createTokenVerifier({ getJwks: async () => (await t.auth.api.getJwks()) as never, issuer: authIssuer(t.env), audience: JWT_AUDIENCE });
  const mw = createAuthMiddlewares({ verifier, users: t.users });
  const app = express();
  const ok = (_q: express.Request, r: express.Response) => r.json({ ok: true });
  app.get('/p/token', mw.verifyToken, ok);
  app.get('/p/user', mw.verifyToken, mw.verifyUser, ok);
  app.get('/p/operator', mw.verifyToken, mw.verifyOperator(), ok);
  app.get('/p/operator-verified', mw.verifyToken, mw.verifyOperator({ requireVerified: true }), ok);
  app.get('/p/admin', mw.verifyToken, mw.verifyAdmin, ok);
  app.get('/p/whoami', mw.verifyToken, mw.verifyAccount, (q, r) => r.json({ user: q.user, role: q.account?.role }));
  app.use(createErrorHandler(createLogger('silent'), false));
  return { t, app };
}

async function actors(h: ReturnType<typeof harness>) {
  const buyer = await signUp(h.t, { email: 'buyer@example.com' });
  const operator = await signUp(h.t, { email: 'op@example.com', role: 'operator', farmName: 'Green Farm' });
  const verifiedOp = await signUp(h.t, { email: 'vop@example.com', role: 'operator', farmName: 'Verified Farm' });
  setStored(h.t, 'vop@example.com', { isVerified: true });
  const admin = await signUp(h.t, { email: 'admin@example.com' });
  setStored(h.t, 'admin@example.com', { role: 'admin', isVerified: true }); // the way bootstrap-admin does it
  return { buyer, operator, verifiedOp, admin };
}
const get = (h: ReturnType<typeof harness>, path: string, s?: Session | string) =>
  request(h.app).get(path).set(s ? { Authorization: `Bearer ${typeof s === 'string' ? s : s.jwt}` } : {});

describe('verifyToken (401)', () => {
  it('missing / malformed / wrong-scheme header -> 401 UNAUTHORIZED', async () => {
    const h = harness();
    for (const header of [undefined, '', 'Bearer', 'Bearer ', 'Basic abc', 'Token abc', 'Bearer a b']) {
      const r = request(h.app).get('/p/token');
      if (header !== undefined) r.set('Authorization', header);
      const res = await r;
      expect(res.status, String(header)).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }
  });
  it('garbage token -> 401; a SESSION token is not a JWT -> 401', async () => {
    const h = harness();
    const a = await actors(h);
    expect((await get(h, '/p/token', 'garbage')).status).toBe(401);
    expect((await get(h, '/p/token', a.buyer.sessionToken)).status).toBe(401);
  });
  it('valid real token -> 200 and identity comes from the token', async () => {
    const h = harness();
    const a = await actors(h);
    const res = await get(h, '/p/whoami', a.buyer);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'buyer@example.com', id: a.buyer.userId });
  });
  it('a body/query/header "email" or "role" cannot override identity', async () => {
    const h = harness();
    const a = await actors(h);
    const res = await request(h.app).get('/p/whoami?email=admin@example.com&role=admin').set({ Authorization: `Bearer ${a.buyer.jwt}`, 'X-User-Email': 'admin@example.com' });
    expect(res.body).toMatchObject({ user: { email: 'buyer@example.com' }, role: 'user' });
  });
});

describe('role matrix: every probe x {anonymous, user, operator, unverified operator, admin}', () => {
  const expectations: Record<string, Record<string, number>> = {
    '/p/token': { anon: 401, buyer: 200, operator: 200, verifiedOp: 200, admin: 200 },
    '/p/user': { anon: 401, buyer: 200, operator: 403, verifiedOp: 403, admin: 403 },
    '/p/operator': { anon: 401, buyer: 403, operator: 200, verifiedOp: 200, admin: 403 },
    '/p/operator-verified': { anon: 401, buyer: 403, operator: 403, verifiedOp: 200, admin: 403 },
    '/p/admin': { anon: 401, buyer: 403, operator: 403, verifiedOp: 403, admin: 200 },
  };
  for (const [path, byActor] of Object.entries(expectations)) {
    it(path, async () => {
      const h = harness();
      const a = await actors(h);
      for (const [who, status] of Object.entries(byActor)) {
        const res = await get(h, path, who === 'anon' ? undefined : a[who as keyof typeof a]);
        expect(res.status, `${path} as ${who}`).toBe(status);
      }
    });
  }
  it('an UNVERIFIED operator gets OPERATOR_NOT_VERIFIED (not generic FORBIDDEN) on the verified-only probe', async () => {
    const h = harness();
    const a = await actors(h);
    const res = await get(h, '/p/operator-verified', a.operator);
    expect(res.body.error.code).toBe('OPERATOR_NOT_VERIFIED');
    expect((await get(h, '/p/user', a.operator)).body.error.code).toBe('FORBIDDEN');
  });
});

describe('role and verification are read from the DATABASE on every request (S-A4, I-2)', () => {
  it('demoting an admin applies to the very next call with the SAME token', async () => {
    const h = harness();
    const a = await actors(h);
    expect((await get(h, '/p/admin', a.admin)).status).toBe(200);
    setStored(h.t, 'admin@example.com', { role: 'user' });
    expect((await get(h, '/p/admin', a.admin)).status).toBe(403);
  });
  it('promoting a buyer to operator applies immediately (token has no role claim)', async () => {
    const h = harness();
    const a = await actors(h);
    expect((await get(h, '/p/operator', a.buyer)).status).toBe(403);
    setStored(h.t, 'buyer@example.com', { role: 'operator' });
    expect((await get(h, '/p/operator', a.buyer)).status).toBe(200);
  });
  it('verify -> un-verify an operator: verified-only probe flips, plain operator probe keeps working (I-2)', async () => {
    const h = harness();
    const a = await actors(h);
    expect((await get(h, '/p/operator-verified', a.verifiedOp)).status).toBe(200);
    setStored(h.t, 'vop@example.com', { isVerified: false });
    expect((await get(h, '/p/operator-verified', a.verifiedOp)).status).toBe(403);
    expect((await get(h, '/p/operator', a.verifiedOp)).status).toBe(200);
  });
  it('a valid token for a deleted account -> 401', async () => {
    const h = harness();
    const a = await actors(h);
    h.t.db.users.splice(h.t.db.users.findIndex((u) => u.email === 'buyer@example.com'), 1);
    expect((await get(h, '/p/user', a.buyer)).status).toBe(401);
  });
  it('an unknown/garbage stored role is treated as plain "user" (never elevated)', async () => {
    const h = harness();
    const a = await actors(h);
    setStored(h.t, 'buyer@example.com', { role: 'superadmin' });
    expect((await get(h, '/p/admin', a.buyer)).status).toBe(403);
    expect((await get(h, '/p/user', a.buyer)).status).toBe(200);
  });
});
