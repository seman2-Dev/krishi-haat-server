import { Aggregator, Query } from 'mingo';
import { Types } from 'mongoose';
import { ApiError } from '../../src/utils/ApiError.js';
import { buildBatchListQuery } from '../../src/modules/batch/batch.query.js';
import { buildEditUpdate, type BatchRecord, type BatchRepo, type EditPatch } from '../../src/modules/batch/batch.repo.js';
import { buildCropFilter, type CropRecord, type CropRepo } from '../../src/modules/crop/crop.repo.js';
import { canTransition } from '../../src/modules/batch/batch.rules.js';

/**
 * IN-MEMORY FAKES of the storage ports. EVIDENCE LEVEL: they exercise the service rules, validation, auth and HTTP layer.
 * The list/search/sort/pagination pipeline built by the REAL buildBatchListQuery() is executed with `mingo`
 * (a JavaScript implementation of MongoDB operators) — that is NOT MongoDB. The Mongoose repos are covered by tests/integration (unverified).
 */
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export interface FakeStore { crops: Row[]; batches: Row[]; orders: Row[]; payments: Row[] }
export const emptyStore = (): FakeStore => ({ crops: [], batches: [], orders: [], payments: [] });

let tick = 0;
const nextCreatedAt = () => new Date(Date.UTC(2026, 0, 1) + ++tick * 60_000);
const newId = () => new Types.ObjectId().toString();

const clone = <T>(v: T): T => structuredClone(v);

export function createFakeCropRepo(store: FakeStore): CropRepo {
  const toRec = (r: Row, withCount: boolean): CropRecord => ({
    id: r._id, name: r.name, category: r.category, image: r.image, season: r.season ?? null, description: r.description ?? null,
    isActive: r.isActive, createdAt: r.createdAt,
    ...(withCount ? { batchCount: store.batches.filter((b) => b.cropId === r._id).length } : {}),
  });
  const dup = (name: string, exceptId?: string) => store.crops.some((c) => c._id !== exceptId && c.name.toLowerCase() === name.toLowerCase());
  return {
    async list(q) {
      const matched = new Query(buildCropFilter(q) as never).find(store.crops).all() as Row[];
      matched.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a._id.localeCompare(b._id));
      return { items: matched.slice((q.page - 1) * q.limit, q.page * q.limit).map((r) => toRec(r, Boolean(q.withBatchCount))), total: matched.length };
    },
    async findById(id) { const r = store.crops.find((c) => c._id === id); return r ? toRec(r, false) : null; },
    async create(data) {
      if (dup(data.name)) throw new ApiError(409, 'CONFLICT', 'A crop with this name already exists');
      const row = { _id: newId(), ...data, createdAt: nextCreatedAt() };
      store.crops.push(row);
      return toRec(row, false);
    },
    async update(id, patch) {
      const row = store.crops.find((c) => c._id === id);
      if (!row) return null;
      if (patch.name && dup(patch.name, id)) throw new ApiError(409, 'CONFLICT', 'A crop with this name already exists');
      Object.assign(row, patch);
      return toRec(row, false);
    },
    async delete(id) { store.crops = store.crops.filter((c) => c._id !== id); },
  };
}

export function createFakeBatchRepo(store: FakeStore): BatchRepo {
  const toRec = (r: Row): BatchRecord => clone({ ...r, id: r._id }) as BatchRecord;
  return {
    async create(data) {
      const row = { _id: newId(), ...data, availableKg: data.totalKg, status: 'open', createdAt: nextCreatedAt() };
      store.batches.push(row);
      return toRec(row);
    },
    async findById(id) { const r = store.batches.find((b) => b._id === id); return r ? toRec(r) : null; },
    async list(q) {
      const { filter, pipeline } = buildBatchListQuery(q);
      const total = (new Query(filter as never).find(store.batches).all() as Row[]).length;
      const rows = new Aggregator(pipeline as never).run(store.batches) as Row[];
      return { items: rows.map(toRec), total };
    },
    async applyEdit(id, patch: EditPatch) {
      // The REAL conditional update is built (and unit-tested) by buildEditUpdate; here the same conditions are applied in JS.
      void buildEditUpdate(id, patch);
      const row = store.batches.find((b) => b._id === id);
      if (!row) return { result: 'not_found' };
      if (row.status !== 'open') return { result: 'not_open' };
      const sold = row.totalKg - row.availableKg;
      const total = patch.totalKg ?? row.totalKg;
      if (total < sold) return { result: 'below_sold', soldKg: sold };
      if ((patch.minOrderKg ?? row.minOrderKg) > total) return { result: 'min_exceeds_total' };
      if (patch.totalKg !== undefined) row.availableKg = patch.totalKg - sold;
      Object.assign(row, patch);
      return { result: 'ok', batch: toRec(row) };
    },
    async setStatus(id, from, to) {
      const row = store.batches.find((b) => b._id === id && b.status === from);
      if (!row || !canTransition(from, to)) return { ok: false };
      row.status = to;
      let affected = 0;
      for (const o of store.orders.filter((x) => x.batchId === id)) {
        if (to === 'dispatched' && o.status === 'confirmed') { o.status = 'dispatched'; affected++; }
        else if (to === 'delivered' && o.status === 'dispatched') { o.status = 'delivered'; affected++; }
        else if (to === 'cancelled' && o.status === 'confirmed') { o.status = 'cancelled'; o.paymentStatus = 'refund_pending'; o.refundReason = 'BATCH_CANCELLED'; affected++; }
        else if (to === 'cancelled' && (o.status === 'pending' || o.status === 'failed')) { o.status = 'cancelled'; }
      }
      return { ok: true, batch: toRec(row), affectedOrders: affected };
    },
    async deleteIfAllowed(id) {
      const row = store.batches.find((b) => b._id === id);
      if (!row) return 'not_found';
      if (store.orders.some((o) => o.batchId === id && ['confirmed', 'dispatched', 'delivered'].includes(o.status))) return 'blocked';
      for (const o of store.orders.filter((x) => x.batchId === id && (x.status === 'pending' || x.status === 'failed'))) o.status = 'cancelled';
      store.batches = store.batches.filter((b) => b._id !== id);
      return 'deleted';
    },
    async countByCrop(cropId) { return store.batches.filter((b) => b.cropId === cropId).length; },
    async syncCropSnapshot(cropId, snap) { for (const b of store.batches.filter((x) => x.cropId === cropId)) Object.assign(b, snap); },
  };
}
