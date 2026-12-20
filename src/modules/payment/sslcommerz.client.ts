import { z } from 'zod';
import type { Env } from '../../config/env.js';
import type { GatewayValidation } from './payment.logic.js';

export interface InitInput {
  tranId: string;
  /** integer paisa; converted to the "123.45" string the gateway expects */
  amountPaisa: number;
  customer: { name: string; email: string; phone: string; address: string; district: string };
  productName: string;
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
  ipnUrl: string;
}

export class GatewayError extends Error {
  constructor(message: string, readonly kind: 'INIT_FAILED' | 'UNAVAILABLE' | 'BAD_RESPONSE') {
    super(message);
    this.name = 'GatewayError';
  }
}

/** Port: the real client talks to SSLCommerz; tests inject a mock. */
export interface GatewayClient {
  isConfigured(): boolean;
  /** Returns the official GatewayPageURL. Throws GatewayError. */
  init(input: InitInput): Promise<{ gatewayUrl: string }>;
  /** Server-to-server Order Validation API call. Throws GatewayError('UNAVAILABLE'|'BAD_RESPONSE') when it cannot give an answer. */
  validate(valId: string): Promise<GatewayValidation>;
}

const HOSTS = { sandbox: 'https://sandbox.sslcommerz.com', live: 'https://securepay.sslcommerz.com' } as const;

const initResponse = z.object({ status: z.string(), GatewayPageURL: z.string().optional(), failedreason: z.string().optional() }).passthrough();
const validationResponse = z
  .object({
    status: z.string(),
    tran_id: z.string().optional().default(''),
    val_id: z.string().optional().default(''),
    amount: z.string().optional().default(''),
    currency_type: z.string().optional().default(''),
    currency_amount: z.string().optional(),
    card_type: z.string().optional(),
  })
  .passthrough();

const fmt = (paisa: number) => `${Math.floor(paisa / 100)}.${String(paisa % 100).padStart(2, '0')}`;
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

/** Only https URLs on an sslcommerz.com host are accepted as a payment page (defence against a tampered response). */
export function isTrustedGatewayUrl(u: string): boolean {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && (url.hostname === 'sslcommerz.com' || url.hostname.endsWith('.sslcommerz.com'));
  } catch {
    return false;
  }
}

/**
 * SSLCommerz v4 client (session init + Order Validation API), written from the official docs:
 *   init:     POST {host}/gwprocess/v4/api.php            (form-encoded) -> { status:'SUCCESS'|'FAILED', GatewayPageURL, failedreason }
 *   validate: GET  {host}/validator/api/validationserverAPI.php?val_id&store_id&store_passwd&format=json
 * STATUS: verified only against mocked HTTP (tests/unit/sslcommerz.client.test.ts). NOT verified against the real sandbox.
 * Credentials never appear in thrown messages or logs (errors carry a fixed message, never the request URL or body).
 */
export function createSslcommerzClient(env: Pick<Env, 'SSLCOMMERZ_STORE_ID' | 'SSLCOMMERZ_STORE_PASSWORD' | 'SSLCOMMERZ_IS_LIVE'>, fetchImpl: typeof fetch = fetch, timeoutMs = 10_000): GatewayClient {
  const storeId = env.SSLCOMMERZ_STORE_ID;
  const storePass = env.SSLCOMMERZ_STORE_PASSWORD;
  const host = env.SSLCOMMERZ_IS_LIVE === 'true' ? HOSTS.live : HOSTS.sandbox;
  const need = (): { id: string; pass: string } => {
    if (!storeId || !storePass) throw new GatewayError('Payment gateway is not configured', 'INIT_FAILED');
    return { id: storeId, pass: storePass };
  };

  return {
    isConfigured: () => Boolean(storeId && storePass),

    async init(i) {
      const { id, pass } = need();
      const form = new URLSearchParams({
        store_id: id, store_passwd: pass, total_amount: fmt(i.amountPaisa), currency: 'BDT', tran_id: i.tranId,
        success_url: i.successUrl, fail_url: i.failUrl, cancel_url: i.cancelUrl, ipn_url: i.ipnUrl,
        cus_name: cut(i.customer.name, 50), cus_email: cut(i.customer.email, 50), cus_add1: cut(i.customer.address, 50),
        cus_city: cut(i.customer.district, 50), cus_postcode: '1000', cus_country: 'Bangladesh', cus_phone: cut(i.customer.phone, 20),
        shipping_method: 'Courier', product_name: cut(i.productName, 255), product_category: 'Agriculture', product_profile: 'physical-goods',
      });
      let body: unknown;
      try {
        const res = await fetchImpl(`${host}/gwprocess/v4/api.php`, { method: 'POST', body: form, signal: AbortSignal.timeout(timeoutMs) });
        if (!res.ok) throw new Error('http');
        body = await res.json();
      } catch {
        throw new GatewayError('Payment gateway could not be reached', 'UNAVAILABLE');
      }
      const parsed = initResponse.safeParse(body);
      if (!parsed.success) throw new GatewayError('Unexpected gateway response', 'BAD_RESPONSE');
      if (parsed.data.status !== 'SUCCESS' || !parsed.data.GatewayPageURL) throw new GatewayError('Payment gateway refused the session', 'INIT_FAILED');
      if (!isTrustedGatewayUrl(parsed.data.GatewayPageURL)) throw new GatewayError('Untrusted gateway URL', 'BAD_RESPONSE');
      return { gatewayUrl: parsed.data.GatewayPageURL };
    },

    async validate(valId) {
      const { id, pass } = need();
      const qs = new URLSearchParams({ val_id: valId, store_id: id, store_passwd: pass, format: 'json' });
      let body: unknown;
      try {
        const res = await fetchImpl(`${host}/validator/api/validationserverAPI.php?${qs.toString()}`, { method: 'GET', signal: AbortSignal.timeout(timeoutMs) });
        if (!res.ok) throw new Error('http');
        body = await res.json();
      } catch {
        throw new GatewayError('Validation API could not be reached', 'UNAVAILABLE');
      }
      const p = validationResponse.safeParse(body);
      if (!p.success) throw new GatewayError('Unexpected validation response', 'BAD_RESPONSE');
      const d = p.data;
      return { status: d.status, tranId: d.tran_id, valId: d.val_id, amount: d.amount, currencyType: d.currency_type, currencyAmount: d.currency_amount, cardType: d.card_type };
    },
  };
}
