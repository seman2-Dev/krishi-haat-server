import { Aggregator, Query } from 'mingo';
import { describe, expect, it } from 'vitest';
import { buildBatchListQuery, type BatchListInput } from '../../src/modules/batch/batch.query.js';
import { parseDhakaDate } from '../../src/utils/dhakaDate.js';
import { buildEditUpdate } from '../../src/modules/batch/batch.repo.js';
import { buildCropFilter } from '../../src/modules/crop/crop.repo.js';

/**
 * Executes the pipeline built by the REAL query builder using `mingo` (JS implementation of MongoDB operators) on in-memory rows.
 * LOCAL-RUNTIME (stand-in): it is NOT MongoDB. The same builder output runs against real MongoDB in tests/integration (UNVERIFIED).
 */
const NOW = new Date('2026-12-19T08:00:00Z'); // 19 Dec 2026, 14:00 Dhaka
const d = (ymd: string) => parseDhakaDate(ymd) as Date;

interface Row { _id: string; title: string; cropName: string; category: string; district: string; harvestDate: Date; pricePerKg: number; availableKg: number; status: string; createdAt: Date; operatorEmail: string }
const crops: Array<[string, string]> = [['Himsagar Mango', 'Fruit'], ['Lychee', 'Fruit'], ['Hilsa', 'Fish'], ['Aman Rice', 'Rice & Grain'], ['Wild Honey', 'Honey & Dairy'], ['Brinjal', 'Vegetable']];
const districts = ['Dhaka', 'Rajshahi', 'Sylhet', 'Khulna', 'Rangpur'];
function dataset(n = 60): Row[] {
  return Array.from({ length: n }, (_, i) => {
    const [cropName, category] = crops[i % crops.length] as [string, string];
    return {
      _id: String(i + 1).padStart(24, '0'), title: `${cropName} lot ${i + 1}`, cropName, category,
      district: districts[i % districts.length] as string,
      // many equal prices and equal harvest dates on purpose -> tie-break matters
      pricePerKg: 50 + (i % 4) * 25, availableKg: i % 7 === 0 ? 0 : 20, status: i % 10 === 9 ? 'dispatched' : 'open',
      harvestDate: d(['2026-12-10', '2026-12-18', '2026-12-19', '2026-12-25', '2027-01-05'][i % 5] as string),
      createdAt: new Date(Date.UTC(2026, 10, 1) + i * 3_600_000), operatorEmail: i % 2 ? 'a@e.com' : 'b@e.com',
    };
  });
}
const base: BatchListInput = { status: 'open', sort: 'latest', page: 1, limit: 9, now: NOW };
const run = (rows: Row[], over: Partial<BatchListInput>) => {
  const q = buildBatchListQuery({ ...base, ...over });
  const items = new Aggregator(q.pipeline as never).run(rows) as unknown as Row[];
  const total = (new Query(q.filter as never).find(rows).all() as unknown[]).length;
  return { items, total, q };
};
const rows = dataset();
const allIds = (over: Partial<BatchListInput>) => {
  const out: string[] = [];
  const first = run(rows, { ...over, page: 1, limit: 7 });
  const pages = Math.ceil(first.total / 7);
  for (let p = 1; p <= pages; p++) out.push(...run(rows, { ...over, page: p, limit: 7 }).items.map((r) => r._id));
  return { out, total: first.total };
};

describe('filters', () => {
  it('always scopes to the requested status', () => {
    expect(run(rows, {}).items.every((r) => r.status === 'open')).toBe(true);
  });
  it('search matches title OR crop name, case-insensitively', () => {
    const byCrop = run(rows, { search: 'mango', limit: 50 });
    expect(byCrop.total).toBeGreaterThan(0);
    expect(byCrop.items.every((r) => /mango/i.test(r.cropName))).toBe(true);
    expect(run(rows, { search: 'LOT 12', limit: 50 }).items.map((r) => r.title)).toEqual(['Brinjal lot 12'].filter((t) => rows.find((r) => r.title === t)?.status === 'open'));
    const both = run(rows, { search: 'hil', limit: 50 }); // Hilsa crop name
    expect(both.items.every((r) => /hil/i.test(r.title + r.cropName))).toBe(true);
  });
  it('treats regex metacharacters as literal text (no regex injection)', () => {
    for (const s of ['.*', '^', '(', '[a-z]', 'a|b', '\\', '$', '+', '?', '{1,2}']) {
      expect(() => run(rows, { search: s })).not.toThrow();
      expect(run(rows, { search: s }).total, s).toBe(0);
    }
  });
  it('category and district filters combine (AND) with search', () => {
    const r = run(rows, { category: 'Fruit', district: 'Dhaka', limit: 50 });
    expect(r.items.length).toBeGreaterThan(0);
    expect(r.items.every((x) => x.category === 'Fruit' && x.district === 'Dhaka')).toBe(true);
    const s = run(rows, { category: 'Fruit', search: 'lychee', limit: 50 });
    expect(s.items.every((x) => x.cropName === 'Lychee')).toBe(true);
  });
  it('inStock hides sold-out batches', () => {
    expect(run(rows, { inStock: true, limit: 50 }).items.every((r) => r.availableKg > 0)).toBe(true);
    expect(run(rows, { limit: 50 }).items.some((r) => r.availableKg === 0)).toBe(true);
  });
  it('operatorEmail scope (operator list) filters to the owner', () => {
    const r = run(rows, { status: undefined, operatorEmail: 'a@e.com', limit: 50 });
    expect(r.items.every((x) => x.operatorEmail === 'a@e.com')).toBe(true);
  });
  it('NoSQL operator objects cannot appear: the builder only ever receives plain strings', () => {
    const q = buildBatchListQuery({ ...base, search: '{"$ne":null}', category: 'Fruit' });
    expect(JSON.stringify(q.filter)).toContain('\\\\{\\"\\\\$ne');
    expect((q.filter.$or as unknown[]).length).toBe(2);
  });
});

describe('sorting', () => {
  it('price-asc / price-desc are ordered and tie-broken by _id', () => {
    const asc = run(rows, { sort: 'price-asc', limit: 50 }).items;
    for (let i = 1; i < asc.length; i++) {
      const [a, b] = [asc[i - 1] as Row, asc[i] as Row];
      expect(a.pricePerKg < b.pricePerKg || (a.pricePerKg === b.pricePerKg && a._id < b._id)).toBe(true);
    }
    const desc = run(rows, { sort: 'price-desc', limit: 50 }).items;
    for (let i = 1; i < desc.length; i++) {
      const [a, b] = [desc[i - 1] as Row, desc[i] as Row];
      expect(a.pricePerKg > b.pricePerKg || (a.pricePerKg === b.pricePerKg && a._id > b._id)).toBe(true);
    }
  });
  it('latest = newest first', () => {
    const items = run(rows, { sort: 'latest', limit: 50 }).items;
    for (let i = 1; i < items.length; i++) expect((items[i - 1] as Row).createdAt >= (items[i] as Row).createdAt).toBe(true);
  });
  it('harvest-asc: upcoming days first (nearest first), open-but-expired batches last (I-15)', () => {
    const items = run(rows, { sort: 'harvest-asc', limit: 50 }).items;
    const today = d('2026-12-19');
    const expiredFlags = items.map((r) => r.harvestDate < today);
    const firstExpired = expiredFlags.indexOf(true);
    expect(firstExpired).toBeGreaterThan(0);
    expect(expiredFlags.slice(firstExpired).every(Boolean)).toBe(true); // once expired starts it never goes back
    const upcoming = items.slice(0, firstExpired);
    for (let i = 1; i < upcoming.length; i++) expect((upcoming[i - 1] as Row).harvestDate <= (upcoming[i] as Row).harvestDate).toBe(true);
    expect(upcoming[0]?.harvestDate.getTime()).toBe(d('2026-12-19').getTime()); // today still counts as upcoming (ordering open all day)
  });
  it('the helper field used for ordering never leaks into results', () => {
    expect(run(rows, { sort: 'harvest-asc' }).items.every((r) => !('_expired' in r))).toBe(true);
  });
  it('expiry follows the Dhaka day boundary: at 00:00 Dhaka the previous day becomes expired', () => {
    const justAfterMidnight = new Date('2026-12-19T18:00:01Z'); // 00:00:01 on 20 Dec Dhaka
    const items = run(rows, { sort: 'harvest-asc', limit: 50, now: justAfterMidnight }).items;
    expect(items[0]?.harvestDate.getTime()).toBeGreaterThanOrEqual(d('2026-12-20').getTime());
  });
});

describe('pagination (server-side, stable)', () => {
  for (const sort of ['latest', 'price-asc', 'price-desc', 'harvest-asc'] as const) {
    it(`${sort}: pages never overlap or skip, even with many ties`, () => {
      const { out, total } = allIds({ sort });
      expect(out).toHaveLength(total);
      expect(new Set(out).size).toBe(total);
      const single = run(rows, { sort, limit: 50, page: 1 }).items.map((r) => r._id);
      expect(out.slice(0, 50)).toEqual(single); // same order as one big page of 50
    });
  }
  it('skip/limit arithmetic, total count and a page beyond the range', () => {
    const r1 = run(rows, { page: 1, limit: 9 });
    const r2 = run(rows, { page: 2, limit: 9 });
    expect(r1.items).toHaveLength(9);
    expect(r1.items.some((x) => r2.items.some((y) => y._id === x._id))).toBe(false);
    expect(r1.total).toBe(54); // 60 rows minus the 6 dispatched
    expect(run(rows, { page: 99, limit: 9 }).items).toEqual([]);
    expect(run(rows, { page: 99, limit: 9 }).total).toBe(54);
  });
  it('changing a filter changes total, and page 1 of the new filter starts at the beginning', () => {
    const all = run(rows, { sort: 'price-asc', limit: 9 });
    const filtered = run(rows, { sort: 'price-asc', limit: 9, category: 'Fish', page: 1 });
    expect(filtered.total).toBeLessThan(all.total);
    expect(filtered.items.every((r) => r.category === 'Fish')).toBe(true);
  });
});

describe('edit update builder (atomic, $literal-safe)', () => {
  it('wraps strings in $literal so a title like "$5 off" is not read as a field path', () => {
    const { pipeline } = buildEditUpdate('0'.repeat(24), { title: '$5 off mangoes', description: '$description of the lot' });
    const set = (pipeline[0] as { $set: Record<string, unknown> }).$set;
    expect(set.title).toEqual({ $literal: '$5 off mangoes' });
    expect(set.description).toEqual({ $literal: '$description of the lot' });
  });
  it('totalKg edit preserves sold kg and is refused below sold kg, inside one conditional update', () => {
    const { filter, pipeline } = buildEditUpdate('0'.repeat(24), { totalKg: 80 });
    const set = (pipeline[0] as { $set: Record<string, unknown> }).$set;
    expect(set.availableKg).toEqual({ $subtract: [80, { $subtract: ['$totalKg', '$availableKg'] }] });
    expect(filter.status).toBe('open');
    expect(JSON.stringify(filter.$expr)).toContain('"$gte":[80,');
  });
  it('without totalKg, availableKg is untouched', () => {
    const { pipeline } = buildEditUpdate('0'.repeat(24), { pricePerKg: 99 });
    expect((pipeline[0] as { $set: Record<string, unknown> }).$set.availableKg).toBeUndefined();
  });
});

describe('crop filter', () => {
  it('escapes search and maps status', () => {
    expect(buildCropFilter({ status: 'active', search: 'a.b' })).toEqual({ isActive: true, name: { $regex: 'a\\.b', $options: 'i' } });
    expect(buildCropFilter({ status: 'inactive', category: 'Fish' })).toEqual({ isActive: false, category: 'Fish' });
    expect(buildCropFilter({ status: 'all' })).toEqual({});
  });
});
