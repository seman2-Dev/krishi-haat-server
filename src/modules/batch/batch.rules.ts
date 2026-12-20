import type { BatchStatus } from '../../config/constants.js';
import { isOrderingOpen, orderClosesAt } from '../../utils/dhakaDate.js';

/** open -> dispatched | cancelled ; dispatched -> delivered ; delivered and cancelled are final. */
export const ALLOWED_TRANSITIONS: Record<BatchStatus, BatchStatus[]> = {
  open: ['dispatched', 'cancelled'],
  dispatched: ['delivered'],
  delivered: [],
  cancelled: [],
};
export const canTransition = (from: BatchStatus, to: BatchStatus) => ALLOWED_TRANSITIONS[from].includes(to);

export type OrderBlockReason = 'NOT_OPEN' | 'HARVEST_DATE_PASSED' | 'SOLD_OUT';

/** One place decides whether a batch can be ordered right now, so every client agrees. */
export function orderability(b: { status: BatchStatus; availableKg: number; harvestDate: Date }, now: Date = new Date()): { canOrder: boolean; orderBlockReason?: OrderBlockReason } {
  if (b.status !== 'open') return { canOrder: false, orderBlockReason: 'NOT_OPEN' };
  if (!isOrderingOpen(b.harvestDate, now)) return { canOrder: false, orderBlockReason: 'HARVEST_DATE_PASSED' };
  if (b.availableKg <= 0) return { canOrder: false, orderBlockReason: 'SOLD_OUT' };
  return { canOrder: true };
}
export { orderClosesAt };
