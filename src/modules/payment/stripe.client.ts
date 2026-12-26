import Stripe from 'stripe';
import type { Env } from '../../config/env.js';

export interface CheckoutInput {
  orderId: string;
  tranId: string;
  amountPaisa: number;
  buyerEmail: string;
  productName: string;
  successUrl: string;
  cancelUrl: string;
}

export type PaymentWebhookEvent =
  | { kind: 'paid'; sessionId: string; orderId: string; tranId: string; amountPaisa: number; currency: string; paymentIntentId: string }
  | { kind: 'failed'; sessionId: string; orderId: string; tranId: string }
  | { kind: 'ignored' };

export class StripeClientError extends Error {
  constructor(message: string, readonly kind: 'INIT_FAILED' | 'UNAVAILABLE' | 'BAD_RESPONSE') {
    super(message);
    this.name = 'StripeClientError';
  }
}

export class StripeWebhookSignatureError extends Error {
  constructor() {
    super('Invalid Stripe webhook signature');
    this.name = 'StripeWebhookSignatureError';
  }
}

export interface PaymentGateway {
  isConfigured(): boolean;
  createCheckout(input: CheckoutInput): Promise<{ gatewayUrl: string }>;
  verifyWebhook(payload: Buffer, signature: string): PaymentWebhookEvent;
}

export function isTrustedStripeCheckoutUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'checkout.stripe.com';
  } catch {
    return false;
  }
}

export function createStripeClient(
  env: Pick<Env, 'STRIPE_SECRET_KEY' | 'STRIPE_WEBHOOK_SECRET'>,
  createStripe: (secretKey: string) => Stripe = (secretKey) => new Stripe(secretKey, { timeout: 10_000, maxNetworkRetries: 1 }),
): PaymentGateway {
  const stripe = env.STRIPE_SECRET_KEY ? createStripe(env.STRIPE_SECRET_KEY) : null;
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET;

  return {
    isConfigured: () => Boolean(stripe && webhookSecret),

    async createCheckout(input) {
      if (!stripe || !webhookSecret) throw new StripeClientError('Payment provider is not configured', 'INIT_FAILED');
      try {
        const session = await stripe.checkout.sessions.create({
          mode: 'payment',
          customer_email: input.buyerEmail,
          client_reference_id: input.orderId,
          metadata: { orderId: input.orderId, tranId: input.tranId },
          line_items: [{
            quantity: 1,
            price_data: {
              currency: 'bdt',
              unit_amount: input.amountPaisa,
              product_data: { name: input.productName },
            },
          }],
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
        });
        if (!session.url || !isTrustedStripeCheckoutUrl(session.url)) {
          throw new StripeClientError('Stripe returned an invalid Checkout URL', 'BAD_RESPONSE');
        }
        return { gatewayUrl: session.url };
      } catch (error) {
        if (error instanceof StripeClientError) throw error;
        throw new StripeClientError('Stripe could not start the payment', 'UNAVAILABLE');
      }
    },

    verifyWebhook(payload, signature) {
      if (!stripe || !webhookSecret) throw new StripeClientError('Payment provider is not configured', 'INIT_FAILED');
      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);
      } catch {
        throw new StripeWebhookSignatureError();
      }

      if (![
        'checkout.session.completed',
        'checkout.session.async_payment_succeeded',
        'checkout.session.async_payment_failed',
        'checkout.session.expired',
      ].includes(event.type)) return { kind: 'ignored' };

      const session = event.data.object as Stripe.Checkout.Session;
      const orderId = session.client_reference_id;
      const tranId = session.metadata?.tranId;
      if (!orderId || orderId !== session.metadata?.orderId || !tranId) return { kind: 'ignored' };

      if (event.type === 'checkout.session.async_payment_failed' || event.type === 'checkout.session.expired') {
        return { kind: 'failed', sessionId: session.id, orderId, tranId };
      }

      if (session.payment_status !== 'paid' || typeof session.amount_total !== 'number' || typeof session.currency !== 'string') {
        return { kind: 'ignored' };
      }
      const paymentIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
      if (!paymentIntentId) return { kind: 'ignored' };
      return {
        kind: 'paid',
        sessionId: session.id,
        orderId,
        tranId,
        amountPaisa: session.amount_total,
        currency: session.currency,
        paymentIntentId,
      };
    },
  };
}
