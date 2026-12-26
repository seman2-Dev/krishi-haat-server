import { randomUUID } from 'node:crypto';
import type { FinalizeOutcome, NewOrder, OrderRecord, OrderRepo, PaymentRecord } from '../../src/modules/order/order.repo.js';
import { StripeClientError, StripeWebhookSignatureError, type CheckoutInput, type PaymentGateway, type PaymentWebhookEvent } from '../../src/modules/payment/stripe.client.js';
import { ApiError } from '../../src/utils/ApiError.js';
import type { FakeStore } from './fakeRepos.js';

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const hex24 = () => randomUUID().replaceAll('-', '').slice(0, 24);

/**
 * In-memory OrderRepo that mirrors the documented semantics of mongooseOrderRepo (guards, outcomes, uniqueness) so the SERVICE and HTTP layers can be tested.
 * JavaScript is single-threaded, so this fake proves NOTHING about real atomicity, transactions or concurrency: those are in tests/integration (real MongoDB).
 */
export function createFakeOrderRepo(store: FakeStore): OrderRepo {
  let seq = 0;
  const rows = () => store.orders as Row[];
  const dupKey = (tranId: string) => rows().some((o) => o.tranId === tranId);
  const rec = (o: Row): OrderRecord => ({ ...o, previousTranIds: [...(o.previousTranIds ?? [])] }) as OrderRecord;
  const paged = <T>(list: T[], q: { page: number; limit: number }) => ({ items: list.slice((q.page - 1) * q.limit, q.page * q.limit), total: list.length });
  const newestFirst = (a: Row, b: Row) => b.seq - a.seq;
  const addPayment = (o: OrderRecord, tranId: string, status: PaymentRecord['status'], extra: Row = {}) => {
    if (store.payments.some((p) => p.tranId === tranId && p.status === status)) throw Object.assign(new Error('E11000'), { code: 11000 });
    store.payments.push({ id: hex24(), orderId: o.id, batchId: o.batchId, tranId, amount: o.totalAmount, currency: 'BDT', status, cardType: null, buyerEmail: o.buyerEmail, operatorEmail: o.operatorEmail, cropName: o.cropName, createdAt: new Date(), seq: ++seq, ...extra });
  };
  return {
    async create(data: NewOrder) {
      if (dupKey(data.tranId)) throw new ApiError(409, 'CONFLICT', 'Transaction id collision, please retry');
      const row = { ...data, id: hex24(), status: 'pending', paymentStatus: 'unpaid', previousTranIds: [], refundReason: null, createdAt: new Date(), seq: ++seq };
      rows().push(row);
      return rec(row);
    },
    async findById(id) { const o = rows().find((x) => x.id === id); return o ? rec(o) : null; },
    async findByAnyTranId(tranId) { const o = rows().find((x) => x.tranId === tranId || x.previousTranIds.includes(tranId)); return o ? rec(o) : null; },
    async listForBuyer(email, q) { const r = paged(rows().filter((o) => o.buyerEmail === email.toLowerCase() && (!q.status || o.status === q.status)).sort(newestFirst), q); return { items: r.items.map(rec), total: r.total }; },
    async listForBatch(batchId, q) { const r = paged(rows().filter((o) => o.batchId === batchId).sort(newestFirst), q); return { items: r.items.map(rec), total: r.total }; },
    async summaryForBatch(batchId) {
      const all = rows().filter((o) => o.batchId === batchId);
      const paid = all.filter((o) => o.paymentStatus === 'paid');
      return { totalOrders: all.length, kgSold: paid.reduce((s, o) => s + o.quantityKg, 0), revenue: paid.reduce((s, o) => s + o.totalAmount, 0) };
    },
    async listPaymentsForBuyer(email, q) {
      const r = paged(store.payments.filter((p) => p.buyerEmail === email.toLowerCase() && (!q.status || p.status === q.status)).sort(newestFirst), q);
      return { items: r.items as unknown as PaymentRecord[], total: r.total };
    },
    async hasValidPayment(tranId) { return store.payments.some((p) => p.tranId === tranId && p.status === 'VALID'); },
    async rotateTranId(orderId, oldTranId, newTranId) {
      const o = rows().find((x) => x.id === orderId);
      if (!o || o.tranId !== oldTranId || !['pending', 'failed'].includes(o.status) || o.paymentStatus !== 'unpaid') return null;
      if (dupKey(newTranId)) throw new ApiError(409, 'CONFLICT', 'Transaction id collision, please retry');
      o.previousTranIds.push(oldTranId); o.tranId = newTranId; o.status = 'pending';
      return rec(o);
    },
    async failIfPending(orderId, tranId) {
      const o = rows().find((x) => x.id === orderId);
      if (!o || o.tranId !== tranId || o.status !== 'pending' || o.paymentStatus !== 'unpaid') return false;
      o.status = 'failed'; return true;
    },
    async recordNegative(order, tranId, status) {
      if (!store.payments.some((p) => p.tranId === tranId && p.status === 'VALID')) { try { addPayment(order, tranId, status); } catch (e) { if ((e as { code?: number }).code !== 11000) throw e; } }
      const o = rows().find((x) => x.id === order.id);
      if (o && o.tranId === tranId && o.status === 'pending' && o.paymentStatus === 'unpaid') o.status = 'failed';
    },
    async finalizeValid(order, tranId, gw): Promise<FinalizeOutcome> {
      if (store.payments.some((p) => p.tranId === tranId && p.status === 'VALID')) return { result: 'duplicate' };
      const o = rows().find((x) => x.id === order.id);
      if (!o) throw new Error('order vanished during finalize');
      addPayment(order, tranId, 'VALID', { checkoutSessionId: gw.checkoutSessionId, paymentIntentId: gw.paymentIntentId, cardType: null });
      if (o.paymentStatus !== 'unpaid') return { result: 'extra_payment' };
      if (o.status === 'cancelled') { o.paymentStatus = 'refund_pending'; o.refundReason = 'BATCH_CANCELLED'; return { result: 'refund_pending', reason: 'BATCH_CANCELLED' }; }
      const b = store.batches.find((x) => x._id === o.batchId);
      if (b && b.status === 'open' && b.availableKg >= o.quantityKg) { b.availableKg -= o.quantityKg; o.status = 'confirmed'; o.paymentStatus = 'paid'; return { result: 'confirmed' }; }
      o.status = 'cancelled'; o.paymentStatus = 'refund_pending'; o.refundReason = 'INVENTORY_UNAVAILABLE';
      return { result: 'refund_pending', reason: 'INVENTORY_UNAVAILABLE' };
    },
  };
}

/** Mock Stripe client (no network). */
export interface MockGateway extends PaymentGateway {
  configured: boolean;
  checkoutCalls: CheckoutInput[];
  checkoutFails: boolean;
  signatureInvalid: boolean;
}
export function createMockGateway(): MockGateway {
  const g: MockGateway = {
    configured: true, checkoutCalls: [], checkoutFails: false, signatureInvalid: false,
    isConfigured() { return g.configured; },
    async createCheckout(i) {
      g.checkoutCalls.push(i);
      if (g.checkoutFails) throw new StripeClientError('failed', 'UNAVAILABLE');
      return { gatewayUrl: `https://checkout.stripe.com/c/pay/${i.tranId}` };
    },
    verifyWebhook(payload, signature) {
      if (g.signatureInvalid || signature !== 'test-signature') throw new StripeWebhookSignatureError();
      let event: PaymentWebhookEvent;
      try {
        event = JSON.parse(payload.toString()) as PaymentWebhookEvent;
      } catch {
        throw new StripeWebhookSignatureError();
      }
      if (!event || !['paid', 'failed', 'ignored'].includes(event.kind)) throw new StripeWebhookSignatureError();
      return event;
    },
  };
  return g;
}
