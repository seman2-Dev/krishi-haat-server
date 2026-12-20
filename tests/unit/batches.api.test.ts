import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { makeTestApp, type TestApp } from '../support/testApp.js';
import { bearer, makeActors, type Actors } from '../support/actors.js';
import { setStored } from '../support/authFlow.js';

// Fixed clock: 19 Dec 2026 14:00 Dhaka. Today = 2026-12-19, so valid new harvest dates are >= 2026-12-20.
const batchBody = (cropId: string, o: Record<string, unknown> = {}) => ({
  cropId, title: 'Rajshahi Himsagar harvest', description: 'Sweet tree-ripened mangoes from our family orchard.', image: 'https://images.example.com/m.jpg',
  district: 'Rajshahi', harvestDate: '2027-01-10', totalKg: 100, pricePerKg: 120, minOrderKg: 5, deliveryCharge: 60, ...o,
});
async function setup() {
  const t = makeTestApp();
  const a = await makeActors(t);
  const crop = (await request(t.app).post('/api/crops').set(bearer(a.admin)).send({ name: 'Himsagar Mango', category: 'Fruit', image: 'https://images.example.com/c.jpg' })).body.crop;
  return { t, a, crop };
}
const post = (t: TestApp, who: Actors[keyof Actors] | null, body: unknown) => request(t.app).post('/api/batches').set(who ? bearer(who) : {}).send(body as object);
const mk = async (t: TestApp, a: Actors, cropId: string, over: Record<string, unknown> = {}, who = a.op) => (await post(t, who, batchBody(cropId, over))).body.batch;

describe('POST /api/batches — authorization (only VERIFIED operators)', () => {
  it('anonymous 401; buyer 403; admin 403; unverified operator 403 OPERATOR_NOT_VERIFIED; verified operator 201', async () => {
    const { t, a, crop } = await setup();
    expect((await post(t, null, batchBody(crop.id))).status).toBe(401);
    expect((await post(t, a.buyer, batchBody(crop.id))).status).toBe(403);
    expect((await post(t, a.admin, batchBody(crop.id))).status).toBe(403);
    const unv = await post(t, a.unverified, batchBody(crop.id));
    expect(unv.status).toBe(403);
    expect(unv.body.error.code).toBe('OPERATOR_NOT_VERIFIED');
    expect(t.store.batches).toHaveLength(0);
    expect((await post(t, a.op, batchBody(crop.id))).status).toBe(201);
  });
  it('an operator who loses verification can no longer create (I-2) but verification is read from the DB each time', async () => {
    const { t, a, crop } = await setup();
    expect((await post(t, a.op, batchBody(crop.id))).status).toBe(201);
    setStored(t, 'op@example.com', { isVerified: false });
    expect((await post(t, a.op, batchBody(crop.id))).status).toBe(403);
  });
});

describe('POST /api/batches — server-owned fields and validation', () => {
  it('copies crop + operator data from the server, sets status open and availableKg = totalKg', async () => {
    const { t, a, crop } = await setup();
    const res = await post(t, a.op, batchBody(crop.id));
    expect(res.status).toBe(201);
    expect(res.body.batch).toMatchObject({
      cropId: crop.id, cropName: 'Himsagar Mango', category: 'Fruit', operatorName: 'Operator One', operatorEmail: 'op@example.com', farmName: 'Green Farm',
      status: 'open', totalKg: 100, availableKg: 100, soldKg: 0, canOrder: true,
    });
    expect(res.body.batch.orderClosesAt).toBe('2027-01-10T18:00:00.000Z');
  });
  it('rejects client-supplied protected fields (owner, role, status, availableKg, names)', async () => {
    const { t, a, crop } = await setup();
    for (const extra of [{ operatorEmail: 'victim@example.com' }, { operatorName: 'X' }, { farmName: 'Fake' }, { status: 'dispatched' }, { availableKg: 5 }, { cropName: 'Gold' }, { category: 'Fish' }, { role: 'admin' }, { isVerified: true }, { _id: 'x' }, { createdAt: '2020-01-01' }]) {
      const res = await post(t, a.op, batchBody(crop.id, extra));
      expect(res.status, JSON.stringify(extra)).toBe(400);
    }
    expect(t.store.batches).toHaveLength(0);
  });
  it('every number must be > 0 (and whole kg); money max 2 decimals; numbers must be numbers', async () => {
    const { t, a, crop } = await setup();
    const bad: Array<Record<string, unknown>> = [
      { totalKg: 0 }, { totalKg: -5 }, { totalKg: 10.5 }, { totalKg: '100' }, { totalKg: null },
      { pricePerKg: 0 }, { pricePerKg: -1 }, { pricePerKg: 10.999 }, { pricePerKg: 'abc' },
      { minOrderKg: 0 }, { minOrderKg: 1.5 }, { minOrderKg: 101 },
      { deliveryCharge: 0 }, { deliveryCharge: -60 }, { deliveryCharge: 5.123 },
      { totalKg: Number.MAX_SAFE_INTEGER }, { pricePerKg: Infinity },
    ];
    for (const over of bad) expect((await post(t, a.op, batchBody(crop.id, over))).status, JSON.stringify(over)).toBe(400);
    expect((await post(t, a.op, batchBody(crop.id, { pricePerKg: 19.99, deliveryCharge: 35.5 }))).status).toBe(201);
  });
  it('validates text, image (https only), district (64) and missing fields', async () => {
    const { t, a, crop } = await setup();
    for (const over of [{ title: 'abcd' }, { description: 'too short' }, { image: 'http://x.com/a.jpg' }, { image: 'data:image/png;base64,AAA' }, { district: 'Atlantis' }, { title: undefined }, { harvestDate: undefined }]) {
      expect((await post(t, a.op, batchBody(crop.id, over))).status, JSON.stringify(over)).toBe(400);
    }
    expect((await post(t, a.op, {})).status).toBe(400);
    expect((await post(t, a.op, [])).status).toBe(400);
  });
  it('crop reference: malformed id 400, unknown crop 400 INVALID_CROP, inactive crop 400 CROP_INACTIVE', async () => {
    const { t, a, crop } = await setup();
    expect((await post(t, a.op, batchBody('not-an-id'))).status).toBe(400);
    expect((await post(t, a.op, batchBody({ $ne: null } as never))).status).toBe(400);
    const unknown = await post(t, a.op, batchBody('e'.repeat(24)));
    expect([unknown.status, unknown.body.error.code]).toEqual([400, 'INVALID_CROP']);
    await request(t.app).patch(`/api/crops/${crop.id}`).set(bearer(a.admin)).send({ isActive: false });
    const inactive = await post(t, a.op, batchBody(crop.id));
    expect([inactive.status, inactive.body.error.code]).toEqual([400, 'CROP_INACTIVE']);
    expect(t.store.batches).toHaveLength(0);
  });
  it('an operator without a farm name cannot create a batch', async () => {
    const { t, a, crop } = await setup();
    setStored(t, 'op@example.com', { farmName: null });
    const res = await post(t, a.op, batchBody(crop.id));
    expect([res.status, res.body.error.code]).toEqual([400, 'FARM_NAME_REQUIRED']);
  });
});

describe('harvest date rules (Asia/Dhaka, I-14)', () => {
  it('must be strictly after today: past, today rejected; tomorrow accepted', async () => {
    const { t, a, crop } = await setup();
    for (const harvestDate of ['2026-12-18', '2026-12-19', '2020-01-01']) {
      const res = await post(t, a.op, batchBody(crop.id, { harvestDate }));
      expect(res.status, harvestDate).toBe(400);
      expect(res.body.error.details[0]).toMatchObject({ path: 'harvestDate' });
    }
    expect((await post(t, a.op, batchBody(crop.id, { harvestDate: '2026-12-20' }))).status).toBe(201);
  });
  it('rejects non-dates and wrong formats', async () => {
    const { t, a, crop } = await setup();
    for (const harvestDate of ['2026-02-30', '19-12-2026', '2026/12/25', 'tomorrow', '2026-12-25T00:00:00Z', '', 20261225]) {
      expect((await post(t, a.op, batchBody(crop.id, { harvestDate }))).status, String(harvestDate)).toBe(400);
    }
  });
  it('late evening in Dhaka is still "today": at 23:30 on the 19th, the 20th is valid and the 19th is not', async () => {
    const t = makeTestApp({}, undefined, () => new Date('2026-12-19T17:30:00Z'));
    const a = await makeActors(t);
    const crop = (await request(t.app).post('/api/crops').set(bearer(a.admin)).send({ name: 'Lychee', category: 'Fruit', image: 'https://x.example.com/l.jpg' })).body.crop;
    expect((await post(t, a.op, batchBody(crop.id, { harvestDate: '2026-12-19' }))).status).toBe(400);
    expect((await post(t, a.op, batchBody(crop.id, { harvestDate: '2026-12-20' }))).status).toBe(201);
  });
  it('ordering stays open through the harvest day and closes when it ends (canOrder/orderBlockReason)', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id, { harvestDate: '2026-12-20' });
    // Evaluate with the service clock by re-reading through apps sharing the same store at different instants
    const view = async (iso: string) => {
      const t2 = makeTestApp({}, undefined, () => new Date(iso));
      t2.store.batches.push(...t.store.batches);
      return (await request(t2.app).get(`/api/batches/${b.id}`)).body.batch;
    };
    expect((await view('2026-12-20T17:59:59Z')).canOrder).toBe(true); // 23:59:59 on the harvest day in Dhaka
    const closed = await view('2026-12-20T18:00:00Z'); // 00:00 next day
    expect(closed.canOrder).toBe(false);
    expect(closed.orderBlockReason).toBe('HARVEST_DATE_PASSED');
  });
});

describe('public reads', () => {
  it('GET /api/batches is public, open only, hides operatorEmail, includes the pagination contract', async () => {
    const { t, a, crop } = await setup();
    const b1 = await mk(t, a, crop.id);
    await mk(t, a, crop.id, { title: 'Second lot of mangoes' });
    await request(t.app).patch(`/api/batches/${b1.id}/status`).set(bearer(a.op)).send({ status: 'cancelled' });
    const res = await request(t.app).get('/api/batches');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, total: 1, page: 1, limit: 9, totalPages: 1 });
    expect(res.body.batches[0].operatorEmail).toBeUndefined();
    expect(res.body.batches[0]).toMatchObject({ title: 'Second lot of mangoes', soldKg: 0, isSoldOut: false, canOrder: true });
  });
  it('empty result: totalPages 0 (exactly as the assignment snippet)', async () => {
    const { t } = await setup();
    const res = await request(t.app).get('/api/batches?search=zzz');
    expect(res.body).toMatchObject({ batches: [], total: 0, totalPages: 0, page: 1, limit: 9 });
  });
  it('search, category, district, sort and pagination work together over HTTP', async () => {
    const { t, a, crop } = await setup();
    const lychee = (await request(t.app).post('/api/crops').set(bearer(a.admin)).send({ name: 'Lychee', category: 'Fruit', image: 'https://x.example.com/l.jpg' })).body.crop;
    const hilsa = (await request(t.app).post('/api/crops').set(bearer(a.admin)).send({ name: 'Hilsa', category: 'Fish', image: 'https://x.example.com/h.jpg' })).body.crop;
    for (let i = 0; i < 12; i++) await mk(t, a, i % 2 ? lychee.id : crop.id, { title: `Fruit lot number ${i}`, pricePerKg: 100 + (i % 3) * 10, district: i % 2 ? 'Dhaka' : 'Rajshahi', harvestDate: `2027-01-${String(10 + (i % 5)).padStart(2, '0')}` });
    await mk(t, a, hilsa.id, { title: 'Padma hilsa fresh catch', category: undefined, pricePerKg: 900, district: 'Barishal' });
    const p1 = (await request(t.app).get('/api/batches?category=Fruit&sort=price-asc&limit=5&page=1')).body;
    const p3 = (await request(t.app).get('/api/batches?category=Fruit&sort=price-asc&limit=5&page=3')).body;
    expect(p1).toMatchObject({ total: 12, totalPages: 3, limit: 5 });
    expect(p1.batches.map((b: { pricePerKg: number }) => b.pricePerKg)).toEqual([...p1.batches.map((b: { pricePerKg: number }) => b.pricePerKg)].sort((x, y) => x - y));
    expect(p3.batches).toHaveLength(2);
    expect((await request(t.app).get('/api/batches?search=hilsa')).body.batches[0].title).toBe('Padma hilsa fresh catch');
    expect((await request(t.app).get('/api/batches?search=lychee')).body.total).toBe(6); // matches crop name, not just title
    expect((await request(t.app).get('/api/batches?district=Dhaka&category=Fruit')).body.total).toBe(6);
    const desc = (await request(t.app).get('/api/batches?sort=price-desc&limit=3')).body.batches;
    expect(desc[0].pricePerKg).toBe(900);
    const hv = (await request(t.app).get('/api/batches?sort=harvest-asc&limit=3')).body.batches;
    expect(hv[0].harvestDate <= hv[1].harvestDate).toBe(true);
  });
  it('limit: default 9, clamped to 50; invalid page/limit/sort/category/district and array or operator-style params are rejected or ignored safely', async () => {
    const { t } = await setup();
    expect((await request(t.app).get('/api/batches')).body.limit).toBe(9);
    expect((await request(t.app).get('/api/batches?limit=500')).body.limit).toBe(50);
    for (const q of ['page=0', 'page=-1', 'page=x', 'limit=0', 'sort=hack', 'category=Meat', 'district=Mars', 'search=a&search=b', 'sort=price-asc&sort=latest', 'inStock=maybe', 'search=' + 'x'.repeat(101)]) {
      expect((await request(t.app).get(`/api/batches?${q}`)).status, q).toBe(400);
    }
    const inj = await request(t.app).get('/api/batches?search[$ne]=x&status=cancelled&operatorEmail=a@b.c');
    expect(inj.status).toBe(200); // unknown / bracketed keys are ignored; status stays "open" and owner filters are not client-controllable
  });
  it('GET /api/batches/:id returns any status; unknown or malformed id -> 404', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    await request(t.app).patch(`/api/batches/${b.id}/status`).set(bearer(a.op)).send({ status: 'cancelled' });
    const res = await request(t.app).get(`/api/batches/${b.id}`);
    expect(res.status).toBe(200);
    expect(res.body.batch).toMatchObject({ status: 'cancelled', canOrder: false, orderBlockReason: 'NOT_OPEN' });
    expect(res.body.batch.operatorEmail).toBeUndefined();
    expect((await request(t.app).get(`/api/batches/${'f'.repeat(24)}`)).status).toBe(404);
    expect((await request(t.app).get('/api/batches/nope')).status).toBe(404);
  });
  it('sold-out open batch is flagged and not orderable', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    t.store.batches[0]!.availableKg = 0;
    const res = await request(t.app).get(`/api/batches/${b.id}`);
    expect(res.body.batch).toMatchObject({ isSoldOut: true, canOrder: false, orderBlockReason: 'SOLD_OUT', soldKg: 100 });
    expect((await request(t.app).get('/api/batches?inStock=true')).body.total).toBe(0);
    expect((await request(t.app).get('/api/batches')).body.total).toBe(1);
  });
});

describe('PATCH /api/batches/:id — ownership, state and protected fields', () => {
  it('owner (verified) can edit; availableKg follows totalKg while preserving sold kg', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    t.store.batches[0]!.availableKg = 70; // 30 kg sold
    const res = await request(t.app).patch(`/api/batches/${b.id}`).set(bearer(a.op)).send({ totalKg: 150, pricePerKg: 130.5, title: 'Updated mango title' });
    expect(res.status).toBe(200);
    expect(res.body.batch).toMatchObject({ totalKg: 150, availableKg: 120, soldKg: 30, pricePerKg: 130.5, title: 'Updated mango title' });
  });
  it('totalKg cannot go below sold kg (400 with soldKg); equal to sold kg is allowed', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    t.store.batches[0]!.availableKg = 70;
    const low = await request(t.app).patch(`/api/batches/${b.id}`).set(bearer(a.op)).send({ totalKg: 20 });
    expect(low.status).toBe(400);
    expect(low.body.error.details[0]).toMatchObject({ path: 'totalKg', soldKg: 30 });
    expect(t.store.batches[0]).toMatchObject({ totalKg: 100, availableKg: 70 });
    const eq = await request(t.app).patch(`/api/batches/${b.id}`).set(bearer(a.op)).send({ totalKg: 30, minOrderKg: 5 });
    expect(eq.status).toBe(200);
    expect(eq.body.batch).toMatchObject({ availableKg: 0, isSoldOut: true });
  });
  it('minOrderKg cannot exceed the effective totalKg', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    expect((await request(t.app).patch(`/api/batches/${b.id}`).set(bearer(a.op)).send({ minOrderKg: 101 })).status).toBe(400);
    expect((await request(t.app).patch(`/api/batches/${b.id}`).set(bearer(a.op)).send({ totalKg: 10, minOrderKg: 11 })).status).toBe(400);
  });
  it('non-owner verified operator -> 403 FORBIDDEN and nothing changes', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    const res = await request(t.app).patch(`/api/batches/${b.id}`).set(bearer(a.op2)).send({ pricePerKg: 1 });
    expect([res.status, res.body.error.code]).toEqual([403, 'FORBIDDEN']);
    expect(t.store.batches[0]!.pricePerKg).toBe(120);
  });
  it('roles: anonymous 401, buyer 403, admin 403, unverified operator 403 OPERATOR_NOT_VERIFIED; unknown id 404; bad id 400', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    const patch = (id: string, who: Actors[keyof Actors] | null) => request(t.app).patch(`/api/batches/${id}`).set(who ? bearer(who) : {}).send({ pricePerKg: 99 });
    expect((await patch(b.id, null)).status).toBe(401);
    expect((await patch(b.id, a.buyer)).status).toBe(403);
    expect((await patch(b.id, a.admin)).status).toBe(403);
    expect((await patch(b.id, a.unverified)).body.error.code).toBe('OPERATOR_NOT_VERIFIED');
    expect((await patch('a'.repeat(24), a.op)).status).toBe(404);
    expect((await patch('xyz', a.op)).status).toBe(400);
  });
  it('protected fields are rejected (status, availableKg, cropId, owner, names)', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    for (const body of [{ status: 'delivered' }, { availableKg: 1000 }, { cropId: crop.id }, { operatorEmail: 'x@y.z' }, { farmName: 'F' }, { cropName: 'x' }, { category: 'Fish' }, { title: 'Valid new title', role: 'admin' }, {}]) {
      expect((await request(t.app).patch(`/api/batches/${b.id}`).set(bearer(a.op)).send(body)).status, JSON.stringify(body)).toBe(400);
    }
  });
  it('only OPEN batches are editable (409 BATCH_NOT_EDITABLE)', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    await request(t.app).patch(`/api/batches/${b.id}/status`).set(bearer(a.op)).send({ status: 'dispatched' });
    const res = await request(t.app).patch(`/api/batches/${b.id}`).set(bearer(a.op)).send({ pricePerKg: 5 });
    expect([res.status, res.body.error.code]).toEqual([409, 'BATCH_NOT_EDITABLE']);
  });
  it('harvestDate edit: changed value must be after today; resubmitting the unchanged date is fine', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id, { harvestDate: '2026-12-20' });
    expect((await request(t.app).patch(`/api/batches/${b.id}`).set(bearer(a.op)).send({ harvestDate: '2026-12-19' })).status).toBe(400);
    expect((await request(t.app).patch(`/api/batches/${b.id}`).set(bearer(a.op)).send({ harvestDate: '2026-12-20', pricePerKg: 125 })).status).toBe(200);
    expect((await request(t.app).patch(`/api/batches/${b.id}`).set(bearer(a.op)).send({ harvestDate: '2027-02-01' })).status).toBe(200);
  });
  it('an operator who lost verification cannot edit (create/update need a verified operator)', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    setStored(t, 'op@example.com', { isVerified: false });
    expect((await request(t.app).patch(`/api/batches/${b.id}`).set(bearer(a.op)).send({ pricePerKg: 5 })).status).toBe(403);
  });
});

describe('PATCH /api/batches/:id/status — transitions (verification NOT required, I-2)', () => {
  const st = (t: TestApp, id: string, who: Actors[keyof Actors] | null, status: unknown) => request(t.app).patch(`/api/batches/${id}/status`).set(who ? bearer(who) : {}).send({ status });
  it('valid chain open -> dispatched -> delivered; then final', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    expect((await st(t, b.id, a.op, 'dispatched')).body.batch.status).toBe('dispatched');
    expect((await st(t, b.id, a.op, 'delivered')).body.batch.status).toBe('delivered');
    const final = await st(t, b.id, a.op, 'cancelled');
    expect([final.status, final.body.error.code]).toEqual([409, 'INVALID_STATUS_TRANSITION']);
  });
  it('every invalid transition is 409; unknown status value is 400', async () => {
    const { t, a, crop } = await setup();
    const matrix: Record<string, Record<string, number>> = {
      open: { dispatched: 200, delivered: 409, cancelled: 200 },
      dispatched: { dispatched: 409, delivered: 200, cancelled: 409 },
      delivered: { dispatched: 409, delivered: 409, cancelled: 409 },
      cancelled: { dispatched: 409, delivered: 409, cancelled: 409 },
    };
    for (const [from, tos] of Object.entries(matrix)) for (const [to, code] of Object.entries(tos)) {
      const b = await mk(t, a, crop.id);
      t.store.batches.find((x) => x._id === b.id)!.status = from;
      expect((await st(t, b.id, a.op, to)).status, `${from} -> ${to}`).toBe(code);
    }
    const b = await mk(t, a, crop.id);
    for (const bad of ['open', 'sold', '', null, 5, ['dispatched']]) expect((await st(t, b.id, a.op, bad)).status, JSON.stringify(bad)).toBe(400);
  });
  it('an UNVERIFIED operator can still dispatch/deliver/cancel their existing batches (I-2)', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    setStored(t, 'op@example.com', { isVerified: false });
    expect((await st(t, b.id, a.op, 'dispatched')).status).toBe(200);
    expect((await st(t, b.id, a.op, 'delivered')).status).toBe(200);
  });
  it('ownership and roles: non-owner 403, buyer 403, admin 403, anonymous 401, unknown 404', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    expect((await st(t, b.id, a.op2, 'dispatched')).status).toBe(403);
    expect((await st(t, b.id, a.buyer, 'dispatched')).status).toBe(403);
    expect((await st(t, b.id, a.admin, 'dispatched')).status).toBe(403);
    expect((await st(t, b.id, null, 'dispatched')).status).toBe(401);
    expect((await st(t, 'a'.repeat(24), a.op, 'dispatched')).status).toBe(404);
    expect(t.store.batches[0]!.status).toBe('open');
  });
  it('updates the related orders: dispatch, deliver, and cancel (confirmed -> cancelled + refund_pending; pending/failed -> cancelled)', async () => {
    const { t, a, crop } = await setup();
    const mkOrders = (batchId: string) => t.store.orders.push(
      { batchId, status: 'confirmed', paymentStatus: 'paid' }, { batchId, status: 'confirmed', paymentStatus: 'paid' },
      { batchId, status: 'pending', paymentStatus: 'unpaid' }, { batchId, status: 'failed', paymentStatus: 'unpaid' },
    );
    const b1 = await mk(t, a, crop.id);
    mkOrders(b1.id);
    const disp = await st(t, b1.id, a.op, 'dispatched');
    expect(disp.body.affectedOrders).toBe(2);
    expect(t.store.orders.filter((o) => o.status === 'dispatched')).toHaveLength(2);
    expect((await st(t, b1.id, a.op, 'delivered')).body.affectedOrders).toBe(2);
    t.store.orders.length = 0;
    const b2 = await mk(t, a, crop.id);
    mkOrders(b2.id);
    const canc = await st(t, b2.id, a.op, 'cancelled');
    expect(canc.body.affectedOrders).toBe(2);
    expect(t.store.orders.filter((o) => o.status === 'cancelled' && o.paymentStatus === 'refund_pending')).toHaveLength(2);
    expect(t.store.orders.filter((o) => o.status === 'cancelled' && o.paymentStatus === 'unpaid')).toHaveLength(2);
  });
});

describe('DELETE /api/batches/:id', () => {
  const del = (t: TestApp, id: string, who: Actors[keyof Actors] | null) => request(t.app).delete(`/api/batches/${id}`).set(who ? bearer(who) : {});
  it('owner deletes a batch with no paid orders; unpaid pending/failed orders become cancelled', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    t.store.orders.push({ batchId: b.id, status: 'pending', paymentStatus: 'unpaid' }, { batchId: b.id, status: 'failed', paymentStatus: 'unpaid' });
    expect((await del(t, b.id, a.op)).status).toBe(200);
    expect(t.store.batches).toHaveLength(0);
    expect(t.store.orders.every((o) => o.status === 'cancelled')).toBe(true);
  });
  it('blocked (409 BATCH_HAS_CONFIRMED_ORDERS) when a confirmed, dispatched or delivered order exists; nothing is changed', async () => {
    for (const status of ['confirmed', 'dispatched', 'delivered']) {
      const { t, a, crop } = await setup();
      const b = await mk(t, a, crop.id);
      t.store.orders.push({ batchId: b.id, status, paymentStatus: 'paid' }, { batchId: b.id, status: 'pending', paymentStatus: 'unpaid' });
      const res = await del(t, b.id, a.op);
      expect([res.status, res.body.error.code], status).toEqual([409, 'BATCH_HAS_CONFIRMED_ORDERS']);
      expect(t.store.batches).toHaveLength(1);
      expect(t.store.orders[1]!.status).toBe('pending');
    }
  });
  it('an UNVERIFIED operator can delete their own batch (I-2); non-owner 403; buyer 403; admin 403; anonymous 401; unknown 404; bad id 400', async () => {
    const { t, a, crop } = await setup();
    const b = await mk(t, a, crop.id);
    expect((await del(t, b.id, a.op2)).status).toBe(403);
    expect((await del(t, b.id, a.buyer)).status).toBe(403);
    expect((await del(t, b.id, a.admin)).status).toBe(403);
    expect((await del(t, b.id, null)).status).toBe(401);
    expect((await del(t, 'b'.repeat(24), a.op)).status).toBe(404);
    expect((await del(t, 'bad', a.op)).status).toBe(400);
    setStored(t, 'op@example.com', { isVerified: false });
    expect((await del(t, b.id, a.op)).status).toBe(200);
  });
});

describe('operator and admin batch lists', () => {
  it('GET /api/operator/batches returns only the caller’s batches (any status), including operatorEmail; unverified operators allowed', async () => {
    const { t, a, crop } = await setup();
    await mk(t, a, crop.id, { title: 'Operator one first lot' });
    const mine = await mk(t, a, crop.id, { title: 'Operator one second lot' });
    await mk(t, a, crop.id, { title: 'Operator two only lot' }, a.op2);
    await request(t.app).patch(`/api/batches/${mine.id}/status`).set(bearer(a.op)).send({ status: 'cancelled' });
    const res = await request(t.app).get('/api/operator/batches').set(bearer(a.op));
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.batches.every((b: { operatorEmail: string }) => b.operatorEmail === 'op@example.com')).toBe(true);
    expect((await request(t.app).get('/api/operator/batches?status=cancelled').set(bearer(a.op))).body.total).toBe(1);
    expect((await request(t.app).get('/api/operator/batches?operatorEmail=op2@example.com').set(bearer(a.op))).body.total).toBe(2); // ignored
    expect((await request(t.app).get('/api/operator/batches').set(bearer(a.unverified))).status).toBe(200);
    expect((await request(t.app).get('/api/operator/batches').set(bearer(a.buyer))).status).toBe(403);
    expect((await request(t.app).get('/api/operator/batches')).status).toBe(401);
  });
  it('GET /api/admin/batches: admin only, all operators, includes operatorEmail', async () => {
    const { t, a, crop } = await setup();
    await mk(t, a, crop.id);
    await mk(t, a, crop.id, { title: 'Operator two only lot' }, a.op2);
    const res = await request(t.app).get('/api/admin/batches').set(bearer(a.admin));
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.batches[0].operatorEmail).toBeTruthy();
    expect((await request(t.app).get('/api/admin/batches').set(bearer(a.op))).status).toBe(403);
    expect((await request(t.app).get('/api/admin/batches')).status).toBe(401);
  });
});
