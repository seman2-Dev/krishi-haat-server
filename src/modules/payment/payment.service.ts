import { z } from 'zod';
import type { Logger } from '../../utils/logger.js';
import type { OrderRepo } from '../order/order.repo.js';
import { evaluateValidation } from './payment.logic.js';
import { GatewayError, type GatewayClient } from './sslcommerz.client.js';

export type CallbackResult = 'success' | 'fail' | 'cancel';
/** Where to send the buyer's browser. tranId is omitted when the callback referenced nothing we know. */
export interface CallbackOutcome { result: CallbackResult; tranId?: string }

/** Only these gateway-supplied fields are ever read. amount/status/currency in a callback body are NEVER trusted (they are ignored). */
const idField = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_.-]+$/);
const successBody = z.object({ tran_id: idField, val_id: idField });
const failBody = z.object({ tran_id: idField });
const ipnBody = z.object({ tran_id: idField, status: z.string().max(30), val_id: idField.optional() });

export function createPaymentService(deps: { orders: OrderRepo; gateway: GatewayClient; logger: Logger }) {
  const { orders, gateway, logger } = deps;
  const unknown = (): CallbackOutcome => ({ result: 'fail' });

  /** SUCCESS callback and VALID IPN: never trusted by itself; settled only after the Validation API confirms every field. */
  async function settle(tranId: string, valId: string): Promise<CallbackOutcome> {
    const order = await orders.findByAnyTranId(tranId);
    if (!order) { logger.warn({ event: 'payment.unknown_tran' }, 'callback for unknown transaction'); return unknown(); }
    // Replay/duplicate: this attempt is already settled; do not even call the gateway again.
    if (await orders.hasValidPayment(tranId)) return { result: 'success', tranId };

    let validation;
    try {
      validation = await gateway.validate(valId);
    } catch (e) {
      // Could not get an answer: change NOTHING (order stays pending); the IPN or a later callback can still settle it.
      logger.error({ event: 'payment.validation_unavailable', tranId, kind: e instanceof GatewayError ? e.kind : 'UNKNOWN' }, 'validation API unavailable');
      return { result: 'success', tranId };
    }
    const verdict = evaluateValidation({ tranId, valId, totalAmountBdt: order.totalAmount }, validation);
    if (!verdict.ok) {
      // Negative or mismatching proof: never mark paid. Suspicious mismatches are logged for reconciliation (no secrets in the log).
      logger.warn({ event: 'payment.validation_rejected', tranId, reason: verdict.reason, gatewayStatus: validation.status }, 'payment not validated');
      await orders.recordNegative(order, tranId, 'FAILED');
      return { result: 'fail', tranId };
    }
    const out = await orders.finalizeValid(order, tranId, { valId, cardType: validation.cardType });
    logger.info({ event: 'payment.finalized', tranId, outcome: out.result }, 'payment settled');
    return { result: 'success', tranId };
  }

  async function negative(tranId: string, status: 'FAILED' | 'CANCELLED'): Promise<CallbackOutcome> {
    const order = await orders.findByAnyTranId(tranId);
    if (!order) return unknown();
    await orders.recordNegative(order, tranId, status);
    return { result: status === 'FAILED' ? 'fail' : 'cancel', tranId };
  }

  return {
    async success(body: unknown): Promise<CallbackOutcome> {
      const p = successBody.safeParse(body);
      return p.success ? settle(p.data.tran_id, p.data.val_id) : unknown();
    },
    async fail(body: unknown): Promise<CallbackOutcome> {
      const p = failBody.safeParse(body);
      return p.success ? negative(p.data.tran_id, 'FAILED') : unknown();
    },
    async cancel(body: unknown): Promise<CallbackOutcome> {
      const p = failBody.safeParse(body);
      return p.success ? negative(p.data.tran_id, 'CANCELLED') : unknown();
    },
    /** Server-to-server notification: same code paths as the browser callbacks. The IPN status is only a hint; VALID still goes through the Validation API. */
    async ipn(body: unknown): Promise<void> {
      const p = ipnBody.safeParse(body);
      if (!p.success) return;
      const { tran_id, status, val_id } = p.data;
      if ((status === 'VALID' || status === 'VALIDATED') && val_id) await settle(tran_id, val_id);
      else if (status === 'FAILED' || status === 'EXPIRED') await negative(tran_id, 'FAILED');
      else if (status === 'CANCELLED') await negative(tran_id, 'CANCELLED');
    },
  };
}
export type PaymentService = ReturnType<typeof createPaymentService>;
