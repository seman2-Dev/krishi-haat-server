import { describe, expect, it } from 'vitest';
import { GatewayError, createSslcommerzClient, isTrustedGatewayUrl } from '../../src/modules/payment/sslcommerz.client.js';

/** MOCKED HTTP: proves request shape and response handling against the documented API, NOT the real sandbox. */
const env = { SSLCOMMERZ_STORE_ID: 'teststore', SSLCOMMERZ_STORE_PASSWORD: 'testpass@ssl', SSLCOMMERZ_IS_LIVE: 'false' as const };
const input = { tranId: 'KH-20261220-abcdefghijkl', amountPaisa: 126000, customer: { name: 'A'.repeat(80), email: 'b@example.com', phone: '01712345678', address: 'x'.repeat(200), district: 'Dhaka' }, productName: 'Mango (10 kg)', successUrl: 'https://api.example.com/api/payment/success', failUrl: 'https://api.example.com/api/payment/fail', cancelUrl: 'https://api.example.com/api/payment/cancel', ipnUrl: 'https://api.example.com/api/payment/ipn' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('isTrustedGatewayUrl', () => {
  it('accepts only https on sslcommerz.com hosts', () => {
    expect(isTrustedGatewayUrl('https://sandbox.sslcommerz.com/EasyCheckOut/abc')).toBe(true);
    for (const u of ['http://sandbox.sslcommerz.com/x', 'https://evil.com/x', 'https://sslcommerz.com.evil.com/x', 'https://notsslcommerz.com/x', 'javascript:alert(1)', 'nope']) expect(isTrustedGatewayUrl(u), u).toBe(false);
  });
});

describe('createSslcommerzClient.init', () => {
  it('POSTs the documented form to the sandbox host and returns the official GatewayPageURL', async () => {
    let seen: { url: string; body: URLSearchParams } | undefined;
    const f = (async (url: string, init: RequestInit) => { seen = { url, body: init.body as URLSearchParams }; return json({ status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/gwprocess/v4/gw.php?Q=PAY&SESSIONKEY=1' }); }) as unknown as typeof fetch;
    const out = await createSslcommerzClient(env, f).init(input);
    expect(out.gatewayUrl).toBe('https://sandbox.sslcommerz.com/gwprocess/v4/gw.php?Q=PAY&SESSIONKEY=1');
    expect(seen!.url).toBe('https://sandbox.sslcommerz.com/gwprocess/v4/api.php');
    const b = seen!.body;
    expect(b.get('total_amount')).toBe('1260.00');
    expect(b.get('currency')).toBe('BDT');
    expect(b.get('tran_id')).toBe(input.tranId);
    expect(b.get('store_id')).toBe('teststore');
    expect(b.get('success_url')).toBe(input.successUrl);
    expect(b.get('ipn_url')).toBe(input.ipnUrl);
    expect(b.get('cus_name')!.length).toBe(50); // gateway limits respected
    expect(b.get('cus_add1')!.length).toBe(50);
    expect(b.get('product_profile')).toBe('physical-goods');
  });
  it('uses the live host only when SSLCOMMERZ_IS_LIVE=true', async () => {
    let url = '';
    const f = (async (u: string) => { url = u; return json({ status: 'SUCCESS', GatewayPageURL: 'https://securepay.sslcommerz.com/x' }); }) as unknown as typeof fetch;
    await createSslcommerzClient({ ...env, SSLCOMMERZ_IS_LIVE: 'true' }, f).init(input);
    expect(url).toBe('https://securepay.sslcommerz.com/gwprocess/v4/api.php');
  });
  it('maps a FAILED session, a missing URL, an untrusted URL, HTTP errors, bad JSON and network errors to GatewayError — without leaking credentials', async () => {
    const cases: Array<[string, typeof fetch, string]> = [
      ['failed', (async () => json({ status: 'FAILED', failedreason: 'Invalid Store ID' })) as unknown as typeof fetch, 'INIT_FAILED'],
      ['no url', (async () => json({ status: 'SUCCESS' })) as unknown as typeof fetch, 'INIT_FAILED'],
      ['evil url', (async () => json({ status: 'SUCCESS', GatewayPageURL: 'https://evil.example.com/pay' })) as unknown as typeof fetch, 'BAD_RESPONSE'],
      ['http 500', (async () => json({}, 500)) as unknown as typeof fetch, 'UNAVAILABLE'],
      ['bad json', (async () => new Response('<html>', { status: 200 })) as unknown as typeof fetch, 'UNAVAILABLE'],
      ['network', (async () => { throw new Error('connect ECONNREFUSED https://x?store_passwd=testpass@ssl'); }) as unknown as typeof fetch, 'UNAVAILABLE'],
      ['wrong shape', (async () => json({ nope: 1 })) as unknown as typeof fetch, 'BAD_RESPONSE'],
    ];
    for (const [name, f, kind] of cases) {
      const err = await createSslcommerzClient(env, f).init(input).catch((e) => e);
      expect(err, name).toBeInstanceOf(GatewayError);
      expect((err as GatewayError).kind, name).toBe(kind);
      expect(String((err as Error).message), name).not.toMatch(/testpass|store_passwd/);
    }
  });
  it('is not configured without credentials and refuses to call the gateway', async () => {
    const c = createSslcommerzClient({ SSLCOMMERZ_STORE_ID: undefined, SSLCOMMERZ_STORE_PASSWORD: undefined, SSLCOMMERZ_IS_LIVE: 'false' }, (() => { throw new Error('must not be called'); }) as unknown as typeof fetch);
    expect(c.isConfigured()).toBe(false);
    await expect(c.init(input)).rejects.toBeInstanceOf(GatewayError);
    await expect(c.validate('V1')).rejects.toBeInstanceOf(GatewayError);
  });
});

describe('createSslcommerzClient.validate', () => {
  it('GETs the Validation API with val_id and store credentials and normalises the response', async () => {
    let url = '';
    const f = (async (u: string, init: RequestInit) => { url = u; expect(init.method).toBe('GET'); return json({ status: 'VALID', tran_id: 'KH-1', val_id: 'V1', amount: '1260.00', currency_type: 'BDT', currency_amount: '1260.00', card_type: 'VISA', risk_level: '0' }); }) as unknown as typeof fetch;
    const v = await createSslcommerzClient(env, f).validate('V1');
    expect(v).toEqual({ status: 'VALID', tranId: 'KH-1', valId: 'V1', amount: '1260.00', currencyType: 'BDT', currencyAmount: '1260.00', cardType: 'VISA' });
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe('https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ val_id: 'V1', store_id: 'teststore', format: 'json' });
  });
  it('a non-VALID answer is returned as data (status), network failures throw UNAVAILABLE', async () => {
    const neg = (async () => json({ status: 'INVALID_TRANSACTION' })) as unknown as typeof fetch;
    expect((await createSslcommerzClient(env, neg).validate('V9')).status).toBe('INVALID_TRANSACTION');
    const down = (async () => { throw new Error('boom'); }) as unknown as typeof fetch;
    await expect(createSslcommerzClient(env, down).validate('V1')).rejects.toMatchObject({ kind: 'UNAVAILABLE' });
  });
});
