# KrishiHaat — Database Schema

MongoDB Atlas · Mongoose (server repo only). **Exactly five application collections**: `users`, `crops`, `batches`, `orders`, `payments`.
BetterAuth additionally manages `session`, `account`, `verification` and (with the `jwt` plugin) `jwks`. These are permitted by the assignment and the Master Instructions and are **not** application collections.

All schemas below reproduce every field in the assignment. Additions beyond the assignment are marked **➕** and listed in §8.

---

## 1. `users` (BetterAuth user collection — no duplicate)

BetterAuth `user.modelName = "users"`. Core fields (`id/_id`, `name`, `email`, `emailVerified`, `image`, `createdAt`, `updatedAt`) are owned by BetterAuth; app fields are declared as BetterAuth `additionalFields`. A read-mostly Mongoose `User` model (in `modules/user`) maps the same collection for queries (`strict:false` on auth-owned fields). **All writes to auth-owned fields go through BetterAuth**; app fields are written by the user service. **[verify Phase 1]** document shape produced by the adapter, then align the Mongoose schema.

| Field | Type | Rules |
|---|---|---|
| `_id` | ObjectId | auto |
| `name` | String | required, 2–80 chars, trimmed |
| `email` | String | required, unique, lower-cased, valid email; **immutable** after creation |
| `image` | String | optional, https URL (uploaded via ImgBB/any host), ≤ 500 chars |
| `role` | String | `'user' \| 'operator' \| 'admin'`, default `'user'`; `input` allowed only at sign-up via the guarded path (ARCHITECTURE §4.3); never updatable by the user |
| `phone` | String | Bangladesh mobile format `^(\+?88)?01[3-9]\d{8}$` (stored normalised); required at register |
| `district` | String | one of the 64 districts (§9), required at register |
| `address` | String | ≤ 300 chars; delivery address (user) / farm address (operator) |
| `farmName` | String | **required when role = operator**, 2–100 chars; ignored/blank otherwise |
| `isVerified` | Boolean | default `false`; **only an admin** may change it (`PATCH /api/admin/users/:id/verify`); meaningful for operators |
| `createdAt` | Date | account creation |

Indexes: unique `email` (BetterAuth), `{ role: 1, createdAt: -1 }`, `{ role: 1, isVerified: 1 }`.

Google sign-up → `role:'user'`, `isVerified:false`; `phone/district/address` empty until profile/order form.

---

## 2. `crops`

| Field | Type | Rules |
|---|---|---|
| `_id` | ObjectId | auto |
| `name` | String | required, **unique** (case-insensitive collation), 2–80 |
| `category` | String | enum `'Fruit' \| 'Vegetable' \| 'Rice & Grain' \| 'Fish' \| 'Honey & Dairy' \| 'Spice'` |
| `image` | String | https URL |
| `season` | String | e.g. "May to July", ≤ 60 |
| `description` | String | ≤ 500 |
| `isActive` | Boolean | default `true` |
| `createdAt` | Date | timestamps |

Indexes: unique `name` (collation `{locale:'en', strength:2}`), `{ category:1, isActive:1 }`.
Delete guard: `DELETE` checks `Batch.exists({cropId})` → `409 CROP_IN_USE`; the UI offers Deactivate instead.

---

## 3. `batches`

| Field | Type | Rules |
|---|---|---|
| `_id` | ObjectId | auto |
| `cropId` | ObjectId → `crops` | required; crop must exist and be `isActive` at creation |
| `cropName`, `category` | String | **copied from crop** at creation (server-set, not client input) |
| `title` | String | required, 5–120 |
| `description` | String | required, 20–1500 |
| `image` | String | https URL |
| `district` | String | one of 64 districts |
| `harvestDate` | Date | required; stored as the **Asia/Dhaka calendar day** (midnight Dhaka). Create/edit: must be **after today (Dhaka)**. Orderable through the end of that day (I-14) |
| `totalKg` | Number | integer > 0 |
| `availableKg` | Number | integer, `0 ≤ availableKg ≤ totalKg`; starts = `totalKg`; **changed only by payment finalization (and the guarded edit)** |
| `pricePerKg` | Number | > 0 (BDT) |
| `minOrderKg` | Number | integer > 0 and ≤ `totalKg` |
| `deliveryCharge` | Number | **> 0** (BDT) — assignment: "all numbers positive" (I-12) |
| `status` | String | `'open' \| 'dispatched' \| 'delivered' \| 'cancelled'`, default `'open'` |
| `operatorName`, `operatorEmail`, `farmName` | String | **copied from the authenticated operator**, never from the body |
| `createdAt` | Date | timestamps |

> `deliveryCharge`, like every number in the Add Batch form, must be strictly positive (I-12, literal assignment wording).

Indexes (support the Challenge 1/3 queries; sort keys always end with `_id` for stable pages):
- `{ status:1, createdAt:-1, _id:-1 }` (home/latest)
- `{ status:1, pricePerKg:1, _id:1 }` and `{ status:1, pricePerKg:-1, _id:-1 }` (price sorts)
- `{ status:1, harvestDate:1, _id:1 }` (soonest)
- `{ status:1, category:1, district:1 }` (filters)
- `{ operatorEmail:1, createdAt:-1 }` (operator lists/stats)
- `{ cropId:1 }` (delete guard)

---

## 4. `orders`

| Field | Type | Rules |
|---|---|---|
| `_id` | ObjectId | auto |
| `batchId` | ObjectId → `batches` | required |
| `batchTitle`, `cropName`, `image`, `harvestDate` | mixed | **copied from batch** at order time |
| `operatorEmail`, `farmName` | String | copied from batch |
| `buyerName`, `buyerEmail` | String | from authenticated user (never from body) |
| `buyerPhone`, `deliveryAddress`, `deliveryDistrict` | String | from order form; validated (phone format, address 5–300, district ∈ 64) |
| `quantityKg` | Number | integer, `≥ minOrderKg`, `≤ availableKg` (checked at order time) |
| `pricePerKg`, `deliveryCharge` | Number | copied from batch at order time |
| `totalAmount` | Number | `quantityKg × pricePerKg + deliveryCharge`, **server-computed**; stored as BDT with ≤ 2 decimals; compared as integer paisa |
| `status` | String | `'pending' \| 'confirmed' \| 'dispatched' \| 'delivered' \| 'failed' \| 'cancelled'`, default `'pending'` |
| `paymentStatus` | String | `'unpaid' \| 'paid' \| 'refund_pending'`, default `'unpaid'` |
| `tranId` | String | unique, server-generated |
| `createdAt` | Date | timestamps |
| ➕ `previousTranIds` | [String] | default `[]`; rotated-out ids after a payment retry (I-4) |
| ➕ `review` (optional feature) | `{rating 1–5, comment ≤ 500, createdAt}` | embedded; only if feature D-4 is built |

Indexes: unique `tranId`; `{ previousTranIds:1 }` (multikey, sparse use); `{ buyerEmail:1, createdAt:-1 }`; `{ batchId:1, status:1 }`; `{ operatorEmail:1, createdAt:-1 }`.

Invariants (enforced in services, asserted by tests): `paid ⇒ status ∈ {confirmed,dispatched,delivered}` ; `refund_pending ⇒ status = cancelled` ; `unpaid ⇒ status ∈ {pending,failed}`.

---

## 5. `payments`

| Field | Type | Rules |
|---|---|---|
| `_id` | ObjectId | auto |
| `orderId`, `batchId` | ObjectId | required |
| `tranId` | String | same as the order's `tranId` at the time of the attempt |
| `checkoutSessionId`, `paymentIntentId` | String | Stripe identifiers for a successfully paid Checkout Session |
| `amount` | Number | BDT, ≥ 0 |
| `currency` | String | `'BDT'` |
| `status` | String | `'VALID' \| 'FAILED' \| 'CANCELLED'` |
| `cardType` | String | Reserved for payment display; Stripe webhook currently does not populate it |
| `buyerEmail`, `operatorEmail`, `cropName` | String | copied for history/analytics |
| `createdAt` | Date | timestamps |

Indexes: **unique `{ tranId:1, status:1 }`** (duplicate-callback guard — a second VALID for the same `tranId` is an E11000, handled as "already processed"); `{ buyerEmail:1, createdAt:-1 }`; `{ operatorEmail:1, status:1 }`; `{ status:1, createdAt:-1 }`; `{ orderId:1 }`.
A payment document is **never deleted or edited** after insert (immutable ledger).

---

## 6. Relationships

```
crops 1 ───< batches  (batches.cropId)
users(operator) 1 ───< batches  (batches.operatorEmail)
batches 1 ───< orders  (orders.batchId)
users(buyer) 1 ───< orders  (orders.buyerEmail)
orders 1 ───< payments  (payments.orderId, payments.tranId)
```
Joins are by `_id` (crop, batch, order) and by **email** (operator/buyer) as the assignment specifies; email is immutable so the join key is stable.

---

## 7. Aggregation pipelines (statistics)

All pipelines run server-side; the email comes from `req.user`, never the request.

**User stats** `GET /api/user/stats` — `orders`: `$match {buyerEmail}` → `$group {_id:null, totalOrders:{$sum:1}, activeOrders:{$sum:{$cond:[{$in:['$status',['confirmed','dispatched']]},1,0]}}, totalKg:{$sum:{$cond:[{$eq:['$paymentStatus','paid']},'$quantityKg',0]}}, totalSpent:{$sum:{$cond:[{$eq:['$paymentStatus','paid']},'$totalAmount',0]}}}`.

**Operator stats** `GET /api/operator/stats`
- Batches: `$match {operatorEmail}` → `$group {totalBatches:{$sum:1}, openBatches:{$sum:{$cond:[{$eq:['$status','open']},1,0]}}, kgSold:{$sum:{$cond:[{$ne:['$status','cancelled']},{$subtract:['$totalKg','$availableKg']},0]}}}`.
- Revenue (I-11, literal): `payments` `$match {operatorEmail, status:'VALID'}` → `$group {_id:null, revenue:{$sum:'$amount'}}`. Extra, shown separately: `refundPendingAmount` = sum of `orders.totalAmount` where `paymentStatus:'refund_pending'`.

**Batch orders summary** `GET /api/batches/:id/orders` — `$match {batchId (owned)}` → `$group` total orders, kg sold (paid), revenue (paid); `kgLeft` = batch.availableKg.

**Admin stats** `GET /api/admin/stats`
- `users`: `$group` by `role` and `isVerified` → `accounts.total` (**all** accounts), `accounts.user|operator|admin`, `operatorsPendingVerification`. No account-deletion feature exists, so there are no deleted accounts to count.
- `batches`: `$count`.
- Revenue: VALID payments sum without the operator filter (I-11).
- **Chart (one required):** `payments` `$match {status:'VALID'}` → `$lookup orders` → `$match paid` → `$lookup batches` → `$group {_id:'$batch.category', revenue:{$sum:'$amount'}, orders:{$sum:1}}` → `$sort`. A second series *orders per month* via `$dateToString` is optional.

**Admin transactions revenue banner:** same revenue pipeline over `payments`.

> **Stat definitions (I-11, I-11b):** Revenue = sum of VALID payments (literal). Total Users = all accounts with a role breakdown. Total Kg Purchased/Spent and operator Kg Sold count `paymentStatus:'paid'` orders. `refund_pending` money is reported separately, never silently subtracted.

---

## 8. Additions beyond the assignment (all flagged)

| Item | Reason |
|---|---|
| `orders.previousTranIds` | Payment retry + late-callback resolution (I-4) |
| `orders.review` (optional) | Reviews without a 6th collection (I-10) |
| `updatedAt` via timestamps | Auditing |
| BetterAuth `jwks` collection | Required by the JWT plugin |
| Unique/compound indexes above | Integrity + performance |

---

## 9. The 64 districts (shared constant; re-declared in each repo, verified equal by a test on each side)

Bagerhat, Bandarban, Barguna, Barishal, Bhola, Bogura, Brahmanbaria, Chandpur, Chapainawabganj, Chattogram, Chuadanga, Cox's Bazar, Cumilla, Dhaka, Dinajpur, Faridpur, Feni, Gaibandha, Gazipur, Gopalganj, Habiganj, Jamalpur, Jashore, Jhalokathi, Jhenaidah, Joypurhat, Khagrachhari, Khulna, Kishoreganj, Kurigram, Kushtia, Lakshmipur, Lalmonirhat, Madaripur, Magura, Manikganj, Meherpur, Moulvibazar, Munshiganj, Mymensingh, Naogaon, Narail, Narayanganj, Narsingdi, Natore, Netrokona, Nilphamari, Noakhali, Pabna, Panchagarh, Patuakhali, Pirojpur, Rajbari, Rajshahi, Rangamati, Rangpur, Satkhira, Shariatpur, Sherpur, Sirajganj, Sunamganj, Sylhet, Tangail, Thakurgaon.
(Count verified = 64, no duplicates. Spelling follows common current romanisation; tell me if your instructor expects different spellings, e.g. "Comilla"/"Cumilla", "Bogra"/"Bogura".)

---

## 10. Seed data plan (dev + demo; script `scripts/seed.ts`)

- **≥ 8 crops** across all 6 categories (e.g. Himsagar Mango, Lychee, Chinigura Rice, Sundarbans Honey, Hilsa, Pointed Gourd/Patal, Turmeric, Guava…) — final list in Phase 1.
- **Users:** 1 admin (via bootstrap), **≥ 2 verified operators**, 1 unverified operator (to demo the banner and verification flow), ≥ 3 buyers. Passwords from env/seed config, created through BetterAuth so hashes are valid.
- **≥ 10 batches:** several `open` (some nearly full), ≥ 1 **sold out** (`availableKg:0`), ≥ 1 `dispatched`, ≥ 1 `delivered`, ≥ 1 `cancelled` (with a `refund_pending` order).
- **Orders/payments:** paid orders in `confirmed/dispatched/delivered`, one `refund_pending`, one `failed`, with matching `payments`. Seed `availableKg` is computed so it equals `totalKg − Σ paid quantity` (an invariant test checks it).
- Every seeded payment: `tranId` prefix `SEED-`, `valId` prefix `SEED-VAL-`; script is **idempotent** (upserts by natural keys) and refuses production unless `SEED_CONFIRM_DEMO=true`.

## Phase 3 change
Order invariant relaxed: `paymentStatus:'unpaid'` now allows `status` in `pending | failed | cancelled` (an operator cancelling or deleting a batch cancels its unpaid orders). Paid orders remain confirmed/dispatched/delivered, or cancelled with `refund_pending`.

## Phase 4 note
No schema change. Admin queries use the existing `users` collection (`role`, `isVerified`, `createdAt`, `name`, `email`). Sorting is `createdAt desc, _id desc`.

## Phase 5 changes
- `orders.refundReason` (optional, enum `INVENTORY_UNAVAILABLE | BATCH_CANCELLED`; only valid when `paymentStatus='refund_pending'`; model invariant). Decision D-24. Set by payment finalization and by batch cancellation.
- Order state machine (payment side): `pending/unpaid` -> `confirmed/paid` (validated payment + stock reserved) | `cancelled/refund_pending` (validated payment, stock not reservable) | `failed/unpaid` (fail/cancel/validation rejected/gateway init failure; retryable back to `pending`). `confirmed` -> `dispatched` -> `delivered` only through the batch status route; `confirmed` -> `cancelled/refund_pending` when the batch is cancelled; `pending|failed/unpaid` -> `cancelled/unpaid` when the batch is cancelled or deleted. Clients can change none of these directly.
- Indexes relied on: `orders {tranId:1}` unique, `orders {previousTranIds:1}`, `payments {tranId:1,status:1}` unique (duplicate-callback guard). Money fields remain BDT numbers with <= 2 decimals; all arithmetic is integer paisa (`utils/pricing.ts`).
- Payments are an append-only ledger: never edited or deleted by the app. Refund-pending amounts are `orders.totalAmount` where `paymentStatus='refund_pending'` and are never part of VALID-payment revenue.
