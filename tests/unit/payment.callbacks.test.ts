import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { bearer } from '../support/actors.js';
import { orderBody, orderWorld, type World } from '../support/orderFixtures.js';

const placed = async (quantityKg = 10) => {
  const w = await orderWorld();
  const res = await w.place(w.a.buyer, orderBody(w.batch.id, { quantityKg }));
  return { ...w, order: res.body.order as { id: string; tranId: string; totalAmount: number } };
};
const row = (w: { t: World['t'] }) => w.t.store.orders[0]!;
const paidEvent = (order: { id: string; tranId: string }, over: Record<string, unknown> = {}) => ({
  kind: 'paid',
  sessionId: `cs_test_${order.tranId}`,
  orderId: order.id,
  tranId: order.tranId,
  amountPaisa: 126000,
  currency: 'bdt',
  paymentIntentId: `pi_test_${order.tranId}`,
  ...over,
});

describe('Stripe signed webhook settlement', () => {
  it('settles only a matching paid event and atomically deducts stock once', async () => {
    const w = await placed();
    const event = paidEvent(w.order);
    const res = await w.webhook(event);
    expect(res.status).toBe(200);
    expect(row(w)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    expect(w.t.store.batches[0]!.availableKg).toBe(90);
    expect(w.t.store.payments).toHaveLength(1);
    expect(w.t.store.payments[0]).toMatchObject({
      status: 'VALID', tranId: w.order.tranId, amount: 1260, currency: 'BDT',
      checkoutSessionId: event.sessionId, paymentIntentId: event.paymentIntentId,
    });
    const ownOrder = await request(w.t.app).get(`/api/orders/by-tran/${w.order.tranId}`).set(bearer(w.a.buyer));
    expect(ownOrder.body.order).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
  });

  it('rejects invalid signatures and malformed raw bodies without changing the order', async () => {
    const w = await placed();
    expect((await w.webhook(paidEvent(w.order), 'bad-signature')).status).toBe(400);
    const malformed = await request(w.t.app).post('/api/payment/webhook')
      .set('Content-Type', 'application/json').set('stripe-signature', 'test-signature').send('{bad');
    expect(malformed.status).toBe(400);
    expect(row(w)).toMatchObject({ status: 'pending', paymentStatus: 'unpaid' });
    expect(w.t.store.payments).toHaveLength(0);
    expect(w.t.store.batches[0]!.availableKg).toBe(100);
  });

  it('ignores a success-shaped event with an unknown order or attempt', async () => {
    const w = await placed();
    expect((await w.webhook(paidEvent(w.order, { orderId: 'unknown-order' }))).status).toBe(200);
    expect((await w.webhook(paidEvent(w.order, { tranId: 'unknown-attempt' }))).status).toBe(200);
    expect(row(w)).toMatchObject({ status: 'pending', paymentStatus: 'unpaid' });
    expect(w.t.store.payments).toHaveLength(0);
  });

  it('rejects currency or amount mismatches and never confirms the order', async () => {
    for (const over of [{ amountPaisa: 1 }, { currency: 'usd' }]) {
      const w = await placed();
      expect((await w.webhook(paidEvent(w.order, over))).status).toBe(200);
      expect(row(w)).toMatchObject({ status: 'failed', paymentStatus: 'unpaid' });
      expect(w.t.store.batches[0]!.availableKg).toBe(100);
      expect(w.t.store.payments.map((p) => p.status)).toEqual(['FAILED']);
    }
  });

  it('is idempotent when Stripe retries the same event', async () => {
    const w = await placed();
    const event = paidEvent(w.order);
    for (let i = 0; i < 6; i++) expect((await w.webhook(event)).status).toBe(200);
    expect(w.t.store.payments.filter((p) => p.status === 'VALID')).toHaveLength(1);
    expect(w.t.store.batches[0]!.availableKg).toBe(90);
  });

  it('marks an expired checkout failed without changing stock', async () => {
    const w = await placed();
    expect((await w.webhook({ kind: 'failed', sessionId: 'cs_expired', orderId: w.order.id, tranId: w.order.tranId })).status).toBe(200);
    expect(row(w)).toMatchObject({ status: 'failed', paymentStatus: 'unpaid' });
    expect(w.t.store.payments.map((p) => p.status)).toEqual(['FAILED']);
    expect(w.t.store.batches[0]!.availableKg).toBe(100);
  });

  it('late payment from a retried checkout is honored once; a second paid attempt is recorded without double stock deduction', async () => {
    const w = await placed();
    const oldOrder = { ...w.order };
    const failed = await w.webhook({ kind: 'failed', sessionId: 'cs_old', orderId: oldOrder.id, tranId: oldOrder.tranId });
    expect(failed.status).toBe(200);
    const retry = await request(w.t.app).post(`/api/orders/${oldOrder.id}/retry-payment`).set(bearer(w.a.buyer));
    const current = retry.body.order as { id: string; tranId: string };
    expect(current.tranId).not.toBe(oldOrder.tranId);

    await w.webhook(paidEvent(oldOrder));
    await w.webhook(paidEvent(current));
    expect(w.t.store.payments.filter((p) => p.status === 'VALID')).toHaveLength(2);
    expect(w.t.store.batches[0]!.availableKg).toBe(90);
    expect(row(w)).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
  });

  it('keeps a successful payment and marks refund pending if stock disappears before webhook settlement', async () => {
    const w = await placed();
    w.t.store.batches[0]!.availableKg = 4;
    await w.webhook(paidEvent(w.order));
    expect(row(w)).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_pending', refundReason: 'INVENTORY_UNAVAILABLE' });
    expect(w.t.store.batches[0]!.availableKg).toBe(4);
    expect(w.t.store.payments.map((p) => p.status)).toEqual(['VALID']);
  });

  it('ignores event types that do not represent a completed payment', async () => {
    const w = await placed();
    expect((await w.webhook({ kind: 'ignored' })).status).toBe(200);
    expect(row(w)).toMatchObject({ status: 'pending', paymentStatus: 'unpaid' });
    expect(w.t.store.payments).toHaveLength(0);
  });
});
