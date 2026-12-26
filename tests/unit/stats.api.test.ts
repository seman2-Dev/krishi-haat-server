import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { bearer } from '../support/actors.js';
import { orderBody, orderWorld } from '../support/orderFixtures.js';

/** MOCKED gateway + in-memory repos. Proves HTTP/auth/shape/arithmetic decisions; the real Mongo aggregation pipelines are only covered by integration tests (pending CI). */
async function world() {
  const w = await orderWorld();
  const o1 = (await w.place(w.a.buyer, orderBody(w.batch.id, { quantityKg: 10 }))).body.order;
  await w.webhook({ kind: 'paid', sessionId: 'cs_test_stats', orderId: o1.id, tranId: o1.tranId, amountPaisa: 126000, currency: 'bdt', paymentIntentId: 'pi_test_stats' });
  await w.place(w.a.buyer, orderBody(w.batch.id, { quantityKg: 5 })); // stays pending/unpaid
  return w;
}

describe('dashboard stats', () => {
  it('buyer stats count only paid kg/amount; pending orders are not "spent"', async () => {
    const w = await world();
    const r = await request(w.t.app).get('/api/user/stats').set(bearer(w.a.buyer));
    expect(r.status).toBe(200);
    expect(r.body.stats).toEqual({ totalOrders: 2, activeOrders: 1, totalKg: 10, totalSpent: 1260 });
  });
  it('operator stats: revenue from VALID payments, owner-scoped, unverified operators allowed (I-2)', async () => {
    const w = await world();
    const r = await request(w.t.app).get('/api/operator/stats').set(bearer(w.a.op));
    expect(r.body).toMatchObject({ success: true, isVerified: true, stats: { totalBatches: 1, openBatches: 1, totalKgSold: 10, totalRevenue: 1260, refundPendingAmount: 0 } });
    const other = await request(w.t.app).get('/api/operator/stats').set(bearer(w.a.op2));
    expect(other.body.stats).toMatchObject({ totalBatches: 0, totalRevenue: 0 });
    const unv = await request(w.t.app).get('/api/operator/stats').set(bearer(w.a.unverified));
    expect(unv.status).toBe(200);
    expect(unv.body.isVerified).toBe(false);
  });
  it('refund-pending amount is reported separately from revenue after a batch cancellation', async () => {
    const w = await world();
    await request(w.t.app).patch(`/api/batches/${w.batch.id}/status`).set(bearer(w.a.op)).send({ status: 'cancelled' });
    const r = await request(w.t.app).get('/api/operator/stats').set(bearer(w.a.op));
    expect(r.body.stats).toMatchObject({ totalRevenue: 1260, refundPendingAmount: 1260 });
    const a = await request(w.t.app).get('/api/admin/stats').set(bearer(w.a.admin));
    expect(a.body.stats).toMatchObject({ totalRevenue: 1260, refundPendingAmount: 1260 });
  });
  it('admin stats: account role breakdown + revenue-by-category chart + payments list with totalValidRevenue', async () => {
    const w = await world();
    const a = await request(w.t.app).get('/api/admin/stats').set(bearer(w.a.admin));
    expect(a.body.stats.accounts).toEqual({ total: 5, user: 1, operator: 3, admin: 1, operatorsPendingVerification: 1 });
    expect(a.body.stats.totalBatches).toBe(1);
    expect(a.body.chart).toEqual({ type: 'revenueByCategory', data: [{ category: 'Fruit', revenue: 1260, orders: 1 }] });
    const p = await request(w.t.app).get('/api/admin/payments?limit=1').set(bearer(w.a.admin));
    expect(p.body).toMatchObject({ total: 1, totalValidRevenue: 1260, limit: 1, totalPages: 1 });
    expect(p.body.payments[0]).toMatchObject({ buyerEmail: 'buyer@example.com', operatorEmail: 'op@example.com', status: 'VALID', amount: 1260 });
    expect((await request(w.t.app).get('/api/admin/payments?status=BOGUS').set(bearer(w.a.admin))).status).toBe(400);
  });
  it('role matrix: 401 anonymous, 403 wrong role', async () => {
    const w = await world();
    for (const url of ['/api/user/stats', '/api/operator/stats', '/api/admin/stats', '/api/admin/payments']) expect((await request(w.t.app).get(url)).status).toBe(401);
    expect((await request(w.t.app).get('/api/admin/stats').set(bearer(w.a.buyer))).status).toBe(403);
    expect((await request(w.t.app).get('/api/admin/payments').set(bearer(w.a.op))).status).toBe(403);
    expect((await request(w.t.app).get('/api/operator/stats').set(bearer(w.a.buyer))).status).toBe(403);
    expect((await request(w.t.app).get('/api/user/stats').set(bearer(w.a.op))).status).toBe(403);
  });
});
