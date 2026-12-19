import { SignJWT, exportJWK, generateKeyPair, type JSONWebKeySet, type JWK } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTokenVerifier } from '../../src/auth/tokenVerifier.js';

const ISS = 'https://api.example.com';
const AUD = 'krishihaat-api';

async function makeKey(kid: string) {
  const { publicKey, privateKey } = await generateKeyPair('EdDSA', { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), kid, alg: 'EdDSA', use: 'sig' } as JWK;
  return { privateKey, jwk, kid };
}
const sign = (key: Awaited<ReturnType<typeof makeKey>>, o: { iss?: string; aud?: string; exp?: string | number; sub?: string | null; email?: string | null; alg?: string } = {}) => {
  const jwt = new SignJWT({ ...(o.email === null ? {} : { email: o.email ?? 'a@e.com' }) })
    .setProtectedHeader({ alg: (o.alg ?? 'EdDSA') as 'EdDSA', kid: key.kid })
    .setIssuedAt()
    .setIssuer(o.iss ?? ISS)
    .setAudience(o.aud ?? AUD)
    .setExpirationTime(o.exp ?? '10m');
  if (o.sub !== null) jwt.setSubject(o.sub ?? 'user-1');
  return jwt.sign(key.privateKey);
};

let k1: Awaited<ReturnType<typeof makeKey>>;
let k2: Awaited<ReturnType<typeof makeKey>>;
beforeAll(async () => {
  k1 = await makeKey('k1');
  k2 = await makeKey('k2');
});
const verifierFor = (keys: () => JWK[], refreshMinMs = 0) =>
  createTokenVerifier({ getJwks: async () => ({ keys: keys() }) as JSONWebKeySet, issuer: ISS, audience: AUD, refreshMinMs });

describe('createTokenVerifier (real jose, local JWKS) — S-A2', () => {
  it('accepts a valid token and lower-cases the email', async () => {
    const v = verifierFor(() => [k1.jwk]);
    expect(await v.verify(await sign(k1, { email: 'A@E.com', sub: 'u9' }))).toEqual({ id: 'u9', email: 'a@e.com' });
  });
  it('rejects an expired token', async () => {
    const v = verifierFor(() => [k1.jwk]);
    await expect(v.verify(await sign(k1, { exp: Math.floor(Date.now() / 1000) - 60 }))).rejects.toThrow();
  });
  it('rejects a tampered payload', async () => {
    const v = verifierFor(() => [k1.jwk]);
    const [h, , s] = (await sign(k1)).split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'admin', email: 'admin@e.com', iss: ISS, aud: AUD, iat: 1, exp: 9999999999 })).toString('base64url');
    await expect(v.verify(`${h}.${forged}.${s}`)).rejects.toThrow();
  });
  it('rejects wrong issuer and wrong audience', async () => {
    const v = verifierFor(() => [k1.jwk]);
    await expect(v.verify(await sign(k1, { iss: 'https://evil.example.com' }))).rejects.toThrow();
    await expect(v.verify(await sign(k1, { aud: 'other-api' }))).rejects.toThrow();
  });
  it('rejects a token signed by an unknown key', async () => {
    const v = verifierFor(() => [k1.jwk], 0);
    const rogue = await makeKey('k1'); // same kid, different key
    await expect(v.verify(await sign(rogue))).rejects.toThrow();
  });
  it('rejects alg=none (unsigned) tokens', async () => {
    const v = verifierFor(() => [k1.jwk]);
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 'u', email: 'a@e.com', iss: ISS, aud: AUD, iat: now, exp: now + 600 })}.`;
    await expect(v.verify(none)).rejects.toThrow();
  });
  it('rejects HS256 tokens (key-confusion attempt using the public key as an HMAC secret)', async () => {
    const v = verifierFor(() => [k1.jwk]);
    const secret = new TextEncoder().encode(JSON.stringify(k1.jwk));
    const hs = await new SignJWT({ email: 'a@e.com' }).setProtectedHeader({ alg: 'HS256', kid: 'k1' }).setSubject('u').setIssuer(ISS).setAudience(AUD).setIssuedAt().setExpirationTime('10m').sign(secret);
    await expect(v.verify(hs)).rejects.toThrow();
  });
  it('rejects tokens missing sub or email, and garbage', async () => {
    const v = verifierFor(() => [k1.jwk]);
    await expect(v.verify(await sign(k1, { sub: null }))).rejects.toThrow();
    await expect(v.verify(await sign(k1, { email: null }))).rejects.toThrow();
    await expect(v.verify('not.a.jwt')).rejects.toThrow();
    await expect(v.verify('')).rejects.toThrow();
  });
  it('re-fetches the JWKS once on an unknown kid (key rotation)', async () => {
    let published: JWK[] = [k1.jwk];
    let fetches = 0;
    const v = createTokenVerifier({ getJwks: async () => (fetches++, { keys: published }) as JSONWebKeySet, issuer: ISS, audience: AUD, refreshMinMs: 0 });
    await v.verify(await sign(k1));
    published = [k1.jwk, k2.jwk];
    await expect(v.verify(await sign(k2))).resolves.toMatchObject({ id: 'user-1' });
    expect(fetches).toBe(2);
  });
  it('does not hammer the JWKS source for repeated unknown kids (rate-limited refresh)', async () => {
    let fetches = 0;
    const v = createTokenVerifier({ getJwks: async () => (fetches++, { keys: [k1.jwk] }) as JSONWebKeySet, issuer: ISS, audience: AUD, refreshMinMs: 60_000 });
    await v.verify(await sign(k1));
    for (let i = 0; i < 5; i++) await expect(v.verify(await sign(k2))).rejects.toThrow();
    expect(fetches).toBe(1);
  });
});
