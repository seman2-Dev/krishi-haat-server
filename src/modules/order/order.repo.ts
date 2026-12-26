import mongoose, { Types } from 'mongoose';
import type { OrderStatus, RefundReason } from '../../config/constants.js';
import { ApiError } from '../../utils/ApiError.js';
import { Batch } from '../batch/batch.model.js';
import { Payment } from '../payment/payment.model.js';
import { Order } from './order.model.js';

export interface OrderRecord {
  id: string;
  batchId: string;
  batchTitle: string;
  cropName: string;
  image: string;
  harvestDate: Date;
  operatorEmail: string;
  farmName: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  deliveryAddress: string;
  deliveryDistrict: string;
  quantityKg: number;
  pricePerKg: number;
  deliveryCharge: number;
  totalAmount: number;
  status: OrderStatus;
  paymentStatus: 'unpaid' | 'paid' | 'refund_pending';
  tranId: string;
  previousTranIds: string[];
  refundReason?: RefundReason | null;
  createdAt: Date;
}
export type NewOrder = Omit<OrderRecord, 'id' | 'createdAt' | 'status' | 'paymentStatus' | 'previousTranIds' | 'refundReason'>;

export interface PaymentRecord {
  id: string; orderId: string; batchId: string; tranId: string; amount: number; currency: string;
  status: 'VALID' | 'FAILED' | 'CANCELLED'; cardType: string | null; cropName: string; createdAt: Date;
}

export interface PageQuery { page: number; limit: number }
export interface BatchOrderSummary { totalOrders: number; kgSold: number; revenue: number }

/** Outcome of settling a gateway-validated payment. */
export type FinalizeOutcome =
  | { result: 'confirmed' }
  | { result: 'refund_pending'; reason: RefundReason }
  | { result: 'duplicate' } // this tranId already has its VALID payment: nothing was changed
  | { result: 'extra_payment' }; // VALID money for an order that is already settled by another attempt: recorded, no stock change

/** Storage port. Mongoose implementation below (real-MongoDB tests: tests/integration/orders.mongo.integration.test.ts); fakes in tests/support. */
export interface OrderRepo {
  create(data: NewOrder): Promise<OrderRecord>;
  findById(id: string): Promise<OrderRecord | null>;
  /** Looks in the current tranId and in previousTranIds (late callbacks of an earlier attempt). */
  findByAnyTranId(tranId: string): Promise<OrderRecord | null>;
  listForBuyer(email: string, q: PageQuery & { status?: OrderStatus }): Promise<{ items: OrderRecord[]; total: number }>;
  listForBatch(batchId: string, q: PageQuery): Promise<{ items: OrderRecord[]; total: number }>;
  summaryForBatch(batchId: string): Promise<BatchOrderSummary>;
  listPaymentsForBuyer(email: string, q: PageQuery & { status?: PaymentRecord['status'] }): Promise<{ items: PaymentRecord[]; total: number }>;
  hasValidPayment(tranId: string): Promise<boolean>;
  /** Retry: conditional on the order still being pending|failed, unpaid and on the current tranId; pushes the old id into previousTranIds. */
  rotateTranId(orderId: string, oldTranId: string, newTranId: string): Promise<OrderRecord | null>;
  /** pending -> failed, only for the CURRENT tranId. Never touches a paid/cancelled order. */
  failIfPending(orderId: string, tranId: string): Promise<boolean>;
  /** Failed/cancelled attempt: ledger row (once per tranId+status, never next to a VALID one) + conditional order failure. */
  recordNegative(order: OrderRecord, tranId: string, status: 'FAILED' | 'CANCELLED'): Promise<void>;
  /** The atomic settlement of a VALIDATED payment (see implementation notes). */
  finalizeValid(order: OrderRecord, tranId: string, gateway: { checkoutSessionId: string; paymentIntentId: string }): Promise<FinalizeOutcome>;
}

type Raw = Record<string, unknown> & { _id: { toString(): string } };
const oid = (s: string) => new Types.ObjectId(s);
const toOrder = (d: Raw): OrderRecord => ({
  id: d._id.toString(), batchId: String(d.batchId), batchTitle: d.batchTitle as string, cropName: d.cropName as string, image: d.image as string,
  harvestDate: d.harvestDate as Date, operatorEmail: d.operatorEmail as string, farmName: d.farmName as string, buyerName: d.buyerName as string,
  buyerEmail: d.buyerEmail as string, buyerPhone: d.buyerPhone as string, deliveryAddress: d.deliveryAddress as string,
  deliveryDistrict: d.deliveryDistrict as string, quantityKg: d.quantityKg as number, pricePerKg: d.pricePerKg as number,
  deliveryCharge: d.deliveryCharge as number, totalAmount: d.totalAmount as number, status: d.status as OrderStatus,
  paymentStatus: d.paymentStatus as OrderRecord['paymentStatus'], tranId: d.tranId as string, previousTranIds: (d.previousTranIds as string[]) ?? [],
  refundReason: (d.refundReason as RefundReason | undefined) ?? null, createdAt: d.createdAt as Date,
});
const toPayment = (d: Raw): PaymentRecord => ({
  id: d._id.toString(), orderId: String(d.orderId), batchId: String(d.batchId), tranId: d.tranId as string, amount: d.amount as number,
  currency: d.currency as string, status: d.status as PaymentRecord['status'], cardType: (d.cardType as string | undefined) ?? null,
  cropName: d.cropName as string, createdAt: d.createdAt as Date,
});
const isDup = (e: unknown) => (e as { code?: number } | null)?.code === 11000;

const paymentRow = (o: OrderRecord, tranId: string, status: PaymentRecord['status'], extra: Record<string, unknown> = {}) => ({
  orderId: oid(o.id), batchId: oid(o.batchId), tranId, amount: o.totalAmount, currency: 'BDT' as const, status, buyerEmail: o.buyerEmail,
  operatorEmail: o.operatorEmail, cropName: o.cropName, ...extra,
});

export const mongooseOrderRepo: OrderRepo = {
  async create(data) {
    try {
      const doc = await Order.create({ ...data, deliveryDistrict: data.deliveryDistrict as import('./order.model.js').OrderDoc['deliveryDistrict'], batchId: oid(data.batchId) } as Parameters<typeof Order.create>[0]);
      return toOrder(doc.toObject() as unknown as Raw);
    } catch (e) {
      if (isDup(e)) throw new ApiError(409, 'CONFLICT', 'Transaction id collision, please retry');
      throw e;
    }
  },
  async findById(id) {
    return ((d) => (d ? toOrder(d as Raw) : null))(await Order.findById(id).lean());
  },
  async findByAnyTranId(tranId) {
    return ((d) => (d ? toOrder(d as Raw) : null))(await Order.findOne({ $or: [{ tranId }, { previousTranIds: tranId }] }).lean());
  },
  async listForBuyer(email, q) {
    const filter = { buyerEmail: email.toLowerCase(), ...(q.status ? { status: q.status } : {}) };
    const [docs, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
      Order.countDocuments(filter),
    ]);
    return { items: docs.map((d) => toOrder(d as Raw)), total };
  },
  async listForBatch(batchId, q) {
    const filter = { batchId: oid(batchId) };
    const [docs, total] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
      Order.countDocuments(filter),
    ]);
    return { items: docs.map((d) => toOrder(d as Raw)), total };
  },
  async summaryForBatch(batchId) {
    const [r] = await Order.aggregate([
      { $match: { batchId: oid(batchId) } },
      { $group: {
          _id: null, totalOrders: { $sum: 1 },
          kgSold: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$quantityKg', 0] } },
          revenue: { $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$totalAmount', 0] } },
      } },
    ] as never[]);
    return { totalOrders: r?.totalOrders ?? 0, kgSold: r?.kgSold ?? 0, revenue: r?.revenue ?? 0 };
  },
  async listPaymentsForBuyer(email, q) {
    const filter = { buyerEmail: email.toLowerCase(), ...(q.status ? { status: q.status } : {}) };
    const [docs, total] = await Promise.all([
      Payment.find(filter).sort({ createdAt: -1, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
      Payment.countDocuments(filter),
    ]);
    return { items: docs.map((d) => toPayment(d as Raw)), total };
  },
  async hasValidPayment(tranId) {
    return Boolean(await Payment.exists({ tranId, status: 'VALID' }));
  },
  async rotateTranId(orderId, oldTranId, newTranId) {
    try {
      const d = await Order.findOneAndUpdate(
        { _id: orderId, tranId: oldTranId, status: { $in: ['pending', 'failed'] }, paymentStatus: 'unpaid' },
        { $set: { tranId: newTranId, status: 'pending' }, $push: { previousTranIds: oldTranId } },
        { new: true },
      ).lean();
      return d ? toOrder(d as Raw) : null;
    } catch (e) {
      if (isDup(e)) throw new ApiError(409, 'CONFLICT', 'Transaction id collision, please retry');
      throw e;
    }
  },
  async failIfPending(orderId, tranId) {
    const r = await Order.updateOne({ _id: orderId, tranId, status: 'pending', paymentStatus: 'unpaid' }, { $set: { status: 'failed' } });
    return r.modifiedCount === 1;
  },
  async recordNegative(order, tranId, status) {
    // A failure/cancel row never sits next to a VALID row of the same attempt (a late "fail" after success must not pollute the ledger).
    if (!(await Payment.exists({ tranId, status: 'VALID' }))) {
      try { await Payment.create(paymentRow(order, tranId, status)); } catch (e) { if (!isDup(e)) throw e; }
    }
    await Order.updateOne({ _id: order.id, tranId, status: 'pending', paymentStatus: 'unpaid' }, { $set: { status: 'failed' } });
  },
  /**
   * ONE MongoDB transaction (needs a replica set; UNVERIFIED until tests/integration/orders.mongo.integration.test.ts passes in CI):
   *  1. duplicate guard: a VALID row for this tranId already exists -> change nothing.
   *  2. insert the VALID payment row (kept in every outcome; unique {tranId,status}).
   *  3. order already settled by another attempt -> keep the extra payment row, never touch stock.
   *  4. order cancelled while unpaid (batch cancelled/deleted) -> refund_pending(BATCH_CANCELLED).
   *  5. atomic conditional decrement: {_id, status:'open', availableKg >= qty} + $inc -qty (never read-subtract-save).
   *     matched -> order confirmed/paid; not matched -> order cancelled + refund_pending(INVENTORY_UNAVAILABLE), payment row preserved.
   */
  async finalizeValid(order, tranId, gw) {
    const session = await mongoose.startSession();
    try {
      let out: FinalizeOutcome = { result: 'duplicate' };
      await session.withTransaction(async () => {
        if (await Payment.exists({ tranId, status: 'VALID' }).session(session)) { out = { result: 'duplicate' }; return; }
        const cur = await Order.findById(order.id).session(session).lean();
        if (!cur) throw new Error('order vanished during finalize');
        await Payment.create([paymentRow(order, tranId, 'VALID', { checkoutSessionId: gw.checkoutSessionId, paymentIntentId: gw.paymentIntentId })], { session });
        if (cur.paymentStatus !== 'unpaid') { out = { result: 'extra_payment' }; return; }
        const unpaid = { _id: cur._id, paymentStatus: 'unpaid' as const };
        if (cur.status === 'cancelled') {
          await Order.updateOne(unpaid, { $set: { paymentStatus: 'refund_pending', refundReason: 'BATCH_CANCELLED' } }, { session });
          out = { result: 'refund_pending', reason: 'BATCH_CANCELLED' };
          return;
        }
        const reserved = await Batch.findOneAndUpdate(
          { _id: cur.batchId, status: 'open', availableKg: { $gte: cur.quantityKg } },
          { $inc: { availableKg: -cur.quantityKg } },
          { session, new: true },
        ).lean();
        const upd = reserved
          ? await Order.updateOne({ ...unpaid, status: { $in: ['pending', 'failed'] } }, { $set: { status: 'confirmed', paymentStatus: 'paid' } }, { session })
          : await Order.updateOne({ ...unpaid, status: { $in: ['pending', 'failed'] } }, { $set: { status: 'cancelled', paymentStatus: 'refund_pending', refundReason: 'INVENTORY_UNAVAILABLE' } }, { session });
        if (upd.modifiedCount !== 1) throw new Error('order changed during finalize'); // aborts (rolls back the stock decrement and payment row)
        out = reserved ? { result: 'confirmed' } : { result: 'refund_pending', reason: 'INVENTORY_UNAVAILABLE' };
      });
      return out;
    } finally {
      await session.endSession();
    }
  },
};
