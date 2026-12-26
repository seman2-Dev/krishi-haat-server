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
  { name: 'Chinigura Rice', category: 'Rice & Grain', image: IMG('chinigura'), season: 'Year-round', description: 'Fragrant short-grain rice from local fields.' },
  { name: 'Kalijira Rice', category: 'Rice & Grain', image: IMG('kalijira'), season: 'Year-round', description: 'Aromatic tiny-grain rice, carefully milled.' },
  { name: 'Rui', category: 'Fish', image: IMG('rui'), season: 'Year-round', description: 'Fresh farm-raised rui, prepared for the market.' },
  { name: 'Pabda', category: 'Fish', image: IMG('pabda'), season: 'Monsoon', description: 'Freshwater pabda from local fish growers.' },
  { name: 'Mustard Flower Honey', category: 'Honey & Dairy', image: IMG('mustard-honey'), season: 'Winter', description: 'Small-batch honey gathered from mustard blooms.' },
  { name: 'Fresh Farm Milk', category: 'Honey & Dairy', image: IMG('milk'), season: 'Year-round', description: 'Fresh milk collected from a local dairy farm.' },
  { name: 'Turmeric', category: 'Spice', image: IMG('turmeric'), season: 'Winter', description: 'Earthy turmeric roots, freshly lifted and cleaned.' },
  { name: 'Ginger', category: 'Spice', image: IMG('ginger'), season: 'Year-round', description: 'Fresh aromatic ginger roots from local growers.' },
  { name: 'Peach', category: 'Fruit', image: IMG('peach'), season: 'Summer', description: 'Soft, fragrant peaches gathered at peak ripeness.' },
  { name: 'Plum', category: 'Fruit', image: IMG('plum'), season: 'Summer', description: 'Juicy purple plums from a local orchard.' },
  { name: 'Cherry', category: 'Fruit', image: IMG('cherry'), season: 'Summer', description: 'Bright, sweet cherries picked in season.' },
  { name: 'Blueberry', category: 'Fruit', image: IMG('berry'), season: 'Summer', description: 'Fresh berries from a small grower.' },
  { name: 'Orange', category: 'Fruit', image: IMG('orange'), season: 'Winter', description: 'Bright citrus fruit with a sweet, fresh flavour.' },
  { name: 'Lemon', category: 'Fruit', image: IMG('lemon'), season: 'Winter', description: 'Fragrant lemons for everyday cooking.' },
  { name: 'Apple', category: 'Fruit', image: IMG('apple'), season: 'Winter', description: 'Crisp apples gathered from the orchard.' },
  { name: 'Pineapple', category: 'Fruit', image: IMG('pineapple'), season: 'Summer', description: 'Sweet pineapple grown in Bangladesh.' },
  { name: 'Pumpkin', category: 'Vegetable', image: IMG('pumpkin'), season: 'Autumn', description: 'Full-sized garden pumpkins, harvested by hand.' },
  { name: 'Cabbage', category: 'Vegetable', image: IMG('cabbage'), season: 'Winter', description: 'Crisp cabbage picked from the field.' },
  { name: 'Kohlrabi', category: 'Vegetable', image: IMG('kohlrabi'), season: 'Winter', description: 'Tender kohlrabi with fresh garden leaves.' },
  { name: 'Onion', category: 'Vegetable', image: IMG('onion'), season: 'Winter', description: 'Locally grown onions, cured and ready for the kitchen.' },
  { name: 'Potato', category: 'Vegetable', image: IMG('potato'), season: 'Winter', description: 'Freshly lifted potatoes from the field.' },
  { name: 'Beetroot', category: 'Vegetable', image: IMG('beetroot'), season: 'Winter', description: 'Earthy beetroot freshly gathered from the soil.' },
  { name: 'Carrot', category: 'Vegetable', image: IMG('carrot'), season: 'Winter', description: 'Sweet, crisp carrots with their greens.' },
  { name: 'Radish', category: 'Vegetable', image: IMG('radish'), season: 'Winter', description: 'Peppery radishes gathered young and crisp.' },
  { name: 'Artichoke', category: 'Vegetable', image: IMG('artichoke'), season: 'Winter', description: 'Tender artichokes from a small garden patch.' },
  { name: 'Parsley', category: 'Vegetable', image: IMG('parsley'), season: 'Year-round', description: 'Fresh parsley picked for the kitchen.' },
  { name: 'Cauliflower', category: 'Vegetable', image: IMG('cauliflower'), season: 'Winter', description: 'Fresh cauliflower with its garden leaves.' },
  { name: 'Cucumber', category: 'Vegetable', image: IMG('cucumber'), season: 'Summer', description: 'Crisp cucumbers picked from the vine.' },
  { name: 'Eggplant', category: 'Vegetable', image: IMG('eggplant'), season: 'Year-round', description: 'Glossy purple eggplant from local growers.' },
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
  b('chinigura-open', 'Chinigura Rice', 'operatorA', 'Naogaon', 'Naogaon fragrant Chinigura rice', 'open', 18, 420, 95, 10),
  b('kalijira-open', 'Kalijira Rice', 'operatorB', 'Dinajpur', 'Dinajpur small-grain Kalijira rice', 'open', 24, 360, 110, 10),
  b('rui-open', 'Rui', 'operatorB', 'Mymensingh', 'Mymensingh fresh pond-raised Rui', 'open', 4, 90, 420, 2, 100),
  b('pabda-open', 'Pabda', 'operatorA', 'Chandpur', 'Chandpur river Pabda catch', 'open', 6, 70, 680, 2, 100),
  b('mustard-honey-open', 'Mustard Flower Honey', 'operatorA', 'Kushtia', 'Kushtia mustard-flower honey, small batch', 'open', 16, 65, 780, 1),
  b('farm-milk-open', 'Fresh Farm Milk', 'operatorB', 'Gazipur', 'Gazipur fresh farm milk, morning collection', 'open', 2, 100, 120, 1),
  b('turmeric-open', 'Turmeric', 'operatorA', 'Rangpur', 'Rangpur fresh turmeric roots', 'open', 12, 150, 160, 2),
  b('ginger-open', 'Ginger', 'operatorB', 'Bogura', 'Bogura aromatic ginger roots', 'open', 9, 130, 190, 2),
  b('peach-open', 'Peach', 'operatorA', 'Rajshahi', 'Rajshahi orchard peaches, soft and fragrant', 'open', 9, 140, 190),
  b('plum-open', 'Plum', 'operatorB', 'Natore', 'Natore purple plums, orchard picked', 'open', 11, 170, 155),
  b('cherry-open', 'Cherry', 'operatorA', 'Rangpur', 'Rangpur garden cherries, picked in season', 'open', 13, 90, 240),
  b('berry-open', 'Blueberry', 'operatorB', 'Sylhet', 'Sylhet berry patch, fresh small-batch fruit', 'open', 15, 75, 320),
  b('orange-open', 'Orange', 'operatorA', 'Chattogram', 'Chattogram sweet oranges, citrus season', 'open', 17, 240, 95),
  b('lemon-open', 'Lemon', 'operatorB', 'Sylhet', 'Sylhet garden lemons, bright and fragrant', 'open', 7, 180, 80),
  b('apple-open', 'Apple', 'operatorA', 'Panchagarh', 'Panchagarh crisp apples, orchard selection', 'open', 19, 160, 175),
  b('pineapple-open', 'Pineapple', 'operatorB', 'Moulvibazar', 'Moulvibazar pineapple, sweet and golden', 'open', 10, 190, 115),
  b('pumpkin-open', 'Pumpkin', 'operatorA', 'Natore', 'Natore garden pumpkins, soil to table', 'open', 21, 260, 58),
  b('cabbage-open', 'Cabbage', 'operatorB', 'Bogura', 'Bogura crisp green cabbage, morning harvest', 'open', 8, 220, 62),
  b('kohlrabi-open', 'Kohlrabi', 'operatorA', 'Rangpur', 'Rangpur tender kohlrabi, garden fresh', 'open', 6, 130, 72),
  b('onion-open', 'Onion', 'operatorB', 'Faridpur', 'Faridpur cooking onions, field cured', 'open', 18, 300, 68),
  b('potato-open', 'Potato', 'operatorA', 'Munshiganj', 'Munshiganj new potatoes, freshly lifted', 'open', 12, 320, 55),
  b('beetroot-open', 'Beetroot', 'operatorB', 'Jashore', 'Jashore beetroot, sweet roots with greens', 'open', 14, 150, 78),
  b('carrot-open', 'Carrot', 'operatorA', 'Rangpur', 'Rangpur carrots, crisp and naturally sweet', 'open', 16, 200, 88),
  b('radish-open', 'Radish', 'operatorB', 'Bogura', 'Bogura garden radish, picked while tender', 'open', 5, 120, 48),
  b('artichoke-open', 'Artichoke', 'operatorA', 'Gazipur', 'Gazipur artichokes, a small garden harvest', 'open', 23, 65, 210),
  b('parsley-open', 'Parsley', 'operatorB', 'Dhaka', 'Dhaka fresh parsley, gathered this morning', 'open', 4, 80, 95),
  b('cauliflower-open', 'Cauliflower', 'operatorA', 'Natore', 'Natore cauliflower, crisp winter heads', 'open', 20, 180, 76),
  b('cucumber-open', 'Cucumber', 'operatorB', 'Jashore', 'Jashore cucumbers, picked fresh from the vine', 'open', 3, 210, 52),
  b('eggplant-open', 'Eggplant', 'operatorA', 'Bogura', 'Bogura glossy eggplant, field fresh', 'open', 7, 240, 66),
  b('mango-soldout', 'Himsagar Mango', 'operatorA', 'Chapainawabganj', 'Chapainawabganj mango lot (sold out)', 'soldout', 9, 100, 130, 10),
  b('tomato-dispatched', 'Tomato', 'operatorB', 'Jashore', 'Tomato lot out for delivery', 'dispatched', -1, 150, 40),
  b('brinjal-delivered', 'Brinjal', 'operatorB', 'Bogura', 'Brinjal lot delivered last week', 'delivered', -7, 120, 42),
  b('rice-cancelled', 'Miniket Rice', 'operatorA', 'Naogaon', 'Rice lot (cancelled by farm)', 'cancelled', 14, 500, 70, 25),
];

const ADDITIONAL_PRODUCT_NAMES = new Set(['Chinigura Rice', 'Kalijira Rice', 'Rui', 'Pabda', 'Mustard Flower Honey', 'Fresh Farm Milk', 'Turmeric', 'Ginger']);
const ADDITIONAL_BATCH_KEYS = new Set(['chinigura-open', 'kalijira-open', 'rui-open', 'pabda-open', 'mustard-honey-open', 'farm-milk-open', 'turmeric-open', 'ginger-open']);
export const ADDITIONAL_CROPS = SEED_CROPS.filter((crop) => ADDITIONAL_PRODUCT_NAMES.has(crop.name));
export const ADDITIONAL_BATCHES = SEED_BATCHES.filter((batch) => ADDITIONAL_BATCH_KEYS.has(batch.key));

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
