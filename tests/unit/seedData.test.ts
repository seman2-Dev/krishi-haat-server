import { describe, expect, it } from 'vitest';
import { SEED_BATCHES, SEED_CROPS, SEED_ORDERS, sanityCheckPlan } from '../../src/scripts/seedData.js';

describe('demo seed plan (SUB-06 / AR-06 / AR-07)', () => {
  it('is internally consistent', () => expect(sanityCheckPlan()).toEqual([]));
  it('has >=8 crops, 10+ batches covering every lifecycle state, and paid orders', () => {
    expect(SEED_CROPS.length).toBeGreaterThanOrEqual(8);
    expect(SEED_BATCHES.length).toBeGreaterThanOrEqual(10);
    for (const k of ['open', 'soldout', 'dispatched', 'delivered', 'cancelled']) expect(SEED_BATCHES.some((b) => b.kind === k)).toBe(true);
    expect(SEED_ORDERS.filter((o) => o.kind.startsWith('paid-')).length).toBeGreaterThanOrEqual(3);
    expect(SEED_ORDERS.some((o) => o.kind === 'refund-batch-cancelled')).toBe(true);
  });
});
