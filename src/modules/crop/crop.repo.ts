import { Crop } from './crop.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { escapeRegex } from '../../utils/http.js';
import type { CropCategory } from '../../config/constants.js';

export interface CropRecord {
  id: string;
  name: string;
  category: CropCategory;
  image: string;
  season?: string | null;
  description?: string | null;
  isActive: boolean;
  createdAt: Date;
  batchCount?: number;
}

export interface CropListQuery {
  status: 'all' | 'active' | 'inactive';
  category?: CropCategory;
  search?: string;
  page: number;
  limit: number;
  withBatchCount?: boolean;
}
export type NewCrop = Omit<CropRecord, 'id' | 'createdAt' | 'batchCount'>;

/** Storage port. Mongoose implementation below; tests use an in-memory fake (tests/support). */
export interface CropRepo {
  list(q: CropListQuery): Promise<{ items: CropRecord[]; total: number }>;
  findById(id: string): Promise<CropRecord | null>;
  /** Must throw ApiError(409,'CONFLICT') on a duplicate name (case-insensitive). */
  create(data: NewCrop): Promise<CropRecord>;
  update(id: string, patch: Partial<NewCrop>): Promise<CropRecord | null>;
  delete(id: string): Promise<void>;
}

/** Pure: the Mongo filter for a crop list (exported so tests can assert it). */
export function buildCropFilter(q: Pick<CropListQuery, 'status' | 'category' | 'search'>): Record<string, unknown> {
  const filter: Record<string, unknown> = {};
  if (q.status === 'active') filter.isActive = true;
  if (q.status === 'inactive') filter.isActive = false;
  if (q.category) filter.category = q.category;
  if (q.search) filter.name = { $regex: escapeRegex(q.search), $options: 'i' };
  return filter;
}

type Raw = Record<string, unknown> & { _id: { toString(): string } };
export const toCropRecord = (d: Raw): CropRecord => ({
  id: d._id.toString(),
  name: d.name as string,
  category: d.category as CropCategory,
  image: d.image as string,
  season: (d.season as string | undefined) ?? null,
  description: (d.description as string | undefined) ?? null,
  isActive: d.isActive !== false,
  createdAt: d.createdAt as Date,
  ...(typeof d.batchCount === 'number' ? { batchCount: d.batchCount } : {}),
});

const isDuplicate = (e: unknown) => (e as { code?: number })?.code === 11000;

export const mongooseCropRepo: CropRepo = {
  async list(q) {
    const filter = buildCropFilter(q);
    const total = await Crop.countDocuments(filter);
    const base = [
      { $match: filter },
      { $sort: { name: 1, _id: 1 } },
      { $skip: (q.page - 1) * q.limit },
      { $limit: q.limit },
    ];
    const pipeline = q.withBatchCount
      ? [...base, { $lookup: { from: 'batches', localField: '_id', foreignField: 'cropId', as: '_b' } }, { $addFields: { batchCount: { $size: '$_b' } } }, { $project: { _b: 0 } }]
      : base;
    const docs = await Crop.aggregate(pipeline as never[]).collation({ locale: 'en', strength: 2 });
    return { items: docs.map((d) => toCropRecord(d as Raw)), total };
  },
  async findById(id) {
    const d = await Crop.findById(id).lean();
    return d ? toCropRecord(d as unknown as Raw) : null;
  },
  async create(data) {
    try {
      const d = await Crop.create(data);
      return toCropRecord(d.toObject() as unknown as Raw);
    } catch (e) {
      if (isDuplicate(e)) throw new ApiError(409, 'CONFLICT', 'A crop with this name already exists');
      throw e;
    }
  },
  async update(id, patch) {
    try {
      const d = await Crop.findByIdAndUpdate(id, { $set: patch }, { new: true, runValidators: true }).lean();
      return d ? toCropRecord(d as unknown as Raw) : null;
    } catch (e) {
      if (isDuplicate(e)) throw new ApiError(409, 'CONFLICT', 'A crop with this name already exists');
      throw e;
    }
  },
  async delete(id) {
    await Crop.deleteOne({ _id: id });
  },
};
