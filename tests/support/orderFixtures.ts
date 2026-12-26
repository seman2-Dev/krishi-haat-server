import request from 'supertest';
import { makeTestApp, type TestApp } from './testApp.js';
import { bearer, makeActors, type Actors } from './actors.js';

export const orderBody = (batchId: string, over: Record<string, unknown> = {}) => ({
  batchId, quantityKg: 10, buyerPhone: '01712345678', deliveryAddress: 'House 12, Road 5, Dhanmondi', deliveryDistrict: 'Dhaka', ...over,
});

/** Standard world: crop, one open batch (100 kg, 120/kg, min 5, delivery 60, harvest 2027-01-10) owned by verified operator "op". 10 kg => 1260.00 BDT. */
export async function orderWorld(over: Record<string, string> = {}, now?: () => Date) {
  const t = makeTestApp(over, undefined, now);
  const a = await makeActors(t);
  const crop = (await request(t.app).post('/api/crops').set(bearer(a.admin)).send({ name: 'Himsagar Mango', category: 'Fruit', image: 'https://images.example.com/c.jpg' })).body.crop;
  const mkBatch = async (o: Record<string, unknown> = {}, who = a.op) =>
    (await request(t.app).post('/api/batches').set(bearer(who)).send({
      cropId: crop.id, title: 'Rajshahi Himsagar harvest', description: 'Sweet tree-ripened mangoes from our family orchard.', image: 'https://images.example.com/m.jpg',
      district: 'Rajshahi', harvestDate: '2027-01-10', totalKg: 100, pricePerKg: 120, minOrderKg: 5, deliveryCharge: 60, ...o,
    })).body.batch as { id: string };
  const batch = await mkBatch();
  const place = (who: Actors[keyof Actors] | null, body: unknown) => request(t.app).post('/api/orders').set(who ? bearer(who) : {}).send(body as object);
  const webhook = (event: unknown, signature = 'test-signature') => request(t.app).post('/api/payment/webhook').set('Content-Type', 'application/json').set('stripe-signature', signature).send(JSON.stringify(event));
  return { t, a, crop, batch, mkBatch, place, webhook };
}
export type World = Awaited<ReturnType<typeof orderWorld>>;
export type { TestApp };
