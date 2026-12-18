import { describe, expect, it } from 'vitest';
import { BD_PHONE_REGEX, CROP_CATEGORIES, DISTRICTS, PAGINATION } from '../../src/config/constants.js';

describe('constants', () => {
  it('has exactly 64 unique districts', () => {
    expect(DISTRICTS).toHaveLength(64);
    expect(new Set(DISTRICTS).size).toBe(64);
  });
  it('has the six assignment categories', () => {
    expect([...CROP_CATEGORIES]).toEqual(['Fruit', 'Vegetable', 'Rice & Grain', 'Fish', 'Honey & Dairy', 'Spice']);
  });
  it('validates Bangladesh mobile numbers', () => {
    for (const ok of ['01712345678', '+8801712345678', '8801912345678']) expect(BD_PHONE_REGEX.test(ok)).toBe(true);
    for (const bad of ['01212345678', '0171234567', '+8801712345678900', 'abc', '']) expect(BD_PHONE_REGEX.test(bad)).toBe(false);
  });
  it('uses the approved pagination defaults (I-19)', () => {
    expect(PAGINATION).toEqual({ defaultLimit: 9, maxLimit: 50 });
  });
});
