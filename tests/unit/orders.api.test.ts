import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { bearer } from '../support/actors.js';
import { orderBody, orderWorld } from '../support/orderFixtures.js';

describe('POST /api/orders — authorization', () => {
  it('anonymous 401; operators and admin 403 (buyers only); buyer 201', async () => {
    const { a, batch, place, t } = await orderWorld();
    expect((await place(null, orderBody(batch.id))).status).toBe(401);
    expect((await place(a.op, orderBody(batch.id))).status).toBe(403);
    expect((await place(a.unverified, orderBody(batch.id))).status).toBe(403);
    expect((await place(a.admin, orderBody(batch.id))).status).toBe(403);
    expect(t.store.orders).toHaveLength(0);
    expect((await place(a.buyer, orderBody(batch.id))).status).toBe(201);
  });
});

describe('POST /api/orders — happy path and server-side pricing', () => {
  it('creates a pending/unpaid order, computes the total on the server, returns the official gateway URL, deducts NO stock', async () => {
    const { a, batch, place, t } = await orderWorld();
    const res = await place(a.buyer, orderBody(batch.id));
    expect(res.status).toBe(201);
    expect(res.body.gatewayUrl).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    expect(res.body.order).toMatchObject({
      batchId: batch.id, quantityKg: 10, pricePerKg: 120, deliveryCharge: 60, totalAmount: 1260, status: 'pending', paymentStatus: 'unpaid',
      buyerName: 'Buyer One', farmName: 'Green Farm', cropName: 'Himsagar Mango',
    });
    expect(res.body.order.tranId).toMatch(/^KH-\d{8}-[A-Za-z0-9_-]{12}$/);
    expect(t.store.batches[0]!.availableKg).toBe(100); // inventory untouched at creation and at init
    expect(t.store.payments).toHaveLength(0);
    // the gateway received only the server-computed amount and the callback URLs built from SERVER_PUBLIC_URL
    expect(t.gateway.checkoutCalls).toHaveLength(1);
    expect(t.gateway.checkoutCalls[0]).toMatchObject({
      orderId: res.body.order.id, tranId: res.body.order.tranId, amountPaisa: 126000, buyerEmail: 'buyer@example.com',
      successUrl: `http://localhost:3000/payment/success?tranId=${res.body.order.tranId}&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `http://localhost:3000/payment/cancel?tranId=${res.body.order.tranId}`,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/password|previousTranIds|operatorEmail/i);
  });
  it('totals use integer paisa: 3 kg x 19.99 + 35.50', async () => {
    const { a, mkBatch, place } = await orderWorld();
    const b = await mkBatch({ pricePerKg: 19.99, deliveryCharge: 35.5, minOrderKg: 1 });
    const res = await place(a.buyer, orderBody(b.id, { quantityKg: 3 }));
    expect(res.body.order.totalAmount).toBe(95.47);
  });
  it('buyer identity comes from the token, not the body', async () => {
    const { a, batch, place, t } = await orderWorld();
    expect((await place(a.buyer, orderBody(batch.id, { buyerEmail: 'victim@example.com' }))).status).toBe(400);
    await place(a.buyer, orderBody(batch.id));
    expect(t.store.orders[0]).toMatchObject({ buyerEmail: 'buyer@example.com', operatorEmail: 'op@example.com' });
  });
});

describe('POST /api/orders — mass assignment and price manipulation', () => {
  it('rejects every client-supplied price/total/status/owner/tranId field (400) and creates nothing', async () => {
    const { a, batch, place, t } = await orderWorld();
    for (const extra of [{ totalAmount: 1 }, { pricePerKg: 1 }, { deliveryCharge: 1 }, { price: 1 }, { amount: 1 }, { status: 'confirmed' }, { paymentStatus: 'paid' },
      { tranId: 'KH-HACK' }, { buyerName: 'x' }, { operatorEmail: 'x@y.z' }, { role: 'admin' }, { userId: 'x' }, { cropName: 'x' }, { _id: 'x' }]) {
      expect((await place(a.buyer, orderBody(batch.id, extra))).status, JSON.stringify(extra)).toBe(400);
    }
    expect(t.store.orders).toHaveLength(0);
    expect(t.gateway.checkoutCalls).toHaveLength(0);
  });
});

describe('POST /api/orders — quantity validation', () => {
  it('rejects zero, negative, fractional, non-finite, string, null and huge quantities (400)', async () => {
    const { a, batch, place, t } = await orderWorld();
    for (const quantityKg of [0, -5, 5.5, '10', null, true, [10], { $gt: 1 }, Number.NaN, 1e21, 1_000_001, undefined]) {
      const res = await place(a.buyer, { ...orderBody(batch.id), quantityKg });
      expect(res.status, String(JSON.stringify(quantityKg))).toBe(400);
    }
    expect((await request(t.app).post('/api/orders').set(bearer(a.buyer)).set('Content-Type', 'application/json').send('{"batchId":"' + batch.id + '","quantityKg":Infinity,"buyerPhone":"01712345678","deliveryAddress":"House 12, Road 5","deliveryDistrict":"Dhaka"}')).status).toBe(400);
    expect(t.store.orders).toHaveLength(0);
  });
  it('minimum order quantity: below min 400 with details; exactly min OK', async () => {
    const { a, batch, place } = await orderWorld();
    const low = await place(a.buyer, orderBody(batch.id, { quantityKg: 4 }));
    expect(low.status).toBe(400);
    expect(low.body.error.code).toBe('VALIDATION_ERROR');
    expect(low.body.error.details[0]).toMatchObject({ path: 'quantityKg', minOrderKg: 5, availableKg: 100 });
    expect((await place(a.buyer, orderBody(batch.id, { quantityKg: 5 }))).status).toBe(201);
  });
  it('insufficient inventory: above availableKg is 400 with details; exactly the remaining kg is allowed', async () => {
    const { a, batch, place, t } = await orderWorld();
    t.store.batches[0]!.availableKg = 12;
    const over = await place(a.buyer, orderBody(batch.id, { quantityKg: 13 }));
    expect([over.status, over.body.error.details[0].availableKg]).toEqual([400, 12]);
    expect((await place(a.buyer, orderBody(batch.id, { quantityKg: 12 }))).status).toBe(201);
  });
  it('sold out 409 SOLD_OUT', async () => {
    const { a, batch, place, t } = await orderWorld();
    t.store.batches[0]!.availableKg = 0;
    const res = await place(a.buyer, orderBody(batch.id));
    expect([res.status, res.body.error.code]).toEqual([409, 'SOLD_OUT']);
  });
  it('order total outside the gateway range (10.00 - 500000.00) is a clear 400, not a gateway failure', async () => {
    const { a, mkBatch, place, t } = await orderWorld();
    const tiny = await mkBatch({ pricePerKg: 1, deliveryCharge: 1, minOrderKg: 1 });
    expect((await place(a.buyer, orderBody(tiny.id, { quantityKg: 1 }))).status).toBe(400); // 2.00 BDT
    const huge = await mkBatch({ pricePerKg: 100000, deliveryCharge: 60, minOrderKg: 1, totalKg: 1000 });
    expect((await place(a.buyer, orderBody(huge.id, { quantityKg: 6 }))).status).toBe(400); // 600060.00 BDT
    expect(t.store.orders).toHaveLength(0);
  });
});

describe('POST /api/orders — batch state and harvest date (Asia/Dhaka)', () => {
  it('missing batch 404; malformed or injected batchId 400; non-open batches 409 BATCH_NOT_OPEN', async () => {
    const { a, batch, place, t } = await orderWorld();
    expect((await place(a.buyer, orderBody('e'.repeat(24)))).status).toBe(404);
    expect((await place(a.buyer, orderBody('nope'))).status).toBe(400);
    expect((await place(a.buyer, { ...orderBody(batch.id), batchId: { $ne: null } })).status).toBe(400);
    for (const status of ['dispatched', 'delivered', 'cancelled']) {
      t.store.batches[0]!.status = status;
      const res = await place(a.buyer, orderBody(batch.id));
      expect([res.status, res.body.error.code], status).toEqual([409, 'BATCH_NOT_OPEN']);
    }
    expect(t.store.orders).toHaveLength(0);
  });
  it('ordering stays open through the whole harvest day and closes at 00:00 the next day in Dhaka', async () => {
    let clock = new Date('2026-12-19T08:00:00Z');
    const w = await orderWorld({}, () => clock);
    const b = await w.mkBatch({ harvestDate: '2026-12-20' });
    clock = new Date('2026-12-20T17:59:59Z'); // 23:59:59 on the harvest day in Dhaka
    expect((await w.place(w.a.buyer, orderBody(b.id))).status).toBe(201);
    clock = new Date('2026-12-20T18:00:00Z'); // 00:00:00 the next day
    const late = await w.place(w.a.buyer, orderBody(b.id));
    expect([late.status, late.body.error.code]).toEqual([409, 'HARVEST_DATE_PASSED']);
  });
  it('an expired-but-open batch is rejected even when stock remains (UTC would still call it the same day)', async () => {
    let clock = new Date('2026-12-19T08:00:00Z');
    const w = await orderWorld({}, () => clock);
    const b = await w.mkBatch({ harvestDate: '2026-12-20' });
    clock = new Date('2026-12-20T20:00:00Z'); // 21 Dec 02:00 Dhaka but still 20 Dec in UTC
    expect((await w.place(w.a.buyer, orderBody(b.id))).body.error.code).toBe('HARVEST_DATE_PASSED');
  });
  it('rejects bad buyer fields: phone, short address, unknown district', async () => {
    const { a, batch, place } = await orderWorld();
    for (const over of [{ buyerPhone: '12345' }, { buyerPhone: '+8801712345678x' }, { deliveryAddress: 'abc' }, { deliveryDistrict: 'Atlantis' }, { deliveryAddress: 'x'.repeat(301) }]) {
      expect((await place(a.buyer, orderBody(batch.id, over))).status, JSON.stringify(over)).toBe(400);
    }
  });
});

describe('POST /api/orders — gateway', () => {
  it('not configured: 503 PAYMENT_NOT_CONFIGURED and NO order is created', async () => {
    const { a, batch, place, t } = await orderWorld();
    t.gateway.configured = false;
    const res = await place(a.buyer, orderBody(batch.id));
    expect([res.status, res.body.error.code]).toEqual([503, 'PAYMENT_NOT_CONFIGURED']);
    expect(t.store.orders).toHaveLength(0);
    expect(t.gateway.checkoutCalls).toHaveLength(0);
  });
  it('gateway refuses or is unreachable: 502 PAYMENT_GATEWAY_ERROR, the order is marked failed (never left pending), stock untouched', async () => {
    const { a, batch, place, t } = await orderWorld();
    t.gateway.checkoutFails = true;
    const res = await place(a.buyer, orderBody(batch.id));
    expect([res.status, res.body.error.code]).toEqual([502, 'PAYMENT_GATEWAY_ERROR']);
    expect(t.store.orders[0]).toMatchObject({ status: 'failed', paymentStatus: 'unpaid' });
    expect(t.store.batches[0]!.availableKg).toBe(100);
  });
  it('transaction ids are unique per attempt; a collision is retried transparently', async () => {
    const { a, batch, place, t } = await orderWorld();
    const ids = new Set<string>();
    for (let i = 0; i < 5; i++) ids.add((await place(a.buyer, orderBody(batch.id))).body.order.tranId);
    expect(ids.size).toBe(5);
    expect(new Set(t.store.orders.map((o) => o.tranId)).size).toBe(5);
  });
});

describe('retry payment (I-4)', () => {
  const failedOrder = async () => {
    const w = await orderWorld();
    w.t.gateway.checkoutFails = true;
    const first = await w.place(w.a.buyer, orderBody(w.batch.id));
    w.t.gateway.checkoutFails = false;
    return { ...w, first: w.t.store.orders[0]!, firstRes: first };
  };
  it('retries on the SAME order with a NEW tranId, keeps the previous id, no duplicate order, no stock change', async () => {
    const { a, t, first } = await failedOrder();
    const oldTran = first.tranId;
    const res = await request(t.app).post(`/api/orders/${first.id}/retry-payment`).set(bearer(a.buyer));
    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ id: first.id, status: 'pending', paymentStatus: 'unpaid' });
    expect(res.body.order.tranId).not.toBe(oldTran);
    expect(res.body.gatewayUrl).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    expect(t.store.orders).toHaveLength(1);
    expect(t.store.orders[0]!.previousTranIds).toEqual([oldTran]);
    expect(t.store.batches[0]!.availableKg).toBe(100);
    expect(JSON.stringify(res.body)).not.toContain('previousTranIds');
  });
  it('is owner-only (other buyers and unknown ids get 404), buyers only (403) and authenticated (401)', async () => {
    const { a, t, first } = await failedOrder();
    const other = (await import('../support/authFlow.js')).signUp;
    const b2 = await other(t, { email: 'buyer2@example.com', name: 'Buyer Two' });
    const url = `/api/orders/${first.id}/retry-payment`;
    expect((await request(t.app).post(url).set(bearer(b2))).status).toBe(404);
    expect((await request(t.app).post(`/api/orders/${'a'.repeat(24)}/retry-payment`).set(bearer(a.buyer))).status).toBe(404);
    expect((await request(t.app).post('/api/orders/bad/retry-payment').set(bearer(a.buyer))).status).toBe(404);
    expect((await request(t.app).post(url).set(bearer(a.op))).status).toBe(403);
    expect((await request(t.app).post(url)).status).toBe(401);
    expect(t.store.orders[0]!.previousTranIds).toEqual([]);
  });
  it('not retryable: paid, refund_pending, cancelled, dispatched/delivered orders, closed or sold-out batches, a quantity now below the minimum', async () => {
    const { a, t, first } = await failedOrder();
    const retry = () => request(t.app).post(`/api/orders/${first.id}/retry-payment`).set(bearer(a.buyer));
    for (const [status, paymentStatus] of [['confirmed', 'paid'], ['cancelled', 'refund_pending'], ['cancelled', 'unpaid'], ['dispatched', 'paid'], ['delivered', 'paid']]) {
      Object.assign(t.store.orders[0]!, { status, paymentStatus });
      const r = await retry();
      expect([r.status, r.body.error.code], `${status}/${paymentStatus}`).toEqual([409, 'ORDER_NOT_RETRYABLE']);
    }
    Object.assign(t.store.orders[0]!, { status: 'failed', paymentStatus: 'unpaid' });
    t.store.batches[0]!.status = 'cancelled';
    expect((await retry()).body.error.details.reason).toBe('BATCH_NOT_OPEN');
    t.store.batches[0]!.status = 'open';
    t.store.batches[0]!.availableKg = 3; // fewer than the 10 kg of this order
    expect((await retry()).status).toBe(409);
    t.store.batches[0]!.availableKg = 100;
    t.store.batches[0]!.minOrderKg = 50;
    expect((await retry()).status).toBe(409);
    expect(t.store.orders[0]!.previousTranIds).toEqual([]);
  });
  it('retry when the gateway is down: 502 and the order is failed again (still retryable); not configured: 503 and no rotation', async () => {
    const { a, t, first } = await failedOrder();
    const retry = () => request(t.app).post(`/api/orders/${first.id}/retry-payment`).set(bearer(a.buyer));
    t.gateway.configured = false;
    expect((await retry()).status).toBe(503);
    expect(t.store.orders[0]!.previousTranIds).toEqual([]);
    t.gateway.configured = true;
    t.gateway.checkoutFails = true;
    expect((await retry()).status).toBe(502);
    expect(t.store.orders[0]).toMatchObject({ status: 'failed' });
    t.gateway.checkoutFails = false;
    expect((await retry()).status).toBe(200);
    expect(t.store.orders[0]!.previousTranIds).toHaveLength(2);
  });
});

describe('buyer reads: ownership, 404 for others, pagination', () => {
  const twoBuyers = async () => {
    const w = await orderWorld();
    const { signUp } = await import('../support/authFlow.js');
    const b2 = await signUp(w.t, { email: 'buyer2@example.com', name: 'Buyer Two' });
    const mine = (await w.place(w.a.buyer, orderBody(w.batch.id))).body.order;
    const theirs = (await w.place(b2, orderBody(w.batch.id, { quantityKg: 6 }))).body.order;
    return { ...w, b2, mine, theirs };
  };
  it('GET /orders/my lists only the caller\'s orders, newest first, with the pagination envelope and status filter', async () => {
    const { t, a, b2, mine, place, batch } = await twoBuyers();
    await place(a.buyer, orderBody(batch.id, { quantityKg: 7 }));
    const res = await request(t.app).get('/api/orders/my?limit=1').set(bearer(a.buyer));
    expect(res.body).toMatchObject({ success: true, total: 2, page: 1, limit: 1, totalPages: 2 });
    expect(res.body.orders[0].quantityKg).toBe(7);
    expect((await request(t.app).get('/api/orders/my').set(bearer(b2))).body.total).toBe(1);
    expect((await request(t.app).get('/api/orders/my?status=confirmed').set(bearer(a.buyer))).body.total).toBe(0);
    expect((await request(t.app).get('/api/orders/my?status=pending').set(bearer(a.buyer))).body.total).toBe(2);
    for (const q of ['status=bogus', 'page=0', 'limit=0', 'status=pending&status=failed']) expect((await request(t.app).get(`/api/orders/my?${q}`).set(bearer(a.buyer))).status, q).toBe(400);
    expect((await request(t.app).get('/api/orders/my?limit=999').set(bearer(a.buyer))).body.limit).toBe(50);
    expect(mine.id).toBeTruthy();
  });
  it('GET /orders/:id and /orders/by-tran/:tranId: owner 200; other buyer, unknown and malformed ids 404; operator/admin/anonymous blocked', async () => {
    const { t, a, b2, mine, theirs } = await twoBuyers();
    expect((await request(t.app).get(`/api/orders/${mine.id}`).set(bearer(a.buyer))).body.order.id).toBe(mine.id);
    expect((await request(t.app).get(`/api/orders/by-tran/${mine.tranId}`).set(bearer(a.buyer))).body.order.id).toBe(mine.id);
    for (const url of [`/api/orders/${theirs.id}`, `/api/orders/by-tran/${theirs.tranId}`, `/api/orders/${'a'.repeat(24)}`, '/api/orders/bad', '/api/orders/by-tran/KH-nope', '/api/orders/by-tran/%24ne']) {
      expect((await request(t.app).get(url).set(bearer(a.buyer))).status, url).toBe(404);
    }
    expect((await request(t.app).get(`/api/orders/${mine.id}`).set(bearer(b2))).status).toBe(404);
    expect((await request(t.app).get(`/api/orders/${mine.id}`).set(bearer(a.op))).status).toBe(403);
    expect((await request(t.app).get(`/api/orders/${mine.id}`).set(bearer(a.admin))).status).toBe(403);
    expect((await request(t.app).get(`/api/orders/${mine.id}`)).status).toBe(401);
  });
  it('by-tran also resolves an earlier attempt\'s id (late redirects) for the owner only', async () => {
    const { t, a, b2, mine } = await twoBuyers();
    await request(t.app).post(`/api/orders/${mine.id}/retry-payment`).set(bearer(a.buyer));
    expect((await request(t.app).get(`/api/orders/by-tran/${mine.tranId}`).set(bearer(a.buyer))).body.order.id).toBe(mine.id);
    expect((await request(t.app).get(`/api/orders/by-tran/${mine.tranId}`).set(bearer(b2))).status).toBe(404);
  });
});

describe('GET /api/batches/:id/orders (operator)', () => {
  it('owner sees orders without buyer email and a paid-only summary; non-owner 403; buyer 403; admin 403; anonymous 401; unknown 404', async () => {
    const { t, a, batch, place } = await orderWorld();
    await place(a.buyer, orderBody(batch.id));
    await place(a.buyer, orderBody(batch.id, { quantityKg: 20 }));
    Object.assign(t.store.orders[1]!, { status: 'confirmed', paymentStatus: 'paid' });
    t.store.batches[0]!.availableKg = 80;
    const res = await request(t.app).get(`/api/batches/${batch.id}/orders`).set(bearer(a.op));
    expect(res.status).toBe(200);
    expect(res.body.batch).toMatchObject({ id: batch.id, totalKg: 100, availableKg: 80 });
    expect(res.body.summary).toEqual({ totalOrders: 2, kgSold: 20, revenue: 2460, kgLeft: 80 });
    expect(res.body.orders).toHaveLength(2);
    expect(Object.keys(res.body.orders[0]).sort()).toEqual(['buyerName', 'buyerPhone', 'createdAt', 'deliveryAddress', 'deliveryDistrict', 'id', 'paymentStatus', 'quantityKg', 'status', 'totalAmount']);
    expect(JSON.stringify(res.body)).not.toContain('buyer@example.com');
    expect((await request(t.app).get(`/api/batches/${batch.id}/orders`).set(bearer(a.op2))).status).toBe(403);
    expect((await request(t.app).get(`/api/batches/${batch.id}/orders`).set(bearer(a.buyer))).status).toBe(403);
    expect((await request(t.app).get(`/api/batches/${batch.id}/orders`).set(bearer(a.admin))).status).toBe(403);
    expect((await request(t.app).get(`/api/batches/${batch.id}/orders`)).status).toBe(401);
    expect((await request(t.app).get(`/api/batches/${'a'.repeat(24)}/orders`).set(bearer(a.op))).status).toBe(404);
    expect((await request(t.app).get(`/api/batches/${batch.id}/orders`).set(bearer(a.unverified))).status).toBe(403); // not theirs
  });
});
