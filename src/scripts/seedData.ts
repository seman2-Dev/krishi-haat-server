import { CROP_CATEGORIES, type CropCategory } from '../config/constants.js';

/** Pure demo-data plan (no I/O) so it can be unit-tested. All data is fictional demo content. */
export const DEMO_EMAILS = {
  admin: 'admin@demo.krishihaat.test',
  operatorA: 'operator.rahim@demo.krishihaat.test',
  operatorB: 'operator.salma@demo.krishihaat.test',
  operatorUnverified: 'operator.pending@demo.krishihaat.test',
  buyerA: 'buyer.karim@demo.krishihaat.test',
  buyerB: 'buyer.nusrat@demo.krishihaat.test',
} as const;

const IMG = (slug: string) => `https://images.example.com/krishihaat-demo/${slug}.jpg`;

export interface SeedCrop { name: string; category: CropCategory; image: string; season: string; description: string }
export const SEED_CROPS: SeedCrop[] = [
  { name: 'Himsagar Mango', category: 'Fruit', image: IMG('mango'), season: 'May-July', description: 'Sweet, fibreless mango from Rajshahi orchards.' },
  { name: 'Litchi', category: 'Fruit', image: IMG('litchi'), season: 'June', description: 'Juicy Bombai litchi.' },
  { name: 'Brinjal', category: 'Vegetable', image: IMG('brinjal'), season: 'Winter', description: 'Fresh long brinjal.' },
  { name: 'Tomato', category: 'Vegetable', image: IMG('tomato'), season: 'Winter', description: 'Vine-ripened tomatoes.' },
  { name: 'Miniket Rice', category: 'Rice & Grain', image: IMG('miniket'), season: 'Year-round', description: 'Polished fine-grain rice.' },
  { name: 'Hilsa', category: 'Fish', image: IMG('hilsa'), season: 'Monsoon', description: 'River hilsa, caught fresh.' },
  { name: 'Sundarbans Honey', category: 'Honey & Dairy', image: IMG('honey'), season: 'Spring', description: 'Wild-harvest khalisha honey.' },
  { name: 'Green Chilli', category: 'Spice', image: IMG('chilli'), season: 'Year-round', description: 'Hot, fresh green chilli.' },
];

export type SeedBatchKind = 'open' | 'soldout' | 'dispatched' | 'delivered' | 'cancelled';
export interface SeedBatch {
  key: string; crop: string; operator: 'operatorA' | 'operatorB'; district: string; title: string;
  kind: SeedBatchKind; daysFromToday: number; totalKg: number; pricePerKg: number; minOrderKg: number; deliveryCharge: number;
}
const b = (key: string, crop: string, operator: SeedBatch['operator'], district: string, title: string, kind: SeedBatchKind, daysFromToday: number, totalKg: number, pricePerKg: number, minOrderKg = 5, deliveryCharge = 80): SeedBatch =>
  ({ key, crop, operator, district, title, kind, daysFromToday, totalKg, pricePerKg, minOrderKg, deliveryCharge });

export const SEED_BATCHES: SeedBatch[] = [
  b('mango-open', 'Himsagar Mango', 'operatorA', 'Rajshahi', 'Rajshahi Himsagar mangoes, orchard fresh', 'open', 12, 400, 120),
  b('litchi-open', 'Litchi', 'operatorA', 'Dinajpur', 'Dinajpur Bombai litchi, picked at dawn', 'open', 20, 250, 150),
  b('brinjal-open', 'Brinjal', 'operatorB', 'Bogura', 'Bogura long brinjal, farm to home', 'open', 5, 300, 45),
  b('tomato-open', 'Tomato', 'operatorB', 'Jashore', 'Jashore winter tomatoes, vine ripened', 'open', 8, 500, 38),
  b('rice-open', 'Miniket Rice', 'operatorA', 'Naogaon', 'Naogaon Miniket rice, new harvest', 'open', 30, 1000, 72, 25),
  b('hilsa-open', 'Hilsa', 'operatorB', 'Chandpur', 'Chandpur river hilsa, day catch', 'open', 3, 120, 1400, 2, 120),
  b('honey-open', 'Sundarbans Honey', 'operatorA', 'Khulna', 'Sundarbans wild khalisha honey', 'open', 45, 80, 900, 1),
  b('chilli-open', 'Green Chilli', 'operatorB', 'Bogura', 'Bogura green chilli, extra hot', 'open', 6, 200, 110),
  b('mango-soldout', 'Himsagar Mango', 'operatorA', 'Chapainawabganj', 'Chapainawabganj mango lot (sold out)', 'soldout', 9, 100, 130, 10),
  b('tomato-dispatched', 'Tomato', 'operatorB', 'Jashore', 'Tomato lot out for delivery', 'dispatched', -1, 150, 40),
  b('brinjal-delivered', 'Brinjal', 'operatorB', 'Bogura', 'Brinjal lot delivered last week', 'delivered', -7, 120, 42),
  b('rice-cancelled', 'Miniket Rice', 'operatorA', 'Naogaon', 'Rice lot (cancelled by farm)', 'cancelled', 14, 500, 70, 25),
];

export type SeedOrderKind = 'paid-confirmed' | 'paid-dispatched' | 'paid-delivered' | 'pending' | 'failed' | 'refund-batch-cancelled';
export interface SeedOrder { batch: string; buyer: 'buyerA' | 'buyerB'; qty: number; kind: SeedOrderKind }
export const SEED_ORDERS: SeedOrder[] = [
  { batch: 'mango-open', buyer: 'buyerA', qty: 10, kind: 'paid-confirmed' },
  { batch: 'brinjal-open', buyer: 'buyerB', qty: 8, kind: 'paid-confirmed' },
  { batch: 'mango-soldout', buyer: 'buyerA', qty: 60, kind: 'paid-confirmed' },
  { batch: 'mango-soldout', buyer: 'buyerB', qty: 40, kind: 'paid-confirmed' },
  { batch: 'tomato-dispatched', buyer: 'buyerA', qty: 20, kind: 'paid-dispatched' },
  { batch: 'brinjal-delivered', buyer: 'buyerB', qty: 15, kind: 'paid-delivered' },
  { batch: 'tomato-open', buyer: 'buyerA', qty: 6, kind: 'pending' },
  { batch: 'litchi-open', buyer: 'buyerB', qty: 7, kind: 'failed' },
  { batch: 'rice-cancelled', buyer: 'buyerA', qty: 50, kind: 'refund-batch-cancelled' },
];

/** kg already sold per batch key = paid, still-active orders (what availableKg is reduced by). */
export function soldKgByBatch(): Map<string, number> {
  const m = new Map<string, number>();
  for (const o of SEED_ORDERS) if (o.kind.startsWith('paid-')) m.set(o.batch, (m.get(o.batch) ?? 0) + o.qty);
  return m;
}
export function sanityCheckPlan(): string[] {
  const problems: string[] = [];
  const crops = new Set(SEED_CROPS.map((c) => c.name));
  const keys = new Set(SEED_BATCHES.map((x) => x.key));
  for (const x of SEED_BATCHES) if (!crops.has(x.crop)) problems.push(`unknown crop ${x.crop}`);
  for (const o of SEED_ORDERS) if (!keys.has(o.batch)) problems.push(`unknown batch ${o.batch}`);
  const sold = soldKgByBatch();
  for (const x of SEED_BATCHES) {
    const s = sold.get(x.key) ?? 0;
    if (s > x.totalKg) problems.push(`${x.key} oversold`);
    if (x.kind === 'soldout' && s !== x.totalKg) problems.push(`${x.key} not exactly sold out`);
  }
  for (const c of SEED_CROPS) if (!(CROP_CATEGORIES as readonly string[]).includes(c.category)) problems.push(`bad category ${c.category}`);
  return problems;
}
