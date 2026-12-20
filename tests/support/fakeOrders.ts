import { randomUUID } from 'node:crypto';
import type { FinalizeOutcome, NewOrder, OrderRecord, OrderRepo, PaymentRecord } from '../../src/modules/order/order.repo.js';
import type { GatewayValidation } from '../../src/modules/payment/payment.logic.js';
import { GatewayError, type GatewayClient, type InitInput } from '../../src/modules/payment/sslcommerz.client.js';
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
      addPayment(order, tranId, 'VALID', { valId: gw.valId, cardType: gw.cardType ?? null });
      if (o.paymentStatus !== 'unpaid') return { result: 'extra_payment' };
      if (o.status === 'cancelled') { o.paymentStatus = 'refund_pending'; o.refundReason = 'BATCH_CANCELLED'; return { result: 'refund_pending', reason: 'BATCH_CANCELLED' }; }
      const b = store.batches.find((x) => x._id === o.batchId);
      if (b && b.status === 'open' && b.availableKg >= o.quantityKg) { b.availableKg -= o.quantityKg; o.status = 'confirmed'; o.paymentStatus = 'paid'; return { result: 'confirmed' }; }
      o.status = 'cancelled'; o.paymentStatus = 'refund_pending'; o.refundReason = 'INVENTORY_UNAVAILABLE';
      return { result: 'refund_pending', reason: 'INVENTORY_UNAVAILABLE' };
    },
  };
}

/** Mock of the SSLCommerz HTTP API (no network). Records calls so tests can assert what would have been sent. */
export interface MockGateway extends GatewayClient {
  configured: boolean;
  initCalls: InitInput[];
  validateCalls: string[];
  initFails: 'no' | 'refused' | 'unreachable';
  validationFails: boolean;
  /** val_id -> what the Validation API would answer */
  validations: Map<string, GatewayValidation>;
  /** Register a "genuine" validated payment for (tranId, amount). Returns the val_id. */
  addValid(tranId: string, amount: string, over?: Partial<GatewayValidation>): string;
}
export function createMockGateway(): MockGateway {
  let n = 0;
  const g: MockGateway = {
    configured: true, initCalls: [], validateCalls: [], initFails: 'no', validationFails: false, validations: new Map(),
    isConfigured() { return g.configured; },
    async init(i) {
      g.initCalls.push(i);
      if (g.initFails === 'refused') throw new GatewayError('refused', 'INIT_FAILED');
      if (g.initFails === 'unreachable') throw new GatewayError('down', 'UNAVAILABLE');
      return { gatewayUrl: `https://sandbox.sslcommerz.com/EasyCheckOut/${i.tranId}` };
    },
    async validate(valId) {
      g.validateCalls.push(valId);
      if (g.validationFails) throw new GatewayError('down', 'UNAVAILABLE');
      return g.validations.get(valId) ?? { status: 'INVALID_TRANSACTION', tranId: '', valId, amount: '', currencyType: '' };
    },
    addValid(tranId, amount, over = {}) {
      const valId = `VAL${++n}`;
      g.validations.set(valId, { status: 'VALID', tranId, valId, amount, currencyType: 'BDT', currencyAmount: amount, cardType: 'VISA-Dutch Bangla', ...over });
      return valId;
    },
  };
  return g;
}
