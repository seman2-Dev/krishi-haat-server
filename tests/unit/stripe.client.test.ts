import Stripe from 'stripe';
import { describe, expect, it, vi } from 'vitest';
import { createStripeClient, isTrustedStripeCheckoutUrl, StripeWebhookSignatureError } from '../../src/modules/payment/stripe.client.js';
import { generateTranId } from '../../src/modules/payment/payment.logic.js';

const env = { STRIPE_SECRET_KEY: 'sk_test_fake', STRIPE_WEBHOOK_SECRET: 'whsec_fake' };
const input = {
  orderId: 'order-1', tranId: 'KH-20261220-abcdefghijkl', amountPaisa: 126000, buyerEmail: 'buyer@example.com',
  productName: 'Mango (10 kg)', successUrl: 'https://app.example.com/payment/success?session_id={CHECKOUT_SESSION_ID}',
  cancelUrl: 'https://app.example.com/payment/cancel',
};

function fakeStripe(overrides: {
  url?: string | null;
  event?: { type?: string; data?: { object?: Record<string, unknown> } };
} = {}) {
  const create = vi.fn().mockResolvedValue({ id: 'cs_test_1', url: overrides.url === undefined ? 'https://checkout.stripe.com/c/pay/cs_test_1' : overrides.url });
  const event = {
    id: 'evt_test_1',
    object: 'event',
    api_version: '2026-06-24.dahlia',
    created: 1,
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type: overrides.event?.type ?? 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_test_1',
        object: 'checkout.session',
        client_reference_id: input.orderId,
        metadata: { orderId: input.orderId, tranId: input.tranId },
        payment_status: 'paid',
        amount_total: 126000,
        currency: 'bdt',
        payment_intent: 'pi_test_1',
        ...overrides.event?.data?.object,
      },
    },
  } as unknown as Stripe.Event;
  const constructEvent = vi.fn().mockReturnValue(event);
  const stripe = { checkout: { sessions: { create } }, webhooks: { constructEvent } } as unknown as Stripe;
  return { stripe, create, constructEvent, event };
}

describe('Stripe Checkout client', () => {
  it('creates a BDT Checkout Session using server-computed amount and order metadata', async () => {
    const mocked = fakeStripe();
    const client = createStripeClient(env, (key) => {
      expect(key).toBe(env.STRIPE_SECRET_KEY);
      return mocked.stripe;
    });
    expect(client.isConfigured()).toBe(true);
    expect(await client.createCheckout(input)).toEqual({ gatewayUrl: 'https://checkout.stripe.com/c/pay/cs_test_1' });
    expect(mocked.create).toHaveBeenCalledWith(expect.objectContaining({
      mode: 'payment',
      customer_email: input.buyerEmail,
      client_reference_id: input.orderId,
      metadata: { orderId: input.orderId, tranId: input.tranId },
      line_items: [{ quantity: 1, price_data: { currency: 'bdt', unit_amount: 126000, product_data: { name: input.productName } } }],
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
    }));
  });

  it('accepts only Stripe Checkout HTTPS URLs', () => {
    expect(isTrustedStripeCheckoutUrl('https://checkout.stripe.com/c/pay/session')).toBe(true);
    for (const url of ['http://checkout.stripe.com/x', 'https://evil.example/x', 'https://checkout.stripe.com.evil.example/x', 'javascript:alert(1)']) {
      expect(isTrustedStripeCheckoutUrl(url)).toBe(false);
    }
  });

  it('rejects a missing or untrusted Checkout URL', async () => {
    for (const url of [null, 'https://evil.example/session']) {
      const { stripe } = fakeStripe({ url });
      await expect(createStripeClient(env, () => stripe).createCheckout(input)).rejects.toMatchObject({ kind: 'BAD_RESPONSE' });
    }
  });

  it('requires both Stripe credentials before checkout or webhook verification', async () => {
    const client = createStripeClient({ STRIPE_SECRET_KEY: undefined, STRIPE_WEBHOOK_SECRET: undefined });
    expect(client.isConfigured()).toBe(false);
    await expect(client.createCheckout(input)).rejects.toMatchObject({ kind: 'INIT_FAILED' });
    expect(() => client.verifyWebhook(Buffer.from('{}'), 'sig')).toThrow();
  });

  it('verifies the raw signed webhook and returns normalized payment details', () => {
    const mocked = fakeStripe();
    const client = createStripeClient(env, () => mocked.stripe);
    const body = Buffer.from('{"exact":"raw"}');
    expect(client.verifyWebhook(body, 'sig')).toEqual({
      kind: 'paid', sessionId: 'cs_test_1', orderId: input.orderId, tranId: input.tranId,
      amountPaisa: 126000, currency: 'bdt', paymentIntentId: 'pi_test_1',
    });
    expect(mocked.constructEvent).toHaveBeenCalledWith(body, 'sig', env.STRIPE_WEBHOOK_SECRET);
  });

  it('maps expired sessions to failed and unrelated events to ignored', () => {
    const expired = fakeStripe({ event: { type: 'checkout.session.expired' } });
    expect(createStripeClient(env, () => expired.stripe).verifyWebhook(Buffer.from('x'), 'sig')).toMatchObject({
      kind: 'failed', sessionId: 'cs_test_1', orderId: input.orderId, tranId: input.tranId,
    });

    const unrelated = fakeStripe({ event: { type: 'payment_intent.created' } });
    expect(createStripeClient(env, () => unrelated.stripe).verifyWebhook(Buffer.from('x'), 'sig')).toEqual({ kind: 'ignored' });
  });

  it('ignores unpaid sessions and inconsistent order metadata', () => {
    const unpaid = fakeStripe({ event: { data: { object: { payment_status: 'unpaid' } } } });
    expect(createStripeClient(env, () => unpaid.stripe).verifyWebhook(Buffer.from('x'), 'sig')).toEqual({ kind: 'ignored' });
    const wrongOrder = fakeStripe({ event: { data: { object: { client_reference_id: 'other-order' } } } });
    expect(createStripeClient(env, () => wrongOrder.stripe).verifyWebhook(Buffer.from('x'), 'sig')).toEqual({ kind: 'ignored' });
  });

  it('creates unique transaction ids with Dhaka dates and URL-safe randomness', () => {
    const id = generateTranId(new Date('2026-12-19T20:00:00Z'));
    expect(id).toMatch(/^KH-20261220-[A-Za-z0-9_-]{12}$/);
    expect(new Set(Array.from({ length: 500 }, () => generateTranId())).size).toBe(500);
  });

  it('reports an invalid signature without exposing Stripe secrets', () => {
    const mocked = fakeStripe();
    mocked.constructEvent.mockImplementation(() => { throw new Error('signature error'); });
    const client = createStripeClient(env, () => mocked.stripe);
    expect(() => client.verifyWebhook(Buffer.from('x'), 'bad')).toThrow(StripeWebhookSignatureError);
  });
});
