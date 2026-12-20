import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { bearer } from '../support/actors.js';
import { orderBody, orderWorld, type World } from '../support/orderFixtures.js';

/** MOCKED SSLCommerz + in-memory repos: proves the settlement DECISIONS and HTTP behaviour. Real atomicity/concurrency: tests/integration (MongoDB). */
const placed = async (qty = 10) => {
  const w = await orderWorld();
  const res = await w.place(w.a.buyer, orderBody(w.batch.id, { quantityKg: qty }));
  const order = res.body.order as { id: string; tranId: string; totalAmount: number };
  return { ...w, order };
};
const row = (w: { t: World['t'] }) => w.t.store.orders[0]!;
const settle = (w: World & { order: { tranId: string } }, amount: string, over = {}) => {
  const valId = w.t.gateway.addValid(w.order.tranId, amount, over);
  return { valId, send: () => w.callback('success', { tran_id: w.order.tranId, val_id: valId, status: 'VALID', amount }) };
};

describe('SUCCESS callback — settlement only after server-side validation', () => {
  it('validated payment: order confirmed/paid, VALID payment stored, stock deducted once, 303 to the client success page', async () => {
    const w = await placed();
    const { valId, send } = settle(w, '1260.00');
    const res = await send();
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe(`http://localhost:3000/payment/success?tranId=${encodeURIComponent(w.order.tranId)}`);
    expect(w.t.gateway.validateCalls).toEqual([valId]);
    expect(row(w)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    expect(w.t.store.batches[0]!.availableKg).toBe(90);
    expect(w.t.store.payments).toHaveLength(1);
    expect(w.t.store.payments[0]).toMatchObject({ status: 'VALID', tranId: w.order.tranId, valId, amount: 1260, currency: 'BDT', buyerEmail: 'buyer@example.com', operatorEmail: 'op@example.com' });
    const byTran = await request(w.t.app).get(`/api/orders/by-tran/${w.order.tranId}`).set(bearer(w.a.buyer));
    expect(byTran.body.order).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
  });
  it('the callback body is never trusted: a forged status/amount in the form changes nothing without a validated val_id', async () => {
    const w = await placed();
    const res = await w.callback('success', { tran_id: w.order.tranId, val_id: 'FORGED-VAL', status: 'VALID', amount: '1260.00', currency: 'BDT', store_amount: '1200' });
    expect(res.status).toBe(303);
    expect(res.headers.location).toContain('/payment/fail');
    expect(row(w)).toMatchObject({ status: 'failed', paymentStatus: 'unpaid' });
    expect(w.t.store.batches[0]!.availableKg).toBe(100);
    expect(w.t.store.payments.map((p) => p.status)).toEqual(['FAILED']);
  });
  it('callback without val_id, with a malformed body, or with an unknown tran_id: redirect to fail without leaking, nothing changes', async () => {
    const w = await placed();
    for (const form of [{ tran_id: w.order.tranId } as Record<string, string>, {}, { tran_id: 'KH-UNKNOWN', val_id: 'V1' }, { tran_id: '$ne', val_id: 'V1' }, { tran_id: 'x'.repeat(200), val_id: 'V' }]) {
      const res = await w.callback('success', form);
      expect(res.status).toBe(303);
      expect(res.headers.location).toBe('http://localhost:3000/payment/fail');
    }
    expect(row(w)).toMatchObject({ status: 'pending', paymentStatus: 'unpaid' });
    expect(w.t.store.payments).toHaveLength(0);
    expect(w.t.gateway.validateCalls).toHaveLength(0);
  });
  it('JSON body or query-string forgery is ignored (only form posts carrying real ids are even parsed)', async () => {
    const w = await placed();
    const res = await request(w.t.app).post(`/api/payment/success?tran_id=${w.order.tranId}&val_id=V1`).send({ status: 'VALID' });
    expect(res.headers.location).toBe('http://localhost:3000/payment/fail');
    expect(row(w).status).toBe('pending');
  });

  it('transaction ID mismatch: a genuine val_id of ANOTHER transaction cannot settle this order', async () => {
    const w = await placed();
    const other = w.t.gateway.addValid('KH-SOMEONE-ELSE', '1260.00');
    const res = await w.callback('success', { tran_id: w.order.tranId, val_id: other });
    expect(res.headers.location).toContain('/payment/fail');
    expect(row(w)).toMatchObject({ status: 'failed', paymentStatus: 'unpaid' });
    expect(w.t.store.batches[0]!.availableKg).toBe(100);
  });
  it('amount mismatch (under, over, one paisa off) is never confirmed', async () => {
    for (const amount of ['1.00', '1259.99', '1260.01', '99999.00']) {
      const w = await placed();
      await settle(w, amount).send();
      expect(row(w), amount).toMatchObject({ status: 'failed', paymentStatus: 'unpaid' });
      expect(w.t.store.batches[0]!.availableKg).toBe(100);
      expect(w.t.store.payments.every((p) => p.status === 'FAILED')).toBe(true);
    }
  });
  it('currency mismatch is never confirmed', async () => {
    const w = await placed();
    await settle(w, '1260.00', { currencyType: 'USD' }).send();
    expect(row(w)).toMatchObject({ status: 'failed', paymentStatus: 'unpaid' });
    expect(w.t.store.payments).toHaveLength(1);
    expect(w.t.store.payments[0]!.status).toBe('FAILED');
  });
  it('non-VALID gateway statuses (FAILED, CANCELLED, INVALID_TRANSACTION, EXPIRED) are never confirmed', async () => {
    for (const status of ['FAILED', 'CANCELLED', 'INVALID_TRANSACTION', 'EXPIRED', 'UNATTEMPTED']) {
      const w = await placed();
      await settle(w, '1260.00', { status }).send();
      expect(row(w), status).toMatchObject({ status: 'failed', paymentStatus: 'unpaid' });
    }
  });
  it('VALIDATED (the gateway\'s second positive status) is accepted', async () => {
    const w = await placed();
    await settle(w, '1260.00', { status: 'VALIDATED' }).send();
    expect(row(w)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
  });
  it('Validation API unreachable: NOTHING changes (order stays pending, no ledger row), buyer still lands on the pending-aware success page; a later retry of the callback settles it', async () => {
    const w = await placed();
    const { valId } = settle(w, '1260.00');
    w.t.gateway.validationFails = true;
    const res = await w.callback('success', { tran_id: w.order.tranId, val_id: valId });
    expect(res.headers.location).toContain('/payment/success');
    expect(row(w)).toMatchObject({ status: 'pending', paymentStatus: 'unpaid' });
    expect(w.t.store.payments).toHaveLength(0);
    w.t.gateway.validationFails = false;
    await w.callback('success', { tran_id: w.order.tranId, val_id: valId });
    expect(row(w)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
  });
});

describe('duplicate callbacks and replay', () => {
  it('the same success callback delivered many times: one payment row, one stock decrement, and the gateway is asked only once', async () => {
    const w = await placed();
    const { send } = settle(w, '1260.00');
    for (let i = 0; i < 6; i++) expect((await send()).status).toBe(303);
    expect(w.t.store.payments.filter((p) => p.status === 'VALID')).toHaveLength(1);
    expect(w.t.store.batches[0]!.availableKg).toBe(90);
    expect(w.t.gateway.validateCalls).toHaveLength(1);
  });
  it('IPN + browser success for the same payment settle exactly once', async () => {
    const w = await placed();
    const { valId, send } = settle(w, '1260.00');
    expect((await w.callback('ipn', { tran_id: w.order.tranId, val_id: valId, status: 'VALID' })).status).toBe(200);
    await send();
    expect(w.t.store.payments.filter((p) => p.status === 'VALID')).toHaveLength(1);
    expect(w.t.store.batches[0]!.availableKg).toBe(90);
  });
  it('a late FAIL or CANCEL callback after success can never downgrade the paid order nor pollute the ledger', async () => {
    const w = await placed();
    await settle(w, '1260.00').send();
    for (const p of ['fail', 'cancel'] as const) await w.callback(p, { tran_id: w.order.tranId });
    expect(row(w)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    expect(w.t.store.payments.map((p) => p.status)).toEqual(['VALID']);
  });
});

describe('FAIL / CANCEL callbacks', () => {
  it('fail: order pending -> failed, a FAILED payment row, no stock change, 303 to /payment/fail; duplicates add nothing', async () => {
    const w = await placed();
    for (let i = 0; i < 3; i++) {
      const res = await w.callback('fail', { tran_id: w.order.tranId, status: 'FAILED' });
      expect(res.headers.location).toBe(`http://localhost:3000/payment/fail?tranId=${encodeURIComponent(w.order.tranId)}`);
    }
    expect(row(w)).toMatchObject({ status: 'failed', paymentStatus: 'unpaid' });
    expect(w.t.store.payments.map((p) => p.status)).toEqual(['FAILED']);
    expect(w.t.store.batches[0]!.availableKg).toBe(100);
  });
  it('cancel: order pending -> failed with a CANCELLED payment row, 303 to /payment/cancel', async () => {
    const w = await placed();
    const res = await w.callback('cancel', { tran_id: w.order.tranId });
    expect(res.headers.location).toContain('/payment/cancel?tranId=');
    expect(row(w)).toMatchObject({ status: 'failed', paymentStatus: 'unpaid' });
    expect(w.t.store.payments.map((p) => p.status)).toEqual(['CANCELLED']);
  });
  it('unknown tran_id and garbage bodies redirect without detail and change nothing', async () => {
    const w = await placed();
    for (const p of ['fail', 'cancel'] as const) {
      expect((await w.callback(p, { tran_id: 'KH-NOPE' })).headers.location).toBe(`http://localhost:3000/payment/${p === 'fail' ? 'fail' : 'fail'}`);
      expect((await w.callback(p, {})).status).toBe(303);
    }
    expect(w.t.store.payments).toHaveLength(0);
  });
  it('a failed order can still be paid later: retry, then a validated success confirms it (failed -> confirmed)', async () => {
    const w = await placed();
    await w.callback('fail', { tran_id: w.order.tranId });
    const retry = await request(w.t.app).post(`/api/orders/${w.order.id}/retry-payment`).set(bearer(w.a.buyer));
    const newTran = retry.body.order.tranId as string;
    const valId = w.t.gateway.addValid(newTran, '1260.00');
    await w.callback('success', { tran_id: newTran, val_id: valId });
    expect(row(w)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    expect(w.t.store.payments.map((p) => `${p.tranId === newTran ? 'new' : 'old'}:${p.status}`)).toEqual(['old:FAILED', 'new:VALID']); // history preserved
    expect(w.t.store.orders).toHaveLength(1);
    expect(w.t.store.batches[0]!.availableKg).toBe(90);
  });
});

describe('payment retry collisions', () => {
  it('late VALID payment for a rotated-out tranId is still honoured exactly once (money was received)', async () => {
    const w = await placed();
    const oldTran = w.order.tranId;
    const oldVal = w.t.gateway.addValid(oldTran, '1260.00');
    const retry = await request(w.t.app).post(`/api/orders/${w.order.id}/retry-payment`).set(bearer(w.a.buyer));
    expect(retry.body.order.tranId).not.toBe(oldTran);
    await w.callback('success', { tran_id: oldTran, val_id: oldVal });
    expect(row(w)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    expect(w.t.store.batches[0]!.availableKg).toBe(90);
    // the buyer ALSO pays the new attempt: second VALID payment is recorded but never deducts stock again
    const newVal = w.t.gateway.addValid(retry.body.order.tranId, '1260.00');
    await w.callback('success', { tran_id: retry.body.order.tranId, val_id: newVal });
    expect(w.t.store.payments.filter((p) => p.status === 'VALID')).toHaveLength(2);
    expect(w.t.store.batches[0]!.availableKg).toBe(90);
    expect(row(w)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    expect((await request(w.t.app).post(`/api/orders/${w.order.id}/retry-payment`).set(bearer(w.a.buyer))).body.error.code).toBe('ORDER_NOT_RETRYABLE');
  });
});

describe('payment validated but inventory depleted (approved exceptional case)', () => {
  it('payment row preserved, order cancelled + refund_pending(INVENTORY_UNAVAILABLE), stock never negative, honest response', async () => {
    const w = await placed(10);
    w.t.store.batches[0]!.availableKg = 4; // others bought the stock while this buyer was at the gateway
    const { valId, send } = settle(w, '1260.00');
    const res = await send();
    expect(res.headers.location).toContain('/payment/success'); // the page renders server truth from by-tran
    expect(row(w)).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending', refundReason: 'INVENTORY_UNAVAILABLE' });
    expect(w.t.store.batches[0]!.availableKg).toBe(4);
    expect(w.t.store.payments).toHaveLength(1);
    expect(w.t.store.payments[0]).toMatchObject({ status: 'VALID', tranId: w.order.tranId, valId, amount: 1260 });
    const view = await request(w.t.app).get(`/api/orders/by-tran/${w.order.tranId}`).set(bearer(w.a.buyer));
    expect(view.body.order).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending', refundReason: 'INVENTORY_UNAVAILABLE', tranId: w.order.tranId });
    // a duplicate callback does not flip anything
    await send();
    expect(w.t.store.payments).toHaveLength(1);
  });
  it('batch no longer open (dispatched/cancelled) at payment time: refund_pending, no stock change', async () => {
    for (const status of ['dispatched', 'cancelled']) {
      const w = await placed();
      w.t.store.batches[0]!.status = status;
      await settle(w, '1260.00').send();
      expect(row(w), status).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending', refundReason: 'INVENTORY_UNAVAILABLE' });
      expect(w.t.store.batches[0]!.availableKg).toBe(100);
    }
  });
  it('order already cancelled by the operator (batch cancel/delete) before a late payment: refund_pending(BATCH_CANCELLED), payment kept', async () => {
    const w = await placed();
    await request(w.t.app).patch(`/api/batches/${w.batch.id}/status`).set(bearer(w.a.op)).send({ status: 'cancelled' });
    expect(row(w)).toMatchObject({ status: 'cancelled', paymentStatus: 'unpaid' });
    await settle(w, '1260.00').send();
    expect(row(w)).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending', refundReason: 'BATCH_CANCELLED' });
    expect(w.t.store.payments.map((p) => p.status)).toEqual(['VALID']);
  });
});

describe('order lifecycle via batch status (existing Phase 3 rules + paid orders)', () => {
  it('paid order follows dispatch -> deliver; cancelling a batch refund-marks paid orders and cancels unpaid ones; buyers cannot cancel or change status', async () => {
    const w = await placed();
    await settle(w, '1260.00').send();
    const unpaid = (await w.place(w.a.buyer, orderBody(w.batch.id, { quantityKg: 6 }))).body.order;
    // buyer cannot change anything: no endpoint exists for it
    for (const [m, u] of [['patch', `/api/orders/${w.order.id}`], ['put', `/api/orders/${w.order.id}`], ['delete', `/api/orders/${w.order.id}`], ['post', `/api/orders/${w.order.id}/cancel`], ['patch', `/api/orders/${w.order.id}/status`]] as const) {
      const r = await request(w.t.app)[m](u).set(bearer(w.a.buyer)).send({ status: 'cancelled', paymentStatus: 'paid' });
      expect(r.status, `${m} ${u}`).toBe(404);
    }
    expect(row(w)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    const cancel = await request(w.t.app).patch(`/api/batches/${w.batch.id}/status`).set(bearer(w.a.op)).send({ status: 'cancelled' });
    expect(cancel.body.affectedOrders).toBe(1);
    expect(w.t.store.orders.find((o) => o.id === w.order.id)).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending', refundReason: 'BATCH_CANCELLED' });
    expect(w.t.store.orders.find((o) => o.id === unpaid.id)).toMatchObject({ status: 'cancelled', paymentStatus: 'unpaid' });
  });
  it('dispatch and deliver move paid orders; status values cannot be forced by invalid transitions', async () => {
    const w = await placed();
    await settle(w, '1260.00').send();
    await request(w.t.app).patch(`/api/batches/${w.batch.id}/status`).set(bearer(w.a.op)).send({ status: 'dispatched' });
    expect(row(w).status).toBe('dispatched');
    expect((await request(w.t.app).patch(`/api/batches/${w.batch.id}/status`).set(bearer(w.a.op)).send({ status: 'cancelled' })).status).toBe(409);
    await request(w.t.app).patch(`/api/batches/${w.batch.id}/status`).set(bearer(w.a.op)).send({ status: 'delivered' });
    expect(row(w)).toMatchObject({ status: 'delivered', paymentStatus: 'paid' });
  });
});

describe('GET /api/payments/my', () => {
  it('buyer sees only their payment attempts (including failed and cancelled), newest first, filterable; no gateway secrets', async () => {
    const w = await placed();
    await w.callback('fail', { tran_id: w.order.tranId });
    const retry = await request(w.t.app).post(`/api/orders/${w.order.id}/retry-payment`).set(bearer(w.a.buyer));
    const valId = w.t.gateway.addValid(retry.body.order.tranId, '1260.00');
    await w.callback('success', { tran_id: retry.body.order.tranId, val_id: valId });
    const res = await request(w.t.app).get('/api/payments/my').set(bearer(w.a.buyer));
    expect(res.body).toMatchObject({ success: true, total: 2, page: 1, limit: 10, totalPages: 1 });
    expect(res.body.payments.map((p: { status: string }) => p.status)).toEqual(['VALID', 'FAILED']);
    expect(Object.keys(res.body.payments[0]).sort()).toEqual(['amount', 'batchId', 'cardType', 'createdAt', 'cropName', 'currency', 'id', 'orderId', 'status', 'tranId']);
    expect(JSON.stringify(res.body)).not.toMatch(/valId|val_id|store|password|buyerEmail|operatorEmail/);
    expect((await request(w.t.app).get('/api/payments/my?status=VALID').set(bearer(w.a.buyer))).body.total).toBe(1);
    expect((await request(w.t.app).get('/api/payments/my?status=PAID').set(bearer(w.a.buyer))).status).toBe(400);
    expect((await request(w.t.app).get('/api/payments/my').set(bearer(w.a.op))).status).toBe(403);
    expect((await request(w.t.app).get('/api/payments/my')).status).toBe(401);
  });
  it('another buyer sees none of them', async () => {
    const w = await placed();
    await w.callback('fail', { tran_id: w.order.tranId });
    const { signUp } = await import('../support/authFlow.js');
    const b2 = await signUp(w.t, { email: 'buyer2@example.com', name: 'Buyer Two' });
    expect((await request(w.t.app).get('/api/payments/my').set(bearer(b2))).body.total).toBe(0);
  });
});

describe('IPN', () => {
  it('always answers 200; FAILED/CANCELLED mark the attempt; garbage and unknown ids are harmless', async () => {
    const w = await placed();
    expect((await w.callback('ipn', {})).status).toBe(200);
    expect((await w.callback('ipn', { tran_id: 'KH-NOPE', status: 'VALID', val_id: 'V' })).status).toBe(200);
    expect((await w.callback('ipn', { tran_id: w.order.tranId, status: 'CANCELLED' })).status).toBe(200);
    expect(w.t.store.payments.map((p) => p.status)).toEqual(['CANCELLED']);
    expect(row(w).status).toBe('failed');
  });
  it('a forged VALID IPN without a validated val_id does not confirm anything', async () => {
    const w = await placed();
    expect((await w.callback('ipn', { tran_id: w.order.tranId, status: 'VALID', val_id: 'FAKE', amount: '1260.00' })).status).toBe(200);
    expect(row(w).paymentStatus).toBe('unpaid');
    expect(w.t.store.batches[0]!.availableKg).toBe(100);
  });
  it('gateway outage during IPN still answers 200 and changes nothing', async () => {
    const w = await placed();
    const { valId } = settle(w, '1260.00');
    w.t.gateway.validationFails = true;
    expect((await w.callback('ipn', { tran_id: w.order.tranId, status: 'VALID', val_id: valId })).status).toBe(200);
    expect(row(w).status).toBe('pending');
  });
});
