import mongoose, { Types } from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Batch, Crop, Order, Payment, User } from '../../src/models.js';
import { connectTestDb, dropAndDisconnect, hasMongo } from './setup.js';

// NOT VERIFIED until it runs against a real replica set (GitHub Actions). Skipped locally when TEST_MONGODB_URI is unset.
describe.skipIf(!hasMongo)('models on a real MongoDB replica set', () => {
  beforeAll(async () => {
    await connectTestDb();
    await Promise.all([User, Crop, Batch, Order, Payment].map((m) => m.syncIndexes()));
  });
  afterAll(dropAndDisconnect);

  it('is a replica set (transactions possible)', async () => {
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    expect(hello.setName).toBeTruthy();
  });

  it('can run a multi-document transaction and roll it back', async () => {
    const session = await mongoose.startSession();
    const crop = await Crop.create({ name: 'TxCrop', category: 'Fruit', image: 'https://example.com/a.jpg' });
    await expect(
      session.withTransaction(async () => {
        await Crop.updateOne({ _id: crop._id }, { $set: { isActive: false } }, { session });
        throw new Error('abort');
      }),
    ).rejects.toThrow('abort');
    expect((await Crop.findById(crop._id))!.isActive).toBe(true);
    await session.endSession();
  });

  it('crop name is unique case-insensitively', async () => {
    await Crop.create({ name: 'Hilsa', category: 'Fish', image: 'https://example.com/h.jpg' });
    await expect(Crop.create({ name: 'hILSA', category: 'Fish', image: 'https://example.com/h.jpg' })).rejects.toMatchObject({ code: 11000 });
  });

  it('orders.tranId is unique', async () => {
    const base = {
      batchId: new Types.ObjectId(), batchTitle: 't', cropName: 'M', image: 'https://e.com/a.jpg', harvestDate: new Date(),
      operatorEmail: 'o@e.com', farmName: 'F', buyerName: 'B', buyerEmail: 'b@e.com', buyerPhone: '01712345678',
      deliveryAddress: 'House 1', deliveryDistrict: 'Dhaka', quantityKg: 1, pricePerKg: 10, deliveryCharge: 5, totalAmount: 15, tranId: 'KH-U1',
    };
    await Order.create(base);
    await expect(Order.create(base)).rejects.toMatchObject({ code: 11000 });
  });

  it('payments reject a duplicate VALID for the same tranId but allow different statuses', async () => {
    const base = { orderId: new Types.ObjectId(), batchId: new Types.ObjectId(), tranId: 'KH-P1', amount: 15, buyerEmail: 'b@e.com', operatorEmail: 'o@e.com', cropName: 'M' };
    await Payment.create({ ...base, status: 'VALID' });
    await expect(Payment.create({ ...base, status: 'VALID' })).rejects.toMatchObject({ code: 11000 });
    await expect(Payment.create({ ...base, status: 'FAILED' })).resolves.toBeTruthy();
  });
});
