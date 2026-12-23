import mongoose, { Types } from 'mongoose';
import { Batch, type BatchDoc } from './batch.model.js';
import { Order } from '../order/order.model.js';
import type { BatchStatus, CropCategory } from '../../config/constants.js';
import { buildBatchListQuery, type BatchListInput } from './batch.query.js';

export interface BatchRecord {
  id: string;
  cropId: string;
  cropName: string;
  category: CropCategory;
  title: string;
  description: string;
  image: string;
  district: string;
  harvestDate: Date;
  totalKg: number;
  availableKg: number;
  pricePerKg: number;
  minOrderKg: number;
  deliveryCharge: number;
  status: BatchStatus;
  operatorName: string;
  operatorEmail: string;
  farmName: string;
  createdAt: Date;
}

export type NewBatch = Omit<BatchRecord, 'id' | 'createdAt' | 'availableKg' | 'status'>;
export type EditPatch = Partial<Pick<BatchRecord, 'title' | 'description' | 'image' | 'district' | 'harvestDate' | 'totalKg' | 'pricePerKg' | 'minOrderKg' | 'deliveryCharge'>>;

export type EditResult =
  | { result: 'ok'; batch: BatchRecord }
  | { result: 'not_found' }
  | { result: 'not_open' }
  | { result: 'below_sold'; soldKg: number }
  | { result: 'min_exceeds_total' };

export type StatusResult = { ok: true; batch: BatchRecord; affectedOrders: number } | { ok: false };

/** Storage port. The Mongoose implementation is exercised by tests/integration (real MongoDB); fakes in tests/support exercise the rules/HTTP layer. */
export interface BatchRepo {
  create(data: NewBatch): Promise<BatchRecord>;
  findById(id: string): Promise<BatchRecord | null>;
  list(q: BatchListInput): Promise<{ items: BatchRecord[]; total: number }>;
  /**
   * Atomic edit of an OPEN batch. If totalKg changes, availableKg is adjusted so sold kg is preserved
   * and the edit is refused when totalKg would drop below sold kg, all in one conditional update.
   */
  applyEdit(id: string, patch: EditPatch): Promise<EditResult>;
  /** Conditional transition (only if the batch is still in `from`) plus the matching order updates, atomically. */
  setStatus(id: string, from: BatchStatus, to: BatchStatus): Promise<StatusResult>;
  /** Refuses if any confirmed/dispatched/delivered order exists; otherwise cancels unpaid orders and deletes. */
  deleteIfAllowed(id: string): Promise<'deleted' | 'blocked' | 'not_found'>;
  countByCrop(cropId: string): Promise<number>;
  /** Keeps denormalised crop name/category on batches in step with an admin edit of the crop. */
  syncCropSnapshot(cropId: string, snapshot: { cropName?: string; category?: CropCategory }): Promise<void>;
}

type Raw = Record<string, unknown> & { _id: { toString(): string } };
export const toBatchRecord = (d: Raw): BatchRecord => ({
  id: d._id.toString(),
  cropId: String(d.cropId),
  cropName: d.cropName as string,
  category: d.category as CropCategory,
  title: d.title as string,
  description: d.description as string,
  image: d.image as string,
  district: d.district as string,
  harvestDate: d.harvestDate as Date,
  totalKg: d.totalKg as number,
  availableKg: d.availableKg as number,
  pricePerKg: d.pricePerKg as number,
  minOrderKg: d.minOrderKg as number,
  deliveryCharge: d.deliveryCharge as number,
  status: d.status as BatchStatus,
  operatorName: d.operatorName as string,
  operatorEmail: d.operatorEmail as string,
  farmName: d.farmName as string,
  createdAt: d.createdAt as Date,
});

const oid = (s: string) => new Types.ObjectId(s);

/**
 * Builds the pipeline-style update for an edit. String values are wrapped in $literal because inside an update
 * pipeline a string starting with "$" would otherwise be read as a field path (e.g. a title like "$5 off").
 */
export function buildEditUpdate(id: string, patch: EditPatch) {
  const lit = (v: unknown) => (typeof v === 'string' ? { $literal: v } : v);
  const set: Record<string, unknown> = { updatedAt: '$$NOW' };
  for (const [k, v] of Object.entries(patch)) set[k] = lit(v);
  const effTotal = patch.totalKg ?? '$totalKg';
  const effMin = patch.minOrderKg ?? '$minOrderKg';
  const soldExpr = { $subtract: ['$totalKg', '$availableKg'] };
  if (patch.totalKg !== undefined) set.availableKg = { $subtract: [patch.totalKg, soldExpr] };
  const filter = {
    _id: oid(id),
    status: 'open',
    $expr: { $and: [{ $lte: [effMin, effTotal] }, { $gte: [effTotal, soldExpr] }] },
  };
  return { filter, pipeline: [{ $set: set }] };
}

export const mongooseBatchRepo: BatchRepo = {
  async create(data) {
    const d = await Batch.create({ ...data, district: data.district as BatchDoc['district'], cropId: oid(data.cropId), availableKg: data.totalKg, status: 'open' } as Parameters<typeof Batch.create>[0]);
    return toBatchRecord(d.toObject() as unknown as Raw);
  },
  async findById(id) {
    const d = await Batch.findById(id).lean();
    return d ? toBatchRecord(d as unknown as Raw) : null;
  },
  async list(q) {
    const { filter, pipeline } = buildBatchListQuery(q);
    const [total, docs] = await Promise.all([Batch.countDocuments(filter), Batch.aggregate(pipeline as never[])]);
    return { items: docs.map((d) => toBatchRecord(d as Raw)), total };
  },
  async applyEdit(id, patch) {
    const { filter, pipeline } = buildEditUpdate(id, patch);
    const updated = await Batch.collection.findOneAndUpdate(filter, pipeline, { returnDocument: 'after' });
    if (updated) return { result: 'ok', batch: toBatchRecord(updated as unknown as Raw) };
    const cur = await Batch.findById(id).lean();
    if (!cur) return { result: 'not_found' };
    if (cur.status !== 'open') return { result: 'not_open' };
    const sold = cur.totalKg - cur.availableKg;
    const total = patch.totalKg ?? cur.totalKg;
    if (total < sold) return { result: 'below_sold', soldKg: sold };
    if ((patch.minOrderKg ?? cur.minOrderKg) > total) return { result: 'min_exceeds_total' };
    return { result: 'not_open' }; // lost a race with a status change
  },
  async setStatus(id, from, to) {
    const session = await mongoose.startSession();
    try {
      let out: StatusResult = { ok: false };
      await session.withTransaction(async () => {
        const b = await Batch.findOneAndUpdate({ _id: id, status: from }, { $set: { status: to } }, { new: true, session }).lean();
        if (!b) { out = { ok: false }; return; }
        let affected = 0;
        if (to === 'dispatched') {
          affected = (await Order.updateMany({ batchId: id, status: 'confirmed' }, { $set: { status: 'dispatched' } }, { session })).modifiedCount;
        } else if (to === 'delivered') {
          affected = (await Order.updateMany({ batchId: id, status: 'dispatched' }, { $set: { status: 'delivered' } }, { session })).modifiedCount;
        } else if (to === 'cancelled') {
          affected = (await Order.updateMany({ batchId: id, status: 'confirmed' }, { $set: { status: 'cancelled', paymentStatus: 'refund_pending', refundReason: 'BATCH_CANCELLED' } }, { session })).modifiedCount;
          await Order.updateMany({ batchId: id, status: { $in: ['pending', 'failed'] } }, { $set: { status: 'cancelled' } }, { session });
        }
        out = { ok: true, batch: toBatchRecord(b as unknown as Raw), affectedOrders: affected };
      });
      return out;
    } finally {
      await session.endSession();
    }
  },
  async deleteIfAllowed(id) {
    const session = await mongoose.startSession();
    try {
      let out: 'deleted' | 'blocked' | 'not_found' = 'not_found';
      await session.withTransaction(async () => {
        if (!(await Batch.exists({ _id: id }).session(session))) { out = 'not_found'; return; }
        const blocking = await Order.exists({ batchId: id, status: { $in: ['confirmed', 'dispatched', 'delivered'] } }).session(session);
        if (blocking) { out = 'blocked'; return; }
        await Order.updateMany({ batchId: id, status: { $in: ['pending', 'failed'] } }, { $set: { status: 'cancelled' } }, { session });
        await Batch.deleteOne({ _id: id }, { session });
        out = 'deleted';
      });
      return out;
    } finally {
      await session.endSession();
    }
  },
  countByCrop: (cropId) => Batch.countDocuments({ cropId: oid(cropId) }),
  async syncCropSnapshot(cropId, snapshot) {
    const set = Object.fromEntries(Object.entries(snapshot).filter(([, v]) => v !== undefined));
    if (Object.keys(set).length) await Batch.updateMany({ cropId: oid(cropId) }, { $set: set });
  },
};
