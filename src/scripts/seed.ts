/* eslint-disable no-console */
import 'dotenv/config';
import { parseEnv } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { createAuth } from '../auth/auth.js';
import { mongoAuthDatabase } from '../auth/mongoDatabase.js';
import { passwordSchema } from '../auth/validation.js';
import { Crop } from '../modules/crop/crop.model.js';
import { Batch } from '../modules/batch/batch.model.js';
import { Order } from '../modules/order/order.model.js';
import { Payment } from '../modules/payment/payment.model.js';
import { User } from '../modules/user/user.model.js';
import { dhakaDayStart } from '../utils/dhakaDate.js';
import { DEMO_EMAILS, SEED_BATCHES, SEED_CROPS, SEED_ORDERS, sanityCheckPlan, soldKgByBatch } from './seedData.js';

/**
 * DEMO DATA ONLY. Usage (values come from your shell / local env, never from the repo):
 *   SEED_CONFIRM_DEMO=yes SEED_DEMO_PASSWORD='<choose one>' npm run seed
 * Refuses to run against NODE_ENV=production unless SEED_ALLOW_PRODUCTION=yes (needed to prepare the examiner demo DB).
 * Idempotent: users/crops are upserted; demo batches/orders/payments (tranId prefix "SEED-") are replaced.
 * Payments are inserted DIRECTLY as demo ledger rows; they are NOT real Stripe transactions.
 */
async function main() {
  if (process.env.SEED_CONFIRM_DEMO !== 'yes') throw new Error('Set SEED_CONFIRM_DEMO=yes to confirm this writes demo data');
  const env = parseEnv(process.env);
  if (env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== 'yes') throw new Error('Refusing to seed NODE_ENV=production without SEED_ALLOW_PRODUCTION=yes');
  const password = passwordSchema.parse(process.env.SEED_DEMO_PASSWORD);
  const problems = sanityCheckPlan();
  if (problems.length) throw new Error(`seed plan invalid: ${problems.join('; ')}`);

  await connectDb(env.MONGODB_URI, env.MONGODB_DB);
  const auth = createAuth(env, mongoAuthDatabase(env));
  const ctx = await auth.$context;
  const adapter = ctx.internalAdapter as unknown as {
    findUserByEmail(e: string): Promise<{ user: { id: string } } | null>;
    createUser(u: Record<string, unknown>): Promise<{ id: string }>;
    linkAccount(a: Record<string, unknown>): Promise<unknown>;
  };
  const people = [
    { key: 'admin', name: 'Demo Admin', role: 'admin', verified: true },
    { key: 'operatorA', name: 'Abdur Rahim', role: 'operator', verified: true, farmName: 'Rahim Orchards', district: 'Rajshahi' },
    { key: 'operatorB', name: 'Salma Khatun', role: 'operator', verified: true, farmName: 'Salma Agro Farm', district: 'Bogura' },
    { key: 'operatorUnverified', name: 'Jamal Uddin', role: 'operator', verified: false, farmName: 'Jamal Fields', district: 'Cumilla' },
    { key: 'buyerA', name: 'Karim Hossain', role: 'user', verified: false, district: 'Dhaka' },
    { key: 'buyerB', name: 'Nusrat Jahan', role: 'user', verified: false, district: 'Chattogram' },
  ] as const;
  const byKey: Record<string, { name: string; email: string }> = {};
  for (const p of people) {
    const email = DEMO_EMAILS[p.key];
    if (!(await adapter.findUserByEmail(email))) {
      const u = await adapter.createUser({ name: p.name, email, emailVerified: true });
      await adapter.linkAccount({ userId: u.id, providerId: 'credential', accountId: u.id, password: await ctx.password.hash(password) });
    }
    const extra: Record<string, unknown> = { role: p.role, isVerified: p.verified, phone: '01711000000', district: 'district' in p ? p.district : 'Dhaka' };
    if ('farmName' in p) extra.farmName = p.farmName;
    await User.updateOne({ email }, { $set: extra });
    byKey[p.key] = { name: p.name, email };
  }

  const cropIds = new Map<string, import('mongoose').Types.ObjectId>();
  for (const c of SEED_CROPS) {
    const doc = await Crop.findOneAndUpdate({ name: c.name }, { $set: { ...c, isActive: true } }, { upsert: true, new: true, collation: { locale: 'en', strength: 2 } });
    cropIds.set(c.name, doc._id as import('mongoose').Types.ObjectId);
  }

  // Replace previous demo batches/orders/payments (only SEED- orders and the batches they hang off).
  const oldBatchIds = (await Batch.find({ operatorEmail: { $in: [DEMO_EMAILS.operatorA, DEMO_EMAILS.operatorB] } }, { _id: 1 })).map((d) => d._id as import('mongoose').Types.ObjectId);
  await Payment.deleteMany({ tranId: /^SEED-/ });
  await Order.deleteMany({ tranId: /^SEED-/ });
  await Batch.deleteMany({ _id: { $in: oldBatchIds } });

  const today = dhakaDayStart(new Date());
  const sold = soldKgByBatch();
  const batchDocs = new Map<string, InstanceType<typeof Batch>>();
  for (const s of SEED_BATCHES) {
    const op = byKey[s.operator]!;
    const crop = SEED_CROPS.find((c) => c.name === s.crop)!;
    const cropId = cropIds.get(s.crop);
    if (!cropId) throw new Error(`Missing seeded crop id for ${s.crop}`);
    const harvest = new Date(today.getTime() + s.daysFromToday * 86_400_000);
    const doc = await Batch.create({
      cropId, cropName: crop.name, category: crop.category, title: s.title,
      description: `${s.title}. Grown and packed by ${op.name}; delivered across Bangladesh.`, image: crop.image,
      district: s.district as import('../modules/batch/batch.model.js').BatchDoc['district'], harvestDate: harvest, totalKg: s.totalKg, availableKg: s.totalKg - (sold.get(s.key) ?? 0),
      pricePerKg: s.pricePerKg, minOrderKg: s.minOrderKg, deliveryCharge: s.deliveryCharge,
      status: s.kind === 'soldout' ? 'open' : s.kind,
      operatorName: op.name, operatorEmail: op.email, farmName: s.operator === 'operatorA' ? 'Rahim Orchards' : 'Salma Agro Farm',
    });
    batchDocs.set(s.key, doc);
  }

  let n = 0;
  for (const o of SEED_ORDERS) {
    n += 1;
    const bd = batchDocs.get(o.batch)!;
    const buyer = byKey[o.buyer]!;
    const tranId = `SEED-${String(n).padStart(4, '0')}`;
    const total = o.qty * bd.pricePerKg + bd.deliveryCharge;
    const paid = o.kind.startsWith('paid-');
    const state = o.kind === 'paid-confirmed' ? { status: 'confirmed' as const, paymentStatus: 'paid' as const }
      : o.kind === 'paid-dispatched' ? { status: 'dispatched' as const, paymentStatus: 'paid' as const }
      : o.kind === 'paid-delivered' ? { status: 'delivered' as const, paymentStatus: 'paid' as const }
      : o.kind === 'pending' ? { status: 'pending' as const, paymentStatus: 'unpaid' as const }
      : o.kind === 'failed' ? { status: 'failed' as const, paymentStatus: 'unpaid' as const }
      : { status: 'cancelled' as const, paymentStatus: 'refund_pending' as const, refundReason: 'BATCH_CANCELLED' as const };
    const order = await Order.create({
      batchId: bd._id, batchTitle: bd.title, cropName: bd.cropName, image: bd.image, harvestDate: bd.harvestDate,
      operatorEmail: bd.operatorEmail, farmName: bd.farmName, buyerName: buyer.name, buyerEmail: buyer.email,
      buyerPhone: '01711000000', deliveryAddress: 'House 12, Road 5, Demo Area', deliveryDistrict: o.buyer === 'buyerA' ? 'Dhaka' : 'Chattogram',
      quantityKg: o.qty, pricePerKg: bd.pricePerKg, deliveryCharge: bd.deliveryCharge, totalAmount: total, tranId, ...state,
    });
    if (paid || o.kind === 'refund-batch-cancelled' || o.kind === 'failed') {
      await Payment.create({
        orderId: order._id, batchId: bd._id, tranId, paymentIntentId: paid || o.kind === 'refund-batch-cancelled' ? `SEED-PI-${n}` : undefined,
        amount: total, currency: 'BDT', status: o.kind === 'failed' ? 'FAILED' : 'VALID',
        cardType: 'DEMO-SEED', buyerEmail: buyer.email, operatorEmail: bd.operatorEmail, cropName: bd.cropName,
      });
    }
  }
  console.log(`Seeded ${people.length} users, ${SEED_CROPS.length} crops, ${SEED_BATCHES.length} batches, ${SEED_ORDERS.length} orders (demo ledger rows are NOT real payments).`);
  console.log('Demo accounts:', Object.values(DEMO_EMAILS).join(', '), '(password = the SEED_DEMO_PASSWORD you supplied)');
  await disconnectDb();
}

main().catch(async (err) => {
  console.error('seed failed:', err instanceof Error ? err.message : err);
  await disconnectDb().catch(() => undefined);
  process.exit(1);
});
