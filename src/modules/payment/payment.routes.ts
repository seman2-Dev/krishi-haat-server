import express, { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { StripeWebhookSignatureError } from './stripe.client.js';
import type { PaymentService } from './payment.service.js';

/** Stripe requires the exact raw request body to verify webhook signatures. */
export function createPaymentRouter(deps: { svc: PaymentService }): Router {
  const r = Router();

  r.post('/webhook', express.raw({ type: 'application/json', limit: '100kb' }), asyncHandler(async (req, res) => {
    const signature = req.header('stripe-signature');
    if (!Buffer.isBuffer(req.body) || !signature) {
      res.status(400).json({ success: false });
      return;
    }
    try {
      await deps.svc.webhook(req.body, signature);
    } catch (error) {
      if (error instanceof StripeWebhookSignatureError) {
        res.status(400).json({ success: false });
        return;
      }
      throw error;
    }
    res.status(200).json({ success: true });
  }));
  return r;
}
