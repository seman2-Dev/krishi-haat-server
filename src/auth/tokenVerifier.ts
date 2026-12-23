import { createLocalJWKSet, errors, jwtVerify, type JSONWebKeySet } from 'jose';

export interface VerifiedToken {
  id: string;
  email: string;
}
export type GetJwks = () => Promise<JSONWebKeySet>;

/** Asymmetric algorithms only: rules out `none` and HS*-with-public-key confusion. */
export const ALLOWED_ALGORITHMS = ['EdDSA', 'ES256', 'RS256'];

/**
 * Verifies BetterAuth-issued JWTs against the server's own JWKS (in-process, no network hop).
 * Checks signature, algorithm allow-list, issuer, audience and expiry. The JWKS is cached and re-fetched once on an unknown `kid` (key rotation).
 */
export function createTokenVerifier(opts: { getJwks: GetJwks; issuer: string; audience: string; refreshMinMs?: number }) {
  let keySet: ReturnType<typeof createLocalJWKSet> | null = null;
  let fetchedAt = 0;
  const refreshMinMs = opts.refreshMinMs ?? 10_000;

  async function load(force = false) {
    if (!keySet || force) {
      keySet = createLocalJWKSet(await opts.getJwks());
      fetchedAt = Date.now();
    }
    return keySet;
  }

  async function verifyOnce(token: string, force: boolean) {
    return jwtVerify(token, await load(force), {
      issuer: opts.issuer,
      audience: opts.audience,
      algorithms: ALLOWED_ALGORITHMS,
      requiredClaims: ['sub', 'exp', 'iat'],
    });
  }

  return {
    /** Returns the identity or throws (caller maps any throw to 401). */
    async verify(token: string): Promise<VerifiedToken> {
      let result;
      try {
        result = await verifyOnce(token, false);
      } catch (err) {
        const canRefresh = err instanceof errors.JWKSNoMatchingKey && Date.now() - fetchedAt >= refreshMinMs;
        if (!canRefresh) throw err;
        result = await verifyOnce(token, true);
      }
      const { sub, email } = result.payload;
      if (typeof sub !== 'string' || !sub || typeof email !== 'string' || !email) throw new Error('Token is missing required claims');
      return { id: sub, email: email.toLowerCase() };
    },
  };
}
export type TokenVerifier = ReturnType<typeof createTokenVerifier>;
