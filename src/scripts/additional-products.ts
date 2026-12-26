/* eslint-disable no-console */
import 'dotenv/config';
import { parseEnv } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { Crop } from '../modules/crop/crop.model.js';
import { Batch } from '../modules/batch/batch.model.js';
import { User } from '../modules/user/user.model.js';
import { dhakaDayStart } from '../utils/dhakaDate.js';
import { ADDITIONAL_BATCHES, ADDITIONAL_CROPS, DEMO_EMAILS } from './seedData.js';

async function main() {
  if (process.env.SEED_CONFIRM_DEMO !== 'yes') throw new Error('Set SEED_CONFIRM_DEMO=yes to confirm adding demo products');
  const env = parseEnv(process.env);
  if (env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== 'yes') throw new Error('Refusing to write demo products to NODE_ENV=production without SEED_ALLOW_PRODUCTION=yes');

  await connectDb(env.MONGODB_URI, env.MONGODB_DB);
  const operators = {
    operatorA: await User.findOne({ email: DEMO_EMAILS.operatorA, role: 'operator', isVerified: true }),
    operatorB: await User.findOne({ email: DEMO_EMAILS.operatorB, role: 'operator', isVerified: true }),
  };
  if (!operators.operatorA || !operators.operatorB) throw new Error('Demo operators are missing; seed the demo accounts before adding products');

  const crops = new Map<string, InstanceType<typeof Crop>>();
  for (const crop of ADDITIONAL_CROPS) {
    const doc = await Crop.findOneAndUpdate(
      { name: crop.name },
      { $setOnInsert: { ...crop, isActive: true } },
      { upsert: true, new: true, collation: { locale: 'en', strength: 2 } },
    );
    crops.set(crop.name, doc);
  }

  const today = dhakaDayStart(new Date());
  let added = 0;
  for (const product of ADDITIONAL_BATCHES) {
    const operator = operators[product.operator]!;
    const crop = crops.get(product.crop);
    if (!crop) throw new Error(`Missing crop for ${product.key}`);
    const exists = await Batch.exists({ operatorEmail: operator.email, title: product.title });
    if (exists) continue;
    await Batch.create({
      cropId: crop._id,
      cropName: crop.name,
      category: crop.category,
      title: product.title,
      description: `${product.title}. Grown and packed by ${operator.name}; delivered across Bangladesh.`,
      image: crop.image,
      district: product.district as import('../modules/batch/batch.model.js').BatchDoc['district'],
      harvestDate: new Date(today.getTime() + product.daysFromToday * 86_400_000),
      totalKg: product.totalKg,
      availableKg: product.totalKg,
      pricePerKg: product.pricePerKg,
      minOrderKg: product.minOrderKg,
      deliveryCharge: product.deliveryCharge,
      status: 'open',
      operatorName: operator.name,
      operatorEmail: operator.email,
      farmName: operator.farmName ?? (product.operator === 'operatorA' ? 'Rahim Orchards' : 'Salma Agro Farm'),
    });
    added += 1;
  }
  console.log(`Added ${added} demo product listings (${ADDITIONAL_BATCHES.length} available; existing listings were skipped).`);
}

main().catch(async (err) => {
  console.error('additional product seed failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
}).finally(async () => {
  await disconnectDb().catch(() => undefined);
});
