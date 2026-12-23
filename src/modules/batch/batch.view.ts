import { formatDhakaDate } from '../../utils/dhakaDate.js';
import type { BatchRecord } from './batch.repo.js';
import { orderability, orderClosesAt } from './batch.rules.js';

/** Public projection: operatorEmail is never exposed here. */
export function publicBatchView(b: BatchRecord, now: Date = new Date()) {
  const o = orderability(b, now);
  return {
    id: b.id, cropId: b.cropId, cropName: b.cropName, category: b.category, title: b.title, description: b.description, image: b.image,
    district: b.district, harvestDate: b.harvestDate, harvestDay: formatDhakaDate(b.harvestDate), orderClosesAt: orderClosesAt(b.harvestDate), totalKg: b.totalKg, availableKg: b.availableKg,
    soldKg: b.totalKg - b.availableKg, pricePerKg: b.pricePerKg, minOrderKg: b.minOrderKg, deliveryCharge: b.deliveryCharge, status: b.status,
    isSoldOut: b.status === 'open' && b.availableKg === 0, canOrder: o.canOrder, ...(o.orderBlockReason ? { orderBlockReason: o.orderBlockReason } : {}),
    operatorName: b.operatorName, farmName: b.farmName, createdAt: b.createdAt,
  };
}

/** Owner/admin projection: adds operatorEmail. */
export const privateBatchView = (b: BatchRecord, now: Date = new Date()) => ({ ...publicBatchView(b, now), operatorEmail: b.operatorEmail });
