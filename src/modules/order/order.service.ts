import type { Env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { toPaisa, computeTotalPaisa, fromPaisa } from '../../utils/pricing.js';
import type { AppUser } from '../user/user.repo.js';
import type { BatchRecord, BatchRepo } from '../batch/batch.repo.js';
import { orderability } from '../batch/batch.rules.js';
import { GATEWAY_MAX_PAISA, GATEWAY_MIN_PAISA, generateTranId } from '../payment/payment.logic.js';
import { GatewayError, type GatewayClient } from '../payment/sslcommerz.client.js';
import type { OrderRecord, OrderRepo } from './order.repo.js';
import type { z } from 'zod';
import type { createOrderSchema } from './order.validation.js';

export interface OrderServiceDeps {
  orders: OrderRepo;
  batches: BatchRepo;
  gateway: GatewayClient;
  env: Pick<Env, 'SERVER_PUBLIC_URL' | 'CLIENT_URL'>;
  now?: () => Date;
  newTranId?: (now: Date) => string;
}

export function createOrderService(deps: OrderServiceDeps) {
  const { orders, batches, gateway } = deps;
  const now = deps.now ?? (() => new Date());
  const newTranId = deps.newTranId ?? generateTranId;
  const base = deps.env.SERVER_PUBLIC_URL.replace(/\/+$/, '');
  const urls = { successUrl: `${base}/api/payment/success`, failUrl: `${base}/api/payment/fail`, cancelUrl: `${base}/api/payment/cancel`, ipnUrl: `${base}/api/payment/ipn` };

  const requireGateway = () => {
    if (!gateway.isConfigured()) throw new ApiError(503, 'PAYMENT_NOT_CONFIGURED', 'Online payment is not available right now');
  };

  /** Shared by create and retry. Throws specific errors (create) — retry maps them to ORDER_NOT_RETRYABLE. */
  const assertOrderable = (b: BatchRecord, qty: number) => {
    const o = orderability(b, now());
    if (!o.canOrder) {
      if (o.orderBlockReason === 'SOLD_OUT') throw new ApiError(409, 'SOLD_OUT', 'This batch is sold out');
      if (o.orderBlockReason === 'HARVEST_DATE_PASSED') throw new ApiError(409, 'HARVEST_DATE_PASSED', 'Ordering for this batch has closed');
      throw new ApiError(409, 'BATCH_NOT_OPEN', 'This batch is not open for orders');
    }
    if (qty < b.minOrderKg || qty > b.availableKg) {
      throw new ApiError(400, 'VALIDATION_ERROR', `Quantity must be between ${b.minOrderKg} and ${b.availableKg} kg`, [
        { path: 'quantityKg', message: `Quantity must be between ${b.minOrderKg} and ${b.availableKg} kg`, minOrderKg: b.minOrderKg, availableKg: b.availableKg },
      ]);
    }
  };

  const amountPaisa = (b: Pick<BatchRecord, 'pricePerKg' | 'deliveryCharge'>, qty: number) => {
    const p = computeTotalPaisa(qty, b.pricePerKg, b.deliveryCharge);
    if (!Number.isSafeInteger(p) || p < GATEWAY_MIN_PAISA || p > GATEWAY_MAX_PAISA) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Order total must be between 10.00 and 500000.00 BDT', [{ path: 'quantityKg', message: 'Order total must be between 10.00 and 500000.00 BDT' }]);
    }
    return p;
  };

  async function startPayment(order: OrderRecord, buyer: Pick<AppUser, 'name' | 'email'>): Promise<{ gatewayUrl: string }> {
    try {
      return await gateway.init({
        tranId: order.tranId, amountPaisa: toPaisa(order.totalAmount),
        customer: { name: buyer.name, email: buyer.email, phone: order.buyerPhone, address: order.deliveryAddress, district: order.deliveryDistrict },
        productName: `${order.cropName} (${order.quantityKg} kg)`, ...urls,
      });
    } catch (e) {
      await orders.failIfPending(order.id, order.tranId); // the order is marked failed, never left pending
      if (e instanceof GatewayError || e instanceof Error) throw new ApiError(502, 'PAYMENT_GATEWAY_ERROR', 'The payment gateway could not start the payment. Nothing was charged.');
      throw e;
    }
  }

  const mustOwn = async (id: string, buyerEmail: string): Promise<OrderRecord> => {
    const o = await orders.findById(id);
    if (!o || o.buyerEmail !== buyerEmail.toLowerCase()) throw new ApiError(404, 'NOT_FOUND', 'Order not found'); // others' orders look exactly like missing ones
    return o;
  };

  return {
    async create(buyer: AppUser, input: z.infer<typeof createOrderSchema>) {
      requireGateway();
      const batch = await batches.findById(input.batchId);
      if (!batch) throw new ApiError(404, 'NOT_FOUND', 'Batch not found');
      assertOrderable(batch, input.quantityKg);
      const total = fromPaisa(amountPaisa(batch, input.quantityKg));
      // Everything priced/identifying comes from the batch and the authenticated account, never from the body.
      let order: OrderRecord | null = null;
      for (let attempt = 0; attempt < 3 && !order; attempt++) {
        try {
          order = await orders.create({
            batchId: batch.id, batchTitle: batch.title, cropName: batch.cropName, image: batch.image, harvestDate: batch.harvestDate,
            operatorEmail: batch.operatorEmail, farmName: batch.farmName, buyerName: buyer.name, buyerEmail: buyer.email,
            buyerPhone: input.buyerPhone, deliveryAddress: input.deliveryAddress, deliveryDistrict: input.deliveryDistrict,
            quantityKg: input.quantityKg, pricePerKg: batch.pricePerKg, deliveryCharge: batch.deliveryCharge, totalAmount: total, tranId: newTranId(now()),
          });
        } catch (e) {
          if (!(e instanceof ApiError && e.code === 'CONFLICT') || attempt === 2) throw e;
        }
      }
      const { gatewayUrl } = await startPayment(order as OrderRecord, buyer);
      return { order: order as OrderRecord, gatewayUrl };
    },

    async retry(buyer: AppUser, id: string) {
      requireGateway();
      const order = await mustOwn(id, buyer.email);
      const notRetryable = (reason: string) => new ApiError(409, 'ORDER_NOT_RETRYABLE', 'This order cannot be paid again', { reason });
      if (order.paymentStatus !== 'unpaid' || (order.status !== 'pending' && order.status !== 'failed')) throw notRetryable('ORDER_STATE');
      const batch = await batches.findById(order.batchId);
      if (!batch) throw notRetryable('BATCH_MISSING');
      try { assertOrderable(batch, order.quantityKg); } catch (e) {
        if (e instanceof ApiError) throw notRetryable(e.code);
        throw e;
      }
      // Rotate: conditional on the order still being on the tranId we read, so two simultaneous retries cannot both win.
      const rotated = await orders.rotateTranId(order.id, order.tranId, newTranId(now()));
      if (!rotated) throw notRetryable('CONCURRENT_CHANGE');
      const { gatewayUrl } = await startPayment(rotated, buyer);
      return { order: rotated, gatewayUrl };
    },

    getOwn: (buyerEmail: string, id: string) => mustOwn(id, buyerEmail),
    async getOwnByTran(buyerEmail: string, tranId: string) {
      const o = await orders.findByAnyTranId(tranId);
      if (!o || o.buyerEmail !== buyerEmail.toLowerCase()) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
      return o;
    },
    listMine: (email: string, q: Parameters<OrderRepo['listForBuyer']>[1]) => orders.listForBuyer(email, q),
    listPaymentsMine: (email: string, q: Parameters<OrderRepo['listPaymentsForBuyer']>[1]) => orders.listPaymentsForBuyer(email, q),

    /** Operator view of one of THEIR batches (owner only; others get 403 as for the other batch routes). */
    async listForBatch(operatorEmail: string, batchId: string, q: { page: number; limit: number }) {
      const batch = await batches.findById(batchId);
      if (!batch) throw new ApiError(404, 'NOT_FOUND', 'Batch not found');
      if (batch.operatorEmail !== operatorEmail.toLowerCase()) throw new ApiError(403, 'FORBIDDEN', 'You can only view orders of your own batches');
      const [list, summary] = await Promise.all([orders.listForBatch(batchId, q), orders.summaryForBatch(batchId)]);
      return { batch, ...list, summary: { ...summary, kgLeft: batch.availableKg } };
    },
  };
}
export type OrderService = ReturnType<typeof createOrderService>;
