import { describe, expect, it } from 'vitest';
import { amountsMatch, computeTotalAmount, computeTotalPaisa } from '../../src/utils/pricing.js';

describe('pricing', () => {
  it('computes quantity x price + delivery', () => {
    expect(computeTotalAmount(10, 120, 60)).toBe(1260);
  });
  it('is exact for fractional prices (no float drift)', () => {
    expect(computeTotalPaisa(3, 0.1, 0.2)).toBe(50);
    expect(computeTotalAmount(3, 0.1, 0.2)).toBe(0.5);
    expect(computeTotalAmount(7, 19.99, 35.5)).toBe(175.43);
  });
  it('compares gateway amount strings exactly in paisa', () => {
    expect(amountsMatch(1260, '1260.00')).toBe(true);
    expect(amountsMatch(1260, 1260)).toBe(true);
    expect(amountsMatch(1260, '1259.99')).toBe(false);
    expect(amountsMatch(1260, 'NaN')).toBe(false);
    expect(amountsMatch(1260, '')).toBe(false);
  });
});
