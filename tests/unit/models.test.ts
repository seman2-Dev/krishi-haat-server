import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { Batch, Crop, Order, Payment, User } from '../../src/models.js';

const oid = () => new Types.ObjectId();
// Async validate() runs pre('validate') hooks (validateSync does not), matching what save() does.
const errs = async (doc: { validate(): Promise<unknown> }): Promise<string[]> => {
  try {
    await doc.validate();
    return [];
  } catch (e) {
    return Object.keys((e as { errors?: Record<string, unknown> }).errors ?? {});
  }
};

const batch = (o: Record<string, unknown> = {}) =>
  new Batch({
    cropId: oid(), cropName: 'Himsagar Mango', category: 'Fruit', title: 'Rajshahi Himsagar harvest',
    description: 'Sweet, tree-ripened mangoes from our family orchard.', image: 'https://example.com/m.jpg',
    district: 'Rajshahi', harvestDate: new Date('2027-06-01T18:00:00Z'), totalKg: 100, availableKg: 100,
    pricePerKg: 120, minOrderKg: 5, deliveryCharge: 60, operatorName: 'Op', operatorEmail: 'op@example.com', farmName: 'Green Farm', ...o,
  });

const order = (o: Record<string, unknown> = {}) =>
  new Order({
    batchId: oid(), batchTitle: 't', cropName: 'Mango', image: 'https://example.com/m.jpg', harvestDate: new Date(),
    operatorEmail: 'op@example.com', farmName: 'F', buyerName: 'B', buyerEmail: 'b@example.com', buyerPhone: '01712345678',
    deliveryAddress: 'House 1, Road 2', deliveryDistrict: 'Dhaka', quantityKg: 5, pricePerKg: 120, deliveryCharge: 60,
    totalAmount: 660, tranId: 'KH-1', ...o,
  });

describe('Batch model', () => {
  it('accepts a valid batch', async () => expect(await errs(batch())).toEqual([]));
  it('requires every number to be strictly positive (incl. deliveryCharge)', async () => {
    for (const f of ['totalKg', 'pricePerKg', 'minOrderKg', 'deliveryCharge']) expect(await errs(batch({ [f]: 0 }))).toContain(f);
    expect(await errs(batch({ deliveryCharge: -5 }))).toContain('deliveryCharge');
  });
  it('rejects fractional kg and availableKg > totalKg, minOrderKg > totalKg', async () => {
    expect(await errs(batch({ totalKg: 10.5, availableKg: 10 }))).toContain('totalKg');
    expect(await errs(batch({ availableKg: 101 }))).toContain('availableKg');
    expect(await errs(batch({ minOrderKg: 101 }))).toContain('minOrderKg');
  });
  it('rejects unknown district/category/status and non-https image', async () => {
    expect(await errs(batch({ district: 'Atlantis' }))).toContain('district');
    expect(await errs(batch({ category: 'Metal' }))).toContain('category');
    expect(await errs(batch({ status: 'sold' }))).toContain('status');
    expect(await errs(batch({ image: 'http://example.com/a.jpg' }))).toContain('image');
  });
  it('defaults status to open', async () => expect(batch().status).toBe('open'));
  it('declares the planned indexes, all sort keys ending in _id', async () => {
    const idx = Batch.schema.indexes().map(([k]) => Object.keys(k).join(','));
    expect(idx).toContain('status,createdAt,_id');
    expect(idx).toContain('status,pricePerKg,_id');
    expect(idx).toContain('status,harvestDate,_id');
    expect(idx).toContain('operatorEmail,createdAt');
    expect(idx).toContain('cropId');
  });
});

describe('Order model', () => {
  it('accepts a valid order with defaults', async () => {
    const o = order();
    expect(await errs(o)).toEqual([]);
    expect(o.status).toBe('pending');
    expect(o.paymentStatus).toBe('unpaid');
    expect(o.previousTranIds).toEqual([]);
  });
  it('enforces payment/status invariants', async () => {
    expect(await errs(order({ paymentStatus: 'paid', status: 'pending' }))).toContain('paymentStatus');
    expect(await errs(order({ paymentStatus: 'paid', status: 'confirmed' }))).toEqual([]);
    expect(await errs(order({ paymentStatus: 'refund_pending', status: 'confirmed' }))).toContain('paymentStatus');
    expect(await errs(order({ paymentStatus: 'refund_pending', status: 'cancelled' }))).toEqual([]);
    expect(await errs(order({ paymentStatus: 'unpaid', status: 'confirmed' }))).toContain('paymentStatus');
    // an unpaid pending/failed order becomes cancelled when its batch is cancelled or deleted
    expect(await errs(order({ paymentStatus: 'unpaid', status: 'cancelled' }))).toEqual([]);
  });
  it('validates phone, district and quantity', async () => {
    expect(await errs(order({ buyerPhone: '123' }))).toContain('buyerPhone');
    expect(await errs(order({ deliveryDistrict: 'Nowhere' }))).toContain('deliveryDistrict');
    expect(await errs(order({ quantityKg: 0 }))).toContain('quantityKg');
    expect(await errs(order({ quantityKg: 2.5 }))).toContain('quantityKg');
  });
  it('declares unique tranId', async () => {
    const u = Order.schema.indexes().find(([k]) => 'tranId' in k);
    expect(u?.[1]?.unique).toBe(true);
  });
});

describe('Payment model', () => {
  it('declares the unique {tranId,status} duplicate-callback guard', async () => {
    const u = Payment.schema.indexes().find(([k]) => Object.keys(k).join(',') === 'tranId,status');
    expect(u?.[1]?.unique).toBe(true);
  });
  it('validates status and currency', async () => {
    const p = (o: Record<string, unknown>) =>
      new Payment({ orderId: oid(), batchId: oid(), tranId: 'KH-1', amount: 660, status: 'VALID', buyerEmail: 'b@example.com', operatorEmail: 'o@example.com', cropName: 'Mango', ...o });
    expect(await errs(p({}))).toEqual([]);
    expect(await errs(p({ status: 'PENDING' }))).toContain('status');
    expect(await errs(p({ currency: 'USD' }))).toContain('currency');
    expect(await errs(p({ amount: -1 }))).toContain('amount');
  });
});

describe('Crop model', () => {
  it('requires a valid category and https image; name uniqueness is case-insensitive', async () => {
    const c = (o: Record<string, unknown> = {}) => new Crop({ name: 'Lychee', category: 'Fruit', image: 'https://example.com/l.jpg', ...o });
    expect(await errs(c())).toEqual([]);
    expect(await errs(c({ category: 'Meat' }))).toContain('category');
    expect(await errs(c({ image: 'ftp://x/y.jpg' }))).toContain('image');
    const u = Crop.schema.indexes().find(([k]) => 'name' in k);
    expect(u?.[1]?.unique).toBe(true);
    expect(u?.[1]?.collation).toEqual({ locale: 'en', strength: 2 });
  });
});

describe('User model', () => {
  it('maps the "users" collection, defaults role=user and isVerified=false, tolerates auth-owned fields', async () => {
    expect(User.collection.name).toBe('users');
    const u = new User({ name: 'Rahim', email: 'RAHIM@Example.com', emailVerified: true });
    expect(u.role).toBe('user');
    expect(u.isVerified).toBe(false);
    expect(u.email).toBe('rahim@example.com');
    expect(await errs(u)).toEqual([]);
  });
  it('rejects bad role, phone and district', async () => {
    expect(await errs(new User({ name: 'Rahim', email: 'r@e.com', role: 'root' }))).toContain('role');
    expect(await errs(new User({ name: 'Rahim', email: 'r@e.com', phone: '1' }))).toContain('phone');
    expect(await errs(new User({ name: 'Rahim', email: 'r@e.com', district: 'X' }))).toContain('district');
  });
});

describe('collections', () => {
  it('the application defines exactly five collections', async () => {
    expect([User, Crop, Batch, Order, Payment].map((m) => m.collection.name).sort()).toEqual(['batches', 'crops', 'orders', 'payments', 'users']);
  });
});
