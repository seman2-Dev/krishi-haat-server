import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import type { Logger } from '../../utils/logger.js';
import type { CallbackOutcome, PaymentService } from './payment.service.js';

/**
 * Public gateway callbacks (form-encoded POST, no cookies, no auth). Nothing in the body is trusted except tran_id/val_id, which are only
 * lookup keys; money is settled solely from the server-side Validation API (payment.service.ts). Browser callbacks end in 303 -> client page.
 */
export function createPaymentRouter(deps: { svc: PaymentService; clientUrl: string; logger: Logger }): Router {
  const r = Router();
  const base = deps.clientUrl.replace(/\/+$/, '');
  const go = (o: CallbackOutcome) => `${base}/payment/${o.result}${o.tranId ? `?tranId=${encodeURIComponent(o.tranId)}` : ''}`;

  r.post('/success', asyncHandler(async (req, res) => { res.redirect(303, go(await deps.svc.success(req.body))); }));
  r.post('/fail', asyncHandler(async (req, res) => { res.redirect(303, go(await deps.svc.fail(req.body))); }));
  r.post('/cancel', asyncHandler(async (req, res) => { res.redirect(303, go(await deps.svc.cancel(req.body))); }));
  r.post('/ipn', async (req, res) => {
    try { await deps.svc.ipn(req.body); } catch (e) { deps.logger.error({ event: 'payment.ipn_error', err: e instanceof Error ? e.message : 'unknown' }, 'ipn processing failed'); }
    res.status(200).json({ success: true }); // contract: always 200
  });
  return r;
}
