import mongoose, { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { mongooseCropRepo } from '../../src/modules/crop/crop.repo.js';
import { mongooseBatchRepo, type NewBatch } from '../../src/modules/batch/batch.repo.js';
import { Batch } from '../../src/modules/batch/batch.model.js';
import { Order } from '../../src/modules/order/order.model.js';
import { Crop } from '../../src/modules/crop/crop.model.js';
import { parseDhakaDate } from '../../src/utils/dhakaDate.js';
import { connectTestDb, dropAndDisconnect, hasMongo } from './setup.js';

/**
 * Crops + batches repositories on a REAL MongoDB replica set (aggregation pipelines, pipeline-style updates, transactions).
 * STATUS: WRITTEN, UNVERIFIED. Skipped unless TEST_MONGODB_URI is set (GitHub Actions workflow). A skipped test is NOT a pass.
 */
const pd = (s: string): Date => parseDhakaDate(s) as Date;
const NOW = new Date('2026-12-19T08:00:00Z');
const newBatch = (cropId: string, o: Partial<NewBatch> = {}): NewBatch => ({
  cropId, cropName: 'Himsagar Mango', category: 'Fruit', title: 'Rajshahi Himsagar harvest', description: 'Sweet tree-ripened mangoes from our orchard.',
  image: 'https://images.example.com/m.jpg', district: 'Rajshahi', harvestDate: pd('2027-01-10'), totalKg: 100, pricePerKg: 120, minOrderKg: 5,
  deliveryCharge: 60, operatorName: 'Op', operatorEmail: 'op@example.com', farmName: 'Green Farm', ...o,
});
const order = (batchId: string, status: string, paymentStatus: string) => ({
  batchId, batchTitle: 't', cropName: 'c', image: 'https://i.example.com/a.jpg', harvestDate: pd('2027-01-10'), operatorEmail: 'op@example.com', farmName: 'f',
  buyerName: 'b', buyerEmail: 'b@example.com', buyerPhone: '01712345678', deliveryAddress: 'House 1, Road 2', deliveryDistrict: 'Dhaka', quantityKg: 5,
  pricePerKg: 120, deliveryCharge: 60, totalAmount: 660, status, paymentStatus, tranId: `T${Math.random()}`,
});

describe.skipIf(!hasMongo)('crop and batch repositories (real MongoDB replica set)', () => {
  beforeAll(async () => { await connectTestDb(); await Crop.init(); await Batch.init(); await Order.init(); });
  afterAll(dropAndDisconnect);
  beforeEach(async () => { await Promise.all([Crop.deleteMany({}), Batch.deleteMany({}), Order.deleteMany({})]); });

  const mkCrop = (name = 'Himsagar Mango', category: 'Fruit' | 'Fish' = 'Fruit') => mongooseCropRepo.create({ name, category, image: 'https://i.example.com/c.jpg', season: null, description: null, isActive: true });

  describe('crops', () => {
    it('case-insensitive unique name: a duplicate differing only by case -> ApiError 409', async () => {
      await mkCrop('Himsagar Mango');
      await expect(mkCrop('himsagar mango')).rejects.toMatchObject({ status: 409 });
    });
    it('list: filters, case-insensitive search, pagination, batchCount via $lookup', async () => {
      const mango = await mkCrop('Mango');
      await mkCrop('Hilsa', 'Fish');
      await mongooseBatchRepo.create(newBatch(mango.id));
      await mongooseBatchRepo.create(newBatch(mango.id));
      const all = await mongooseCropRepo.list({ status: 'all', page: 1, limit: 10, withBatchCount: true });
      expect(all.total).toBe(2);
      expect(all.items.find((c) => c.name === 'Mango')?.batchCount).toBe(2);
      expect((await mongooseCropRepo.list({ status: 'all', category: 'Fish', page: 1, limit: 10 })).items.map((c) => c.name)).toEqual(['Hilsa']);
      expect((await mongooseCropRepo.list({ status: 'all', search: 'MAN.', page: 1, limit: 10 })).total).toBe(0); // regex-escaped
      expect((await mongooseCropRepo.list({ status: 'all', search: 'man', page: 1, limit: 10 })).total).toBe(1);
      expect((await mongooseCropRepo.list({ status: 'all', page: 2, limit: 1 })).items).toHaveLength(1);
    });
  });

  describe('batch list pipeline', () => {
    const list = (o: Partial<Parameters<typeof mongooseBatchRepo.list>[0]> = {}) => mongooseBatchRepo.list({ status: 'open', sort: 'latest', page: 1, limit: 9, now: NOW, ...o });
    it('search (title OR crop name), category, district, regex characters are literal', async () => {
      const mango = await mkCrop('Mango');
      const hilsa = await mkCrop('Hilsa', 'Fish');
      await mongooseBatchRepo.create(newBatch(mango.id, { title: 'Early mango lot', cropName: 'Mango' }));
      await mongooseBatchRepo.create(newBatch(hilsa.id, { title: 'Padma catch', cropName: 'Hilsa', category: 'Fish', district: 'Barishal' }));
      expect((await list({ search: 'hilsa' })).total).toBe(1);
      expect((await list({ search: 'MANGO' })).total).toBe(1);
      expect((await list({ search: '.*' })).total).toBe(0);
      expect((await list({ category: 'Fish' })).total).toBe(1);
      expect((await list({ district: 'Barishal' })).items[0]?.title).toBe('Padma catch');
    });
    it('price sorts and pagination are stable with ties (no duplicates or gaps across pages)', async () => {
      const c = await mkCrop();
      for (let i = 0; i < 25; i++) await mongooseBatchRepo.create(newBatch(c.id, { title: `Lot number ${i}`, pricePerKg: 100 + (i % 3) }));
      for (const sort of ['price-asc', 'price-desc', 'harvest-asc', 'latest'] as const) {
        const ids: string[] = [];
        for (let p = 1; p <= 3; p++) ids.push(...(await list({ sort, page: p, limit: 10 })).items.map((b) => b.id));
        expect(new Set(ids).size, sort).toBe(25);
      }
      const asc = (await list({ sort: 'price-asc', limit: 25 })).items.map((b) => b.pricePerKg);
      expect(asc).toEqual([...asc].sort((a, b) => a - b));
    });
    it('harvest-asc: upcoming first, open-but-expired last', async () => {
      const c = await mkCrop();
      await mongooseBatchRepo.create(newBatch(c.id, { title: 'Expired lot one', harvestDate: pd('2026-12-01') }));
      await mongooseBatchRepo.create(newBatch(c.id, { title: 'Today lot (still open)', harvestDate: pd('2026-12-19') }));
      await mongooseBatchRepo.create(newBatch(c.id, { title: 'Later lot', harvestDate: pd('2027-03-01') }));
      expect((await list({ sort: 'harvest-asc' })).items.map((b) => b.title)).toEqual(['Today lot (still open)', 'Later lot', 'Expired lot one']);
    });
    it('only the scoped status/operator are returned; inStock hides sold-out batches', async () => {
      const c = await mkCrop();
      const a = await mongooseBatchRepo.create(newBatch(c.id));
      await mongooseBatchRepo.create(newBatch(c.id, { operatorEmail: 'other@example.com' }));
      await Batch.updateOne({ _id: a.id }, { availableKg: 0 });
      expect((await list({ operatorEmail: 'op@example.com' })).total).toBe(1);
      expect((await list({ inStock: true })).total).toBe(1);
      expect((await list({ status: 'cancelled' })).total).toBe(0);
    });
  });

  describe('applyEdit (pipeline update, atomic)', () => {
    it('adjusts availableKg to preserve sold kg; refuses totalKg below sold kg; refuses non-open; refuses min > total', async () => {
      const c = await mkCrop();
      const b = await mongooseBatchRepo.create(newBatch(c.id));
      await Batch.updateOne({ _id: b.id }, { availableKg: 70 }); // 30 sold
      const ok = await mongooseBatchRepo.applyEdit(b.id, { totalKg: 150 });
      expect(ok).toMatchObject({ result: 'ok', batch: { totalKg: 150, availableKg: 120 } });
      expect(await mongooseBatchRepo.applyEdit(b.id, { totalKg: 20 })).toEqual({ result: 'below_sold', soldKg: 30 });
      expect((await mongooseBatchRepo.applyEdit(b.id, { minOrderKg: 151 })).result).toBe('min_exceeds_total');
      await Batch.updateOne({ _id: b.id }, { status: 'dispatched' });
      expect((await mongooseBatchRepo.applyEdit(b.id, { pricePerKg: 1 })).result).toBe('not_open');
      expect((await mongooseBatchRepo.applyEdit(new Types.ObjectId().toString(), { pricePerKg: 1 })).result).toBe('not_found');
    });
    it('strings starting with $ are stored literally (no field-path interpretation)', async () => {
      const c = await mkCrop();
      const b = await mongooseBatchRepo.create(newBatch(c.id));
      const res = await mongooseBatchRepo.applyEdit(b.id, { title: '$totalKg', description: '$$ROOT is not a variable' });
      expect(res).toMatchObject({ result: 'ok', batch: { title: '$totalKg', description: '$$ROOT is not a variable' } });
      expect((await Batch.findById(b.id))!.title).toBe('$totalKg');
    });
    it('concurrent edit vs. a sale: the guard keeps availableKg >= 0 and totalKg >= sold kg', async () => {
      const c = await mkCrop();
      const b = await mongooseBatchRepo.create(newBatch(c.id));
      await Batch.updateOne({ _id: b.id }, { availableKg: 50 }); // 50 sold
      const results = await Promise.all([40, 60, 30, 100, 55].map((totalKg) => mongooseBatchRepo.applyEdit(b.id, { totalKg })));
      const doc = (await Batch.findById(b.id))!;
      expect(doc.availableKg).toBeGreaterThanOrEqual(0);
      expect(doc.totalKg - doc.availableKg).toBe(50);
      expect(results.filter((r) => r.result === 'below_sold')).toHaveLength(2);
    });
  });

  describe('setStatus and deleteIfAllowed (transactions)', () => {
    const seed = async () => {
      const c = await mkCrop();
      const b = await mongooseBatchRepo.create(newBatch(c.id));
      await Order.create([order(b.id, 'confirmed', 'paid'), order(b.id, 'confirmed', 'paid'), order(b.id, 'pending', 'unpaid'), order(b.id, 'failed', 'unpaid')]);
      return b;
    };
    it('dispatch then deliver update confirmed orders only', async () => {
      const b = await seed();
      expect(await mongooseBatchRepo.setStatus(b.id, 'open', 'dispatched')).toMatchObject({ ok: true, affectedOrders: 2 });
      expect(await Order.countDocuments({ status: 'dispatched' })).toBe(2);
      expect(await mongooseBatchRepo.setStatus(b.id, 'dispatched', 'delivered')).toMatchObject({ ok: true, affectedOrders: 2 });
      expect(await Order.countDocuments({ status: 'delivered' })).toBe(2);
      expect(await Order.countDocuments({ status: 'pending' })).toBe(1);
    });
    it('cancel: confirmed -> cancelled + refund_pending; pending/failed -> cancelled (still unpaid)', async () => {
      const b = await seed();
      expect(await mongooseBatchRepo.setStatus(b.id, 'open', 'cancelled')).toMatchObject({ ok: true, affectedOrders: 2 });
      expect(await Order.countDocuments({ status: 'cancelled', paymentStatus: 'refund_pending' })).toBe(2);
      expect(await Order.countDocuments({ status: 'cancelled', paymentStatus: 'unpaid' })).toBe(2);
    });
    it('conditional: a stale "from" status changes nothing', async () => {
      const b = await seed();
      await mongooseBatchRepo.setStatus(b.id, 'open', 'dispatched');
      expect(await mongooseBatchRepo.setStatus(b.id, 'open', 'cancelled')).toEqual({ ok: false });
      expect(await Order.countDocuments({ status: 'cancelled' })).toBe(0);
    });
    it('two concurrent transitions: exactly one wins', async () => {
      const b = await seed();
      const r = await Promise.all([mongooseBatchRepo.setStatus(b.id, 'open', 'dispatched'), mongooseBatchRepo.setStatus(b.id, 'open', 'cancelled')]);
      expect(r.filter((x) => x.ok)).toHaveLength(1);
    });
    it('deleteIfAllowed blocks with paid orders and changes nothing; deletes (cancelling unpaid orders) otherwise', async () => {
      const b = await seed();
      expect(await mongooseBatchRepo.deleteIfAllowed(b.id)).toBe('blocked');
      expect(await Batch.countDocuments({ _id: b.id })).toBe(1);
      expect(await Order.countDocuments({ status: 'pending' })).toBe(1);
      await Order.deleteMany({ status: 'confirmed' });
      expect(await mongooseBatchRepo.deleteIfAllowed(b.id)).toBe('deleted');
      expect(await Batch.countDocuments({})).toBe(0);
      expect(await Order.countDocuments({ status: 'cancelled', paymentStatus: 'unpaid' })).toBe(2);
      expect(await mongooseBatchRepo.deleteIfAllowed(b.id)).toBe('not_found');
    });
  });

  describe('crop snapshot and counts', () => {
    it('syncCropSnapshot updates only that crop’s batches; countByCrop counts them', async () => {
      const a = await mkCrop('Mango');
      const b = await mkCrop('Hilsa', 'Fish');
      await mongooseBatchRepo.create(newBatch(a.id, { cropName: 'Mango' }));
      await mongooseBatchRepo.create(newBatch(b.id, { cropName: 'Hilsa', category: 'Fish' }));
      await mongooseBatchRepo.syncCropSnapshot(a.id, { cropName: 'King Mango' });
      expect((await Batch.find({ cropId: a.id }))[0]!.cropName).toBe('King Mango');
      expect((await Batch.find({ cropId: b.id }))[0]!.cropName).toBe('Hilsa');
      expect(await mongooseBatchRepo.countByCrop(a.id)).toBe(1);
    });
  });
});
void mongoose;
