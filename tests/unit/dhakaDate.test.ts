import { describe, expect, it } from 'vitest';
import {
  dhakaDayStart, formatDhakaDate, isHarvestDateAllowedForNewBatch, isOrderingOpen, orderClosesAt, parseDhakaDate,
} from '../../src/utils/dhakaDate.js';

// 2026-12-18 14:49 Dhaka = 08:49 UTC
const noon = new Date('2026-12-18T08:49:00Z');

describe('Asia/Dhaka date rules (I-14)', () => {
  it('finds the Dhaka day start (UTC evening belongs to the next Dhaka day)', () => {
    expect(dhakaDayStart(noon).toISOString()).toBe('2026-12-17T18:00:00.000Z');
    expect(formatDhakaDate(new Date('2026-12-18T19:00:00Z'))).toBe('2026-12-19'); // 01:00 Dhaka on the 19th
    expect(formatDhakaDate(new Date('2026-12-18T17:59:59Z'))).toBe('2026-12-18');
  });
  it('parses and rejects calendar dates', () => {
    expect(parseDhakaDate('2026-12-20')?.toISOString()).toBe('2026-12-19T18:00:00.000Z');
    expect(parseDhakaDate('2026-02-30')).toBeNull();
    expect(parseDhakaDate('20-12-2026')).toBeNull();
  });
  it('new batch harvest date must be strictly after today (Dhaka)', () => {
    expect(isHarvestDateAllowedForNewBatch(parseDhakaDate('2026-12-18')!, noon)).toBe(false); // today
    expect(isHarvestDateAllowedForNewBatch(parseDhakaDate('2026-12-17')!, noon)).toBe(false);
    expect(isHarvestDateAllowedForNewBatch(parseDhakaDate('2026-12-19')!, noon)).toBe(true);
  });
  it('late-night Dhaka edge: 23:30 Dhaka on the 18th still counts as the 18th', () => {
    const late = new Date('2026-12-18T17:30:00Z');
    expect(isHarvestDateAllowedForNewBatch(parseDhakaDate('2026-12-19')!, late)).toBe(true);
    expect(isHarvestDateAllowedForNewBatch(parseDhakaDate('2026-12-18')!, late)).toBe(false);
  });
  it('ordering stays open through the whole harvest day and closes at end of that Dhaka day', () => {
    const harvest = parseDhakaDate('2026-12-20')!;
    expect(orderClosesAt(harvest).toISOString()).toBe('2026-12-20T18:00:00.000Z');
    expect(isOrderingOpen(harvest, new Date('2026-12-19T00:00:00Z'))).toBe(true); // before the day
    expect(isOrderingOpen(harvest, new Date('2026-12-20T17:59:59Z'))).toBe(true); // 23:59:59 Dhaka on harvest day
    expect(isOrderingOpen(harvest, new Date('2026-12-20T18:00:00Z'))).toBe(false); // 00:00 next Dhaka day
  });
});
