import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { makeTestApp } from '../support/testApp.js';
import { bearer, makeActors } from '../support/actors.js';

const cropBody = (o: Record<string, unknown> = {}) => ({ name: 'Himsagar Mango', category: 'Fruit', image: 'https://images.example.com/mango.jpg', season: 'May-July', description: 'Sweet mango', ...o });
async function setup() {
  const t = makeTestApp();
  const a = await makeActors(t);
  return { t, a };
}
const createCrop = async (t: ReturnType<typeof makeTestApp>, token: Parameters<typeof bearer>[0], body = cropBody()) => request(t.app).post('/api/crops').set(bearer(token)).send(body);

describe('authorization matrix (admin-only writes)', () => {
  it('POST/PATCH/DELETE crops and GET /admin/crops: anonymous 401, buyer/operator 403, admin ok', async () => {
    const { t, a } = await setup();
    const created = await createCrop(t, a.admin);
    expect(created.status).toBe(201);
    const id = created.body.crop.id;
    const calls = (s?: Parameters<typeof bearer>[0]) => {
      const h = s ? bearer(s) : {};
      return [
        request(t.app).post('/api/crops').set(h).send(cropBody({ name: 'Other crop' })),
        request(t.app).patch(`/api/crops/${id}`).set(h).send({ isActive: false }),
        request(t.app).delete(`/api/crops/${id}`).set(h),
        request(t.app).get('/api/admin/crops').set(h),
      ];
    };
    for (const res of await Promise.all(calls())) expect(res.status).toBe(401);
    for (const who of [a.buyer, a.op, a.unverified]) for (const res of await Promise.all(calls(who))) expect(res.status).toBe(403);
    expect(t.store.crops).toHaveLength(1);
    expect(t.store.crops[0]?.isActive).toBe(true);
  });
});

describe('POST /api/crops', () => {
  it('creates with defaults (isActive true) and returns 201', async () => {
    const { t, a } = await setup();
    const res = await createCrop(t, a.admin);
    expect(res.status).toBe(201);
    expect(res.body.crop).toMatchObject({ name: 'Himsagar Mango', category: 'Fruit', isActive: true });
  });
  it('validates strictly: bad category, non-https image, short name, unknown keys, wrong types', async () => {
    const { t, a } = await setup();
    for (const bad of [{ category: 'Meat' }, { image: 'http://x.com/a.jpg' }, { image: 'javascript:alert(1)' }, { name: 'A' }, { name: '' }, { isActive: 'yes' }, { extra: 1 }, { _id: 'x' }, { name: ['a', 'b'] }, { name: { $ne: 'x' } }]) {
      const res = await createCrop(t, a.admin, cropBody(bad) as never);
      expect(res.status, JSON.stringify(bad)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(t.store.crops).toHaveLength(0);
  });
  it('duplicate name (case-insensitive) -> 409 CONFLICT', async () => {
    const { t, a } = await setup();
    await createCrop(t, a.admin);
    const res = await createCrop(t, a.admin, cropBody({ name: 'himsagar mango' }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });
});

describe('GET /api/crops (public, active only)', () => {
  it('lists only active crops, no auth needed, with pagination fields', async () => {
    const { t, a } = await setup();
    await createCrop(t, a.admin, cropBody({ name: 'Lychee' }));
    await createCrop(t, a.admin, cropBody({ name: 'Old Crop', isActive: false }));
    const res = await request(t.app).get('/api/crops');
    expect(res.status).toBe(200);
    expect(res.body.crops.map((c: { name: string }) => c.name)).toEqual(['Lychee']);
    expect(res.body).toMatchObject({ total: 1, page: 1, limit: 20, totalPages: 1 });
  });
  it('filters by category and search; rejects malformed query input', async () => {
    const { t, a } = await setup();
    await createCrop(t, a.admin, cropBody({ name: 'Lychee' }));
    await createCrop(t, a.admin, cropBody({ name: 'Hilsa', category: 'Fish' }));
    expect((await request(t.app).get('/api/crops?category=Fish')).body.crops).toHaveLength(1);
    expect((await request(t.app).get('/api/crops?search=lyc')).body.crops).toHaveLength(1);
    expect((await request(t.app).get('/api/crops?search=.*')).body.crops).toHaveLength(0);
    for (const q of ['category=Meat', 'page=0', 'page=abc', 'limit=0', 'limit=-1', 'search=a&search=b', 'category=Fruit&category=Fish', 'page=1.5']) {
      expect((await request(t.app).get(`/api/crops?${q}`)).status, q).toBe(400);
    }
    expect((await request(t.app).get('/api/crops?limit=1000')).body.limit).toBe(100); // clamped to max 100
    // Express's simple query parser keeps "category[$ne]" as a literal key: it is ignored, never interpreted as an operator
    const inj = await request(t.app).get('/api/crops?category[$ne]=Fruit&search[$regex]=.*');
    expect(inj.status).toBe(200);
    expect(inj.body.total).toBe((await request(t.app).get('/api/crops')).body.total);
  });
});

describe('GET /api/admin/crops', () => {
  it('includes inactive crops and batchCount; status filter works', async () => {
    const { t, a } = await setup();
    const c = (await createCrop(t, a.admin, cropBody({ name: 'Lychee' }))).body.crop;
    await createCrop(t, a.admin, cropBody({ name: 'Hilsa', category: 'Fish', isActive: false }));
    t.store.batches.push({ _id: 'b'.repeat(24), cropId: c.id });
    const all = await request(t.app).get('/api/admin/crops').set(bearer(a.admin));
    expect(all.body.total).toBe(2);
    expect(all.body.crops.find((x: { name: string }) => x.name === 'Lychee').batchCount).toBe(1);
    expect((await request(t.app).get('/api/admin/crops?status=inactive').set(bearer(a.admin))).body.crops.map((x: { name: string }) => x.name)).toEqual(['Hilsa']);
    expect((await request(t.app).get('/api/admin/crops?status=weird').set(bearer(a.admin))).status).toBe(400);
  });
});

describe('PATCH /api/crops/:id', () => {
  it('updates fields and can deactivate/reactivate', async () => {
    const { t, a } = await setup();
    const id = (await createCrop(t, a.admin)).body.crop.id;
    const off = await request(t.app).patch(`/api/crops/${id}`).set(bearer(a.admin)).send({ isActive: false });
    expect(off.body.crop.isActive).toBe(false);
    expect((await request(t.app).get('/api/crops')).body.total).toBe(0);
    const on = await request(t.app).patch(`/api/crops/${id}`).set(bearer(a.admin)).send({ isActive: true, season: 'Summer' });
    expect(on.body.crop).toMatchObject({ isActive: true, season: 'Summer' });
  });
  it('400 for unknown keys / empty body / bad values; 400 INVALID_ID; 404 unknown; 409 duplicate rename', async () => {
    const { t, a } = await setup();
    const id = (await createCrop(t, a.admin)).body.crop.id;
    await createCrop(t, a.admin, cropBody({ name: 'Lychee' }));
    const patch = (path: string, body: unknown) => request(t.app).patch(`/api/crops/${path}`).set(bearer(a.admin)).send(body as object);
    expect((await patch(id, {})).status).toBe(400);
    expect((await patch(id, { createdAt: 'x' })).status).toBe(400);
    expect((await patch(id, { category: 'Nope' })).status).toBe(400);
    expect((await patch('not-an-id', { isActive: false })).body.error.code).toBe('INVALID_ID');
    expect((await patch('c'.repeat(24), { isActive: false })).status).toBe(404);
    expect((await patch(id, { name: 'LYCHEE' })).status).toBe(409);
  });
  it('renaming a crop updates the copied name/category on its batches (search stays correct)', async () => {
    const { t, a } = await setup();
    const id = (await createCrop(t, a.admin)).body.crop.id;
    t.store.batches.push({ _id: 'b'.repeat(24), cropId: id, cropName: 'Himsagar Mango', category: 'Fruit' });
    await request(t.app).patch(`/api/crops/${id}`).set(bearer(a.admin)).send({ name: 'Himsagar Mango Premium', category: 'Vegetable' });
    expect(t.store.batches[0]).toMatchObject({ cropName: 'Himsagar Mango Premium', category: 'Vegetable' });
  });
});

describe('DELETE /api/crops/:id', () => {
  it('deletes an unused crop', async () => {
    const { t, a } = await setup();
    const id = (await createCrop(t, a.admin)).body.crop.id;
    expect((await request(t.app).delete(`/api/crops/${id}`).set(bearer(a.admin))).status).toBe(200);
    expect(t.store.crops).toHaveLength(0);
  });
  it('refuses to delete a crop used by batches: 409 CROP_IN_USE with the count', async () => {
    const { t, a } = await setup();
    const id = (await createCrop(t, a.admin)).body.crop.id;
    t.store.batches.push({ _id: 'b'.repeat(24), cropId: id }, { _id: 'c'.repeat(24), cropId: id });
    const res = await request(t.app).delete(`/api/crops/${id}`).set(bearer(a.admin));
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'CROP_IN_USE', details: { batchCount: 2 } });
    expect(t.store.crops).toHaveLength(1);
  });
  it('invalid id -> 400, unknown id -> 404', async () => {
    const { t, a } = await setup();
    expect((await request(t.app).delete('/api/crops/zzz').set(bearer(a.admin))).status).toBe(400);
    expect((await request(t.app).delete(`/api/crops/${'d'.repeat(24)}`).set(bearer(a.admin))).status).toBe(404);
  });
});
