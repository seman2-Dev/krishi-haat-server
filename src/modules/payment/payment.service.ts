import type { Logger } from '../../utils/logger.js';
import { toPaisa } from '../../utils/pricing.js';
import type { OrderRepo } from '../order/order.repo.js';
import type { PaymentGateway } from './stripe.client.js';

export function createPaymentService(deps: { orders: OrderRepo; gateway: PaymentGateway; logger: Logger }) {
  const { orders, gateway, logger } = deps;

  async function webhook(payload: Buffer, signature: string) {
    const event = gateway.verifyWebhook(payload, signature);
    if (event.kind === 'ignored') return;

    const order = await orders.findByAnyTranId(event.tranId);
    if (!order || order.id !== event.orderId) {
      logger.warn({ event: 'payment.webhook_unknown_order' }, 'Stripe event references an unknown order');
      return;
    }

    if (event.kind === 'failed') {
      await orders.recordNegative(order, event.tranId, 'FAILED');
      return;
    }

    if (event.currency !== 'bdt' || event.amountPaisa !== toPaisa(order.totalAmount)) {
      logger.error({ event: 'payment.webhook_amount_mismatch', tranId: event.tranId, currency: event.currency, amountPaisa: event.amountPaisa }, 'Stripe payment did not match the order total');
      await orders.recordNegative(order, event.tranId, 'FAILED');
      return;
    }

    if (await orders.hasValidPayment(event.tranId)) return;
    const outcome = await orders.finalizeValid(order, event.tranId, {
      checkoutSessionId: event.sessionId,
      paymentIntentId: event.paymentIntentId,
    });
    logger.info({ event: 'payment.finalized', tranId: event.tranId, outcome: outcome.result }, 'Stripe payment settled');
  }

  return { webhook };
}
export type PaymentService = ReturnType<typeof createPaymentService>;
