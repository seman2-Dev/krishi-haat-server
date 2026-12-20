import { escapeRegex } from '../../utils/http.js';
import { dhakaDayStart } from '../../utils/dhakaDate.js';
import type { BatchStatus } from '../../config/constants.js';
import type { SortKey } from './batch.validation.js';

export interface BatchListInput {
  /** Fixed scope: public lists always pass status 'open'. */
  status?: BatchStatus;
  operatorEmail?: string;
  search?: string;
  category?: string;
  district?: string;
  inStock?: boolean;
  sort: SortKey;
  page: number;
  limit: number;
  now: Date;
}

export interface BuiltQuery {
  filter: Record<string, unknown>;
  pipeline: Record<string, unknown>[];
}

/**
 * Pure builder (no database access). Search, filter, sort and pagination are all done by the database from this filter + pipeline.
 * - search: case-insensitive substring over title OR crop name, regex-escaped (user text is never a pattern)
 * - every sort ends in _id so pages never overlap or skip
 * - harvest-asc puts upcoming harvest days first and open-but-expired batches last (decision I-15); "expired" = its Dhaka harvest day has ended
 */
export function buildBatchListQuery(i: BatchListInput): BuiltQuery {
  const filter: Record<string, unknown> = {};
  if (i.status) filter.status = i.status;
  if (i.operatorEmail) filter.operatorEmail = i.operatorEmail;
  if (i.category) filter.category = i.category;
  if (i.district) filter.district = i.district;
  if (i.inStock) filter.availableKg = { $gt: 0 };
  if (i.search) {
    const rx = { $regex: escapeRegex(i.search), $options: 'i' };
    filter.$or = [{ title: rx }, { cropName: rx }];
  }

  const todayStart = dhakaDayStart(i.now);
  const pipeline: Record<string, unknown>[] = [{ $match: filter }];
  switch (i.sort) {
    case 'price-asc':
      pipeline.push({ $sort: { pricePerKg: 1, _id: 1 } });
      break;
    case 'price-desc':
      pipeline.push({ $sort: { pricePerKg: -1, _id: -1 } });
      break;
    case 'harvest-asc':
      pipeline.push({ $addFields: { _expired: { $cond: [{ $lt: ['$harvestDate', todayStart] }, 1, 0] } } });
      pipeline.push({ $sort: { _expired: 1, harvestDate: 1, _id: 1 } });
      break;
    default:
      pipeline.push({ $sort: { createdAt: -1, _id: -1 } });
  }
  pipeline.push({ $skip: (i.page - 1) * i.limit }, { $limit: i.limit });
  pipeline.push({ $project: { _expired: 0 } });
  return { filter, pipeline };
}
