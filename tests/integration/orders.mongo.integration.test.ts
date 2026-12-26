import mongoose, { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Batch } from '../../src/modules/batch/batch.model.js';
import { Crop } from '../../src/modules/crop/crop.model.js';
import { mongooseBatchRepo } from '../../src/modules/batch/batch.repo.js';
import { Order } from '../../src/modules/order/order.model.js';
import { mongooseOrderRepo, type OrderRecord } from '../../src/modules/order/order.repo.js';
import { Payment } from '../../src/modules/payment/payment.model.js';
import { generateTranId } from '../../src/modules/payment/payment.logic.js';
import { parseDhakaDate } from '../../src/utils/dhakaDate.js';
import { connectTestDb, dropAndDisconnect, hasMongo } from './setup.js';

/**
 * Orders / payments / inventory on a REAL MongoDB REPLICA SET (transactions, unique indexes, atomic conditional updates, concurrency).
 * STATUS: WRITTEN, UNVERIFIED. Skipped unless TEST_MONGODB_URI is set (GitHub Actions). A skipped test is NOT a pass. No JavaScript stand-in is used here.
 */
const repo = mongooseOrderRepo;
const pd = (s: string): Date => parseDhakaDate(s) as Date;

describe.skipIf(!hasMongo)('orders, payments and inventory (real MongoDB replica set)', () => {
  beforeAll(async () => { await connectTestDb(); await Promise.all([Crop.init(), Batch.init(), Order.init(), Payment.init()]); });
  afterAll(dropAndDisconnect);
  beforeEach(async () => { await Promise.all([Crop.deleteMany({}), Batch.deleteMany({}), Order.deleteMany({}), Payment.deleteMany({})]); });

  const mkBatch = async (availableKg = 100, status: 'open' | 'dispatched' | 'cancelled' = 'open') => {
    const crop = await Crop.create({ name: `Mango ${Math.random()}`, category: 'Fruit', image: 'https://i.example.com/c.jpg' });
    const doc = await Batch.create({
      cropId: crop._id, cropName: crop.name, category: 'Fruit', title: 'Rajshahi Himsagar harvest', description: 'Sweet tree-ripened mangoes from our orchard.',
      image: 'https://i.example.com/m.jpg', district: 'Rajshahi', harvestDate: pd('2027-01-10'), totalKg: 100, availableKg, pricePerKg: 120, minOrderKg: 5, deliveryCharge: 60,
      status, operatorName: 'Op', operatorEmail: 'op@example.com', farmName: 'Green Farm',
    });
    return { id: doc._id.toString(), title: doc.title };
  };
  const mkOrder = (batch: { id: string; title: string }, quantityKg = 10, email = 'buyer@example.com', tranId = generateTranId()): Promise<OrderRecord> =>
    repo.create({
      batchId: batch.id, batchTitle: batch.title, cropName: 'Mango', image: 'https://i.example.com/m.jpg', harvestDate: pd('2027-01-10'), operatorEmail: 'op@example.com',
      farmName: 'Green Farm', buyerName: 'Buyer', buyerEmail: email, buyerPhone: '01712345678', deliveryAddress: 'House 12, Road 5', deliveryDistrict: 'Dhaka',
      quantityKg, pricePerKg: 120, deliveryCharge: 60, totalAmount: quantityKg * 120 + 60, tranId,
    });
  const avail = async (id: string) => (await Batch.findById(id))!.availableKg;
  const gw = (n = 1) => ({ checkoutSessionId: `cs_test_${n}`, paymentIntentId: `pi_test_${n}` });

  describe('indexes and uniqueness', () => {
    it('tranId is unique across orders; {tranId,status} unique across payments', async () => {
      const b = await mkBatch(); const o = await mkOrder(b);
      await expect(mkOrder(b, 10, 'x@example.com', o.tranId)).rejects.toMatchObject({ status: 409 });
      await Payment.create({ orderId: o.id, batchId: b.id, tranId: o.tranId, amount: 1260, status: 'VALID', buyerEmail: 'buyer@example.com', operatorEmail: 'op@example.com', cropName: 'Mango' });
      await expect(Payment.create({ orderId: o.id, batchId: b.id, tranId: o.tranId, amount: 1260, status: 'VALID', buyerEmail: 'buyer@example.com', operatorEmail: 'op@example.com', cropName: 'Mango' })).rejects.toMatchObject({ code: 11000 });
    });
    it('Mongoose rejects non-positive money and negative stock at the model level', async () => {
      const b = await mkBatch();
      await expect(mkOrder(b, 0)).rejects.toBeTruthy();
      await expect(Batch.updateOne({ _id: b.id }, { availableKg: -1 }, { runValidators: true })).rejects.toBeTruthy();
    });
  });

  describe('finalizeValid (transaction + atomic conditional update)', () => {
    it('confirms, deducts stock once, stores the VALID payment', async () => {
      const b = await mkBatch(); const o = await mkOrder(b, 10);
      expect(await repo.finalizeValid(o, o.tranId, gw())).toEqual({ result: 'confirmed' });
      expect(await avail(b.id)).toBe(90);
      expect(await Order.findById(o.id).lean()).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
      expect(await Payment.countDocuments({ tranId: o.tranId, status: 'VALID' })).toBe(1);
    });
    it('duplicate callback delivered sequentially: one deduction, one payment', async () => {
      const b = await mkBatch(); const o = await mkOrder(b, 10);
      const results = [];
      for (let i = 0; i < 4; i++) results.push((await repo.finalizeValid(o, o.tranId, gw())).result);
      expect(results).toEqual(['confirmed', 'duplicate', 'duplicate', 'duplicate']);
      expect(await avail(b.id)).toBe(90);
      expect(await Payment.countDocuments({})).toBe(1);
    });
    it('SIMULTANEOUS duplicate callbacks (20 in parallel): exactly one deduction and one payment row', async () => {
      const b = await mkBatch(); const o = await mkOrder(b, 10);
      const out = await Promise.all(Array.from({ length: 20 }, () => repo.finalizeValid(o, o.tranId, gw())));
      expect(out.filter((r) => r.result === 'confirmed')).toHaveLength(1);
      expect(await avail(b.id)).toBe(90);
      expect(await Payment.countDocuments({ status: 'VALID' })).toBe(1);
      expect(await Order.findById(o.id).lean()).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    });
    it('LAST-KG RACE: 12 buyers x 10 kg pay for 30 kg at once -> exactly 3 confirmed, 9 refund_pending, stock 0 (never negative), all 12 payments kept', async () => {
      const b = await mkBatch(30);
      const orders = await Promise.all(Array.from({ length: 12 }, (_, i) => mkOrder(b, 10, `b${i}@example.com`)));
      const out = await Promise.all(orders.map((o, i) => repo.finalizeValid(o, o.tranId, gw(i))));
      expect(out.filter((r) => r.result === 'confirmed')).toHaveLength(3);
      expect(out.filter((r) => r.result === 'refund_pending')).toHaveLength(9);
      expect(await avail(b.id)).toBe(0);
      expect(await Order.countDocuments({ status: 'confirmed', paymentStatus: 'paid' })).toBe(3);
      expect(await Order.countDocuments({ status: 'cancelled', paymentStatus: 'refund_pending', refundReason: 'INVENTORY_UNAVAILABLE' })).toBe(9);
      expect(await Payment.countDocuments({ status: 'VALID' })).toBe(12);
    });
    it('insufficient stock: refund_pending(INVENTORY_UNAVAILABLE), payment preserved, stock unchanged', async () => {
      const b = await mkBatch(4); const o = await mkOrder(b, 10);
      expect(await repo.finalizeValid(o, o.tranId, gw())).toEqual({ result: 'refund_pending', reason: 'INVENTORY_UNAVAILABLE' });
      expect(await avail(b.id)).toBe(4);
      expect(await Order.findById(o.id).lean()).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending', refundReason: 'INVENTORY_UNAVAILABLE' });
      expect(await Payment.findOne({ tranId: o.tranId }).lean()).toMatchObject({ status: 'VALID', amount: 1260 });
    });
    it.each(['dispatched', 'cancelled'] as const)('batch %s at payment time: refund_pending, stock unchanged', async (status) => {
      const b = await mkBatch(100, status); const o = await mkOrder(b, 10);
      expect((await repo.finalizeValid(o, o.tranId, gw())).result).toBe('refund_pending');
      expect(await avail(b.id)).toBe(100);
    });
    it('order cancelled while unpaid (batch cancelled) then paid late: refund_pending(BATCH_CANCELLED)', async () => {
      const b = await mkBatch(); const o = await mkOrder(b, 10);
      await mongooseBatchRepo.setStatus(b.id, 'open', 'cancelled');
      expect(await repo.finalizeValid(o, o.tranId, gw())).toEqual({ result: 'refund_pending', reason: 'BATCH_CANCELLED' });
      expect(await Payment.countDocuments({ status: 'VALID' })).toBe(1);
    });
    it('second VALID payment for an already-paid order (two attempts both paid): recorded, stock deducted only once', async () => {
      const b = await mkBatch(); const o = await mkOrder(b, 10);
      await repo.finalizeValid(o, o.tranId, gw(1));
      const rotated = (await repo.rotateTranId(o.id, o.tranId, generateTranId()))
      expect(rotated).toBeNull(); // paid orders cannot rotate
      const o2 = { ...o, tranId: 'KH-OTHER-ATTEMPT' };
      expect((await repo.finalizeValid(o2, 'KH-OTHER-ATTEMPT', gw(2))).result).toBe('extra_payment');
      expect(await avail(b.id)).toBe(90);
      expect(await Payment.countDocuments({ status: 'VALID' })).toBe(2);
    });
    it('race between batch cancellation and payment confirmation: consistent end state, never confirmed on a cancelled batch', async () => {
      for (let round = 0; round < 10; round++) {
        await Promise.all([Batch.deleteMany({}), Order.deleteMany({}), Payment.deleteMany({})]);
        const b = await mkBatch(100); const o = await mkOrder(b, 10);
        const [fin] = await Promise.all([repo.finalizeValid(o, o.tranId, gw()), mongooseBatchRepo.setStatus(b.id, 'open', 'cancelled')]);
        const ord = (await Order.findById(o.id).lean())!;
        expect(ord.status).toBe('cancelled'); // cancelled either way: confirmed-then-refund-marked, or refund_pending directly
        expect(['refund_pending', 'unpaid']).toContain(ord.paymentStatus);
        if (fin.result === 'confirmed') expect(ord.paymentStatus).toBe('refund_pending'); // paid, then the batch cancel marked the refund
        expect(await Payment.countDocuments({ status: 'VALID' })).toBe(1);
        expect(await avail(b.id)).toBeGreaterThanOrEqual(0);
      }
    });
    it('TRANSACTION ROLLBACK: a failure after the stock decrement leaves stock, order and payments untouched', async () => {
      const b = await mkBatch(); const o = await mkOrder(b, 10);
      await Order.updateOne({ _id: o.id }, { $set: { status: 'delivered' } }); // makes the final guarded order update match nothing -> service aborts
      await expect(repo.finalizeValid(o, o.tranId, gw())).rejects.toThrow();
      expect(await avail(b.id)).toBe(100); // decrement rolled back
      expect(await Payment.countDocuments({})).toBe(0); // payment row rolled back
      expect(await Order.findById(o.id).lean()).toMatchObject({ status: 'delivered', paymentStatus: 'unpaid' });
    });
  });

  describe('retry, failure and ledger', () => {
    it('rotateTranId: conditional on the current tranId; two simultaneous retries -> exactly one wins; history preserved', async () => {
      const b = await mkBatch(); const o = await mkOrder(b, 10);
      const [r1, r2] = await Promise.all([repo.rotateTranId(o.id, o.tranId, generateTranId()), repo.rotateTranId(o.id, o.tranId, generateTranId())]);
      expect([r1, r2].filter(Boolean)).toHaveLength(1);
      const cur = (await Order.findById(o.id).lean())!;
      expect(cur.previousTranIds).toEqual([o.tranId]);
      expect(await repo.findByAnyTranId(o.tranId)).toMatchObject({ id: o.id });
    });
    it('failIfPending / recordNegative: pending->failed only for the current tranId, ledger row deduped, never next to a VALID row', async () => {
      const b = await mkBatch(); const o = await mkOrder(b, 10);
      await repo.recordNegative(o, o.tranId, 'FAILED');
      await repo.recordNegative(o, o.tranId, 'FAILED');
      expect(await Payment.countDocuments({ status: 'FAILED' })).toBe(1);
      expect((await Order.findById(o.id).lean())!.status).toBe('failed');
      const o2 = await mkOrder(b, 10);
      await repo.finalizeValid(o2, o2.tranId, gw());
      await repo.recordNegative(o2, o2.tranId, 'CANCELLED');
      expect(await Payment.countDocuments({ tranId: o2.tranId })).toBe(1);
      expect((await Order.findById(o2.id).lean())!.status).toBe('confirmed');
    });
    it('failed payments and cancellations never deduct stock', async () => {
      const b = await mkBatch(); const o = await mkOrder(b, 10);
      await repo.recordNegative(o, o.tranId, 'CANCELLED');
      expect(await avail(b.id)).toBe(100);
    });
  });

  describe('queries', () => {
    it('buyer lists are scoped and paginated; batch summary counts paid orders only; payments list is the buyer\'s own', async () => {
      const b = await mkBatch(); const mine = await mkOrder(b, 10); await mkOrder(b, 6, 'other@example.com');
      await repo.finalizeValid(mine, mine.tranId, gw());
      expect((await repo.listForBuyer('buyer@example.com', { page: 1, limit: 10 })).total).toBe(1);
      expect((await repo.listForBatch(b.id, { page: 1, limit: 1 })).items).toHaveLength(1);
      expect(await repo.summaryForBatch(b.id)).toEqual({ totalOrders: 2, kgSold: 10, revenue: 1260 });
      expect((await repo.listPaymentsForBuyer('buyer@example.com', { page: 1, limit: 10 })).total).toBe(1);
      expect((await repo.listPaymentsForBuyer('other@example.com', { page: 1, limit: 10 })).total).toBe(0);
    });
  });
});
void mongoose; void Types;
