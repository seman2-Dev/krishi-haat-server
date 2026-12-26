import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from '../../src/utils/logger.js';

describe('logger redaction', () => {
  it('never writes Authorization, Cookie, Stripe-Signature or Set-Cookie values', () => {
    let out = '';
    const sink = new Writable({ write(c, _e, cb) { out += c.toString(); cb(); } });
    createLogger('info', sink).info({ req: { headers: { authorization: 'Bearer SECRET-JWT', cookie: 'session=SECRET-COOKIE', 'stripe-signature': 't=SECRET-SIGNATURE' } }, res: { headers: { 'set-cookie': ['session=SECRET-SET'] } } }, 'x');
    expect(out).not.toMatch(/SECRET/);
    expect(out).toContain('[redacted]');
  });
});
