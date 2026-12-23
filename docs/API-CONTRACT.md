# KrishiHaat — REST API Contract

**Contract version: `0.1.1-draft`** (Phase 0 — no endpoint exists yet) · Canonical copy: `krishihaat-server/docs/API-CONTRACT.md`; synced copy in `krishihaat-client/docs/`. Any change bumps this version in **both** repos.

Endpoints marked **➕** are not in the assignment's API tables but are required by its UI (PROJECT-SPEC §3a I-9). Everything else matches the assignment's Challenge 2 table.

---

## 1. Conventions

| Item | Rule |
|---|---|
| Base URL | `${NEXT_PUBLIC_API_URL}` e.g. `https://<server>/api`. Auth endpoints are also reachable same-origin through the client rewrite (`/api/auth/*`). |
| Format | JSON (`Content-Type: application/json`). Payment callbacks are `application/x-www-form-urlencoded` (SSLCommerz → server only). Upload is `multipart/form-data`. |
| Auth | `Authorization: Bearer <JWT>` (JWT from BetterAuth `jwt` plugin). Identity (`email`, `id`) is taken **only** from the verified token. Request bodies containing `email`, `buyerEmail`, `operatorEmail`, `role`, `isVerified`, `totalAmount`, `availableKg` (where not allowed) are **rejected 400** (strict schemas). |
| Success | `200/201` → `{ "success": true, ...resource keys }`. |
| Lists | `{ success, <plural>: [...], total, page, limit, totalPages }` (mirrors the assignment's Challenge 3 snippet). |
| Errors | `{ "success": false, "error": { "code": "STRING", "message": "human text", "details"?: [{ "path": "field", "message": "…" }] } }` |
| IDs | 24-hex ObjectId strings; malformed → `400 INVALID_ID`. |
| Dates | ISO-8601 UTC strings. Money: BDT numbers (≤ 2 dp). |
| Rate limits | Global 300 req/15 min/IP; auth 20/15 min/IP; AI 10/min/user; upload 20/hour/user. `429 RATE_LIMITED` with `Retry-After`. |
| Pagination | `page` (≥1, default 1, coerced), `limit` (default 9 for batches, 20 elsewhere, max 50). Server-side `skip/limit`. Sort always ends with `_id`. |

### Status codes
`400 VALIDATION_ERROR / INVALID_ID` · `401 UNAUTHORIZED` (missing/invalid/expired token) · `403 FORBIDDEN` (wrong role) · `403 OPERATOR_NOT_VERIFIED` · `404 NOT_FOUND` · `409 CONFLICT | CROP_IN_USE | BATCH_HAS_CONFIRMED_ORDERS | INVALID_STATUS_TRANSITION | BATCH_NOT_EDITABLE | SOLD_OUT | ORDER_NOT_RETRYABLE` · `422` not used · `429 RATE_LIMITED | AI_RATE_LIMITED` · `500 INTERNAL` · `502 AI_UNAVAILABLE` · `504 AI_TIMEOUT`.

---

## 2. Access matrix

| Endpoint | Middleware chain | Role |
|---|---|---|
| `GET /api/health` | — | Public |
| `/api/auth/*` (BetterAuth) | rate-limit | Public |
| `GET /api/crops`, `GET /api/batches`, `GET /api/batches/:id` | — | Public |
| `GET /api/users/me` ➕, `PATCH /api/users/me` ➕, `POST /api/uploads/image` ➕ | `verifyToken` | Any logged-in |
| `POST /api/orders`, `GET /api/orders/my`, `GET /api/orders/:id` ➕, `GET /api/orders/by-tran/:tranId` ➕, `POST /api/orders/:id/retry-payment` ➕, `GET /api/payments/my`, `GET /api/user/stats` ➕ , `POST /api/ai/chat` | `verifyToken, verifyUser` | user |
| `POST /api/batches`, `PATCH /api/batches/:id` | `verifyToken, verifyOperator(requireVerified)` | **verified** operator (create/update — as the assignment states) |
| `DELETE /api/batches/:id`, `PATCH /api/batches/:id/status` | `verifyToken, verifyOperator` | operator, owner (verified or not — decision I-2) |
| `GET /api/batches/:id/orders`, `GET /api/operator/stats`, `GET /api/operator/batches` ➕ | `verifyToken, verifyOperator` | operator (verified or not) |
| `POST /api/ai/public-chat` ➕ | rate-limit only (per IP) | Public — general marketplace questions only (I-8) |
| `POST /api/crops`, `PATCH /api/crops/:id`, `DELETE /api/crops/:id`, `GET /api/admin/crops` ➕, `GET /api/admin/users`, `PATCH /api/admin/users/:id/verify`, `GET /api/admin/batches`, `GET /api/admin/payments`, `GET /api/admin/stats` | `verifyToken, verifyAdmin` | admin |
| `POST /api/payment/success\|fail\|cancel\|ipn` | none (gateway callback; validated server-to-server) | SSLCommerz |

`verifyToken` → 401. `verifyUser/Operator/Admin` load the user by `req.user.email` from MongoDB → 403 if role mismatch; `OPERATOR_NOT_VERIFIED` (403) only on **create and update** of a batch. A user whose record no longer exists → 401.

> **Admin accessing user/operator routes:** `verifyUser` is strict (admin → 403), matching "Only buyers can place orders".

---

## 3. Auth (BetterAuth, mounted at `/api/auth/*`)

| Call | Purpose |
|---|---|
| `POST /api/auth/sign-up/email` | Register. Body `{ name, email, password, phone, district, role: 'user'\|'operator', farmName? (required if operator), address? }`. Server pre-validates (password ≥6, upper+lower; district ∈ 64; operator ⇒ farmName); any `role` other than `operator` → saved as `user`; `isVerified` forced `false`. |
| `POST /api/auth/sign-in/email` | `{ email, password }` → session. Wrong credentials → 401 (client shows toast). |
| `POST /api/auth/sign-in/social` | `{ provider:'google', callbackURL }` → redirect to Google; returns to `/api/auth/callback/google`. New Google user ⇒ role `user`. |
| `POST /api/auth/sign-out`, `GET /api/auth/get-session` | Session lifecycle. |
| `GET /api/auth/token` | Returns `{ token }` (JWT, short-lived) for the signed-in session. Client caches until near `exp`. |
| `GET /api/auth/jwks` | Public keys (used by the server's own verification). |
| ✖ `POST /api/auth/update-user`, `change-email` | **Disabled (404)** to prevent role escalation; use `PATCH /api/users/me`. |

JWT claims: `{ sub, email, iat, exp, iss, aud }`. **Role is not a claim.**

---

## 4. Users ➕

**`GET /api/users/me`** → `{ success, user:{ id, name, email, image, role, phone, district, address, farmName, isVerified, createdAt } }`. Client uses this as the role source for guards and nav.

**`PATCH /api/users/me`** body (all optional, strict): `{ name, image, phone, district, address, farmName }` (`farmName` only if role = operator, else ignored/400). → `{ success, user }`. `email`, `role`, `isVerified` → 400.

**`POST /api/uploads/image`** ➕ multipart `file` (jpeg/png/webp, ≤ 2 MB, magic-byte checked) → `{ success, url }` (server forwards to ImgBB with the server-held key). Alternative: clients may send any https image URL directly in `image` fields.

---

## 5. Crops

**`GET /api/crops`** (public, **active crops only**) query: `category`, `search`, `page`, `limit` (default 20, max 100 for dropdowns). → `{ success, crops:[{ id, name, category, image, season, description, isActive, createdAt }], total, page, limit, totalPages }`.

**➕ `GET /api/admin/crops`** (admin) same query plus `status=all|active|inactive` (default `all`); each crop includes `batchCount` so the UI can disable Delete and suggest Deactivate.

**`POST /api/crops`** (admin) `{ name, category, image, season, description, isActive? }` → `201 { crop }`; duplicate name → `409 CONFLICT`.
**`PATCH /api/crops/:id`** (admin) partial incl. `isActive` (activate/deactivate) → `{ crop }`.
**`DELETE /api/crops/:id`** (admin) → `200 { success:true }` or `409 CROP_IN_USE` ("used by N batches — deactivate instead").

---

## 6. Batches

Public projection (`Batch`): `{ id, cropId, cropName, category, title, description, image, district, harvestDate, totalKg, availableKg, soldKg, pricePerKg, minOrderKg, deliveryCharge, status, isSoldOut, canOrder, orderBlockReason?, operatorName, farmName, createdAt }`.
`operatorEmail` is **not** exposed publicly (privacy); operator/admin views include it. `canOrder`/`orderBlockReason` (`SOLD_OUT | NOT_OPEN | HARVEST_DATE_PASSED`) are computed by the server so every client agrees.

### `GET /api/batches` (public) — Challenges 1 & 3
Query: `search` (title **or** crop name, case-insensitive substring, ≤100 chars, regex-escaped), `category` (enum), `district` (one of 64), `sort` ∈ `latest`(default) `price-asc` `price-desc` `harvest-asc`, `page`, `limit` (default **9**, max 50), `inStock=true` (home page: only `availableKg>0`).
Always filtered to `status:'open'`. Example: `GET /api/batches?search=mango&category=Fruit&district=Rajshahi&sort=price-asc&page=2`
→ `{ success, batches:[Batch], total, page, limit, totalPages }`. `totalPages = ceil(total/limit)` exactly as in the assignment snippet (it is `0` when nothing matches; the client treats that as the empty state). Page beyond range → empty `batches` with correct `total`.

### `GET /api/batches/:id` (public)
→ `{ success, batch }` for **any status** (so a dispatched/delivered batch link still resolves with an informative state). Unknown/invalid id → `404 NOT_FOUND` (client renders the Not Found page).

### `POST /api/batches` (verified operator)
Body (strict): `{ cropId, title, description, image, district, harvestDate (`YYYY-MM-DD`, must be after today in Asia/Dhaka), totalKg, pricePerKg, minOrderKg, deliveryCharge }`. Server copies `cropName`, `category` from the crop (must be `isActive`) and `operatorName/Email/farmName` from the authenticated operator; sets `status:'open'`, `availableKg=totalKg`. → `201 { batch }`. Unverified → `403 OPERATOR_NOT_VERIFIED`; inactive crop → `400`.

### `PATCH /api/batches/:id` (verified operator, owner)
Partial editable fields (not `status`, `cropId`*, `availableKg`). Allowed **only while `open`** (`409 BATCH_NOT_EDITABLE`). `totalKg` cannot go below sold kg (`400` with `soldKg` in details). Atomic pipeline update keeps `availableKg = totalKg − sold`. *Changing crop is not allowed; create a new batch.* → `{ batch }`. Not owner → `403 FORBIDDEN` (batch existence is public, so there is nothing to hide). Order and payment records, which are private, return `404` to non-owners instead.

### `DELETE /api/batches/:id` (operator, owner — verification not required; I-2)
Only if **no confirmed/dispatched/delivered orders** (`409 BATCH_HAS_CONFIRMED_ORDERS`). Unpaid pending/failed orders are marked `cancelled` first. → `{ success:true }`.

### `PATCH /api/batches/:id/status` (operator, owner — verification not required; I-2)
Body `{ status: 'dispatched' | 'delivered' | 'cancelled' }`. Transition table in PROJECT-SPEC §2; invalid → `409 INVALID_STATUS_TRANSITION`. Executed in a transaction with the order updates. → `{ batch, affectedOrders: n }`.

### `GET /api/batches/:id/orders` (operator, owner — non-owner `403`)
→ `{ success, batch:{ id,title,status,totalKg,availableKg }, summary:{ totalOrders, kgSold, kgLeft, revenue }, orders:[{ id, buyerName, buyerPhone, deliveryDistrict, deliveryAddress, quantityKg, totalAmount, status, paymentStatus, createdAt }] }` (paginated: `page`, `limit`). Buyer **email is withheld** from the operator list (not required by the assignment); phone/address are required for delivery.

### ➕ `GET /api/operator/batches` (operator)
Query `status`, `page`, `limit` → `{ batches:[…incl. soldKg, operatorEmail], total, … }` for the authenticated operator only.

### `GET /api/operator/stats` (operator)
→ `{ success, stats:{ totalBatches, openBatches, totalKgSold, totalRevenue, refundPendingAmount }, isVerified }` (aggregation).

---

## 7. Orders & payments

### `POST /api/orders` (user)
Body (strict): `{ batchId, quantityKg, buyerPhone, deliveryAddress, deliveryDistrict }`. Server checks: batch exists & `open`, harvest date **not passed in Asia/Dhaka** (ordering open through the whole harvest date; error `HARVEST_DATE_PASSED`), `availableKg>0`, `quantityKg` integer `≥ minOrderKg` and `≤ availableKg`; computes `totalAmount`; creates order (`pending/unpaid`, unique `tranId`); calls SSLCommerz init.
→ `201 { success, order:{ id, tranId, totalAmount, … }, gatewayUrl }`.
Errors: `409 SOLD_OUT`, `400 VALIDATION_ERROR` (details carry `minOrderKg`, `availableKg`), `502 PAYMENT_GATEWAY_ERROR` (order is marked `failed`, not left pending).

### ➕ `POST /api/orders/:id/retry-payment` (user, owner)
Allowed for `pending|failed` + `unpaid`, batch still orderable; re-validates quantity; rotates `tranId`, resets status `pending`, re-inits. → `{ order, gatewayUrl }`; else `409 ORDER_NOT_RETRYABLE`.

### `GET /api/orders/my` (user)
Query `status` ∈ `confirmed|dispatched|delivered|cancelled|failed|pending`, `page`, `limit`. → `{ orders:[Order], total, … }`. Only the caller's orders.

### ➕ `GET /api/orders/:id`, `GET /api/orders/by-tran/:tranId` (user, owner)
→ `{ order }` (not-owner → `404`). Used by `/payment/success|fail|cancel` to render **server truth**.

### ➕ `GET /api/user/stats` (user)
→ `{ stats:{ totalOrders, activeOrders, totalKg, totalSpent } }`.

### `GET /api/payments/my` (user)
Query `status`, `page`, `limit` → `{ payments:[{ id, orderId, batchId, cropName, batchTitle?, tranId, amount, currency, cardType, status, createdAt }], total, … }`.

### Gateway callbacks (server ← SSLCommerz)
`POST /api/payment/success` (form: `tran_id`, `val_id`, `amount`, `card_type`, …) → validate via Validation API; finalize per ARCHITECTURE §6.2 → **`303 ${CLIENT_URL}/payment/success?tranId=…`**.
`POST /api/payment/fail` → conditional order `failed` + FAILED payment → `303 …/payment/fail?tranId=…`.
`POST /api/payment/cancel` → conditional order `failed` + CANCELLED payment → `303 …/payment/cancel?tranId=…`.
`POST /api/payment/ipn` → same finalize path; always `200`.
All idempotent; unknown `tran_id` → redirect to `/payment/fail` without leaking details.

**Order outcome the client must render** (from `GET /api/orders/by-tran/:tranId`):
| order.status / paymentStatus | Message |
|---|---|
| `confirmed` / `paid` | Success with batch, kg, amount, transaction ID, **My Orders** button |
| `cancelled` / `refund_pending` | "Your payment was received, but this batch just sold out. Your order is cancelled and a **refund is pending**." |
| `failed` / `unpaid` | "Nothing was charged." + **Back to batch** |
| `pending` | "Confirming your payment…" (poll ≤ 10 s, then show "check My Orders") |

---

## 8. Admin

**`GET /api/admin/users`** query `role`, `search`, `page`, `limit` → `{ users:[{ id,name,email,image,role,district,farmName,isVerified,createdAt }], total, … }`.
**`PATCH /api/admin/users/:id/verify`** body `{ isVerified: boolean }`; target must be an operator (`409` otherwise); cannot target self/admin. → `{ user }`.
**`GET /api/admin/batches`** query `status`, `search`, `page`, `limit` → batches incl. `operatorEmail`, `farmName`, `soldKg`.
**`GET /api/admin/payments`** query `status`, `page`, `limit` → `{ payments:[{ id, tranId, buyerEmail, operatorEmail, cropName, amount, cardType, status, createdAt }], total, …, totalValidRevenue }`.
**`GET /api/admin/stats`** → `{ stats:{ accounts:{ total, user, operator, admin, operatorsPendingVerification }, totalBatches, totalRevenue, refundPendingAmount }, chart:{ type:'revenueByCategory', data:[{ category, revenue, orders }] } }`. `accounts.total` = every registered account (no deletion or suspension exists). `totalRevenue` = sum of VALID payments (I-11).

---

## 9. AI (decision I-8)

Two endpoints, one service. The assignment's table row `POST /api/ai/… (buyer features) → verifyToken, verifyUser` stays exactly as written; public access is a separate additive endpoint.

**`POST /api/ai/chat`** (`verifyToken, verifyUser`) body `{ message: string(1–500), history?: [{ role:'user'|'assistant', text: string(≤500) }] (≤6) }` → `{ success, reply, recommendations:[Batch] }`.
**➕ `POST /api/ai/public-chat`** (no auth, per-IP limit) same body but `message ≤ 300`, `history ≤ 4`. Grounded only in public open-batch/crop data. Questions about orders, payments or accounts get a fixed "please log in and open My Orders" reply and **no private data is ever put in any prompt** (v1 sends none at all).
Recommendations are re-read from MongoDB; unknown ids from the model are dropped.
Errors: `400` validation, `429 AI_RATE_LIMITED`, `504 AI_TIMEOUT`, `502 AI_UNAVAILABLE`, `503 AI_DISABLED` (public kill switch `AI_PUBLIC_ENABLED=false`).

---

## 10. Date & time rules (decision I-14)

All calendar rules use the IANA zone **Asia/Dhaka**. `harvestDate` is a calendar day (`YYYY-MM-DD`). Create/edit require it to be **after today**; `canOrder` and `POST /orders` / `retry-payment` allow ordering **through the end of the harvest day** and return `409 HARVEST_DATE_PASSED` afterwards. API responses include `orderClosesAt` (ISO instant of the end of the harvest day) so clients never compute it themselves.

---

## 11. Health

`GET /api/health` → `{ success:true, status:'ok', db:'up'|'down', time }` (no secrets, no versions of internals).

---

## 12. Client ↔ server routing contract

| Client route | Calls |
|---|---|
| `/` | `GET /batches?limit=6&sort=latest&inStock=true`, `GET /crops?active=true` |
| `/batches` | `GET /batches` with URL params |
| `/batches/[id]` | `GET /batches/:id`; pre-order → `POST /orders` |
| `/payment/*` | `GET /orders/by-tran/:tranId` |
| `/dashboard/user*` | `/user/stats`, `/orders/my`, `/payments/my`, `/orders/:id/retry-payment` |
| `/dashboard/operator*` | `/operator/stats`, `/operator/batches`, `/batches` (POST/PATCH/DELETE/status), `/batches/:id/orders`, `/crops?active=true` |
| `/dashboard/admin*` | `/admin/*` (incl. `/admin/crops`), `/crops` POST/PATCH/DELETE |
| `/dashboard/profile` | `/users/me`, `/uploads/image` |
| `/assistant` | `/ai/public-chat` (logged out) · `/ai/chat` (buyer) |

Callback URLs the server redirects to: `${CLIENT_URL}/payment/success|fail|cancel`.

---

## Addendum (Phase 2, implemented and locally tested)

**Auth endpoints (BetterAuth, mounted at `/api/auth/*`, rate-limited):** `POST /sign-up/email`, `POST /sign-in/email`, `POST /sign-out`, `GET /get-session`, `GET /token`, `GET /jwks`, `POST /change-password`. **Disabled (404):** `/update-user`, `/change-email`, `/delete-user`.
- Sign-up body: `name, email, password, phone, district` required; optional `role` (`user`|`operator`; anything else, including `admin`, is stored as `user`), `farmName` (required when role is `operator`), `address`, `image`. `isVerified` is never accepted (always `false`).
- Sign-up/sign-in return the session token in the **`set-auth-token` response header** and a session cookie. `GET /api/auth/token` (cookie or `Authorization: Bearer <session token>`) returns `{ token }`, a 15-minute EdDSA JWT. Claims: `sub` (= `users._id`), `email`, `iss`, `aud` (`krishihaat-api`), `iat`, `exp`. **There is no role claim.**
- BetterAuth's own errors keep BetterAuth's shape `{ message, code }`. Errors from this API's routes use `{ success:false, error:{ code, message, details? } }`. Rate limiting returns `429` with `error.code = "RATE_LIMITED"`.
- API calls send `Authorization: Bearer <JWT>`. Missing/invalid/expired -> `401 UNAUTHORIZED`; wrong role -> `403 FORBIDDEN`; unverified operator on create/update -> `403 OPERATOR_NOT_VERIFIED`; token for a deleted account -> `401`.

**`GET /api/users/me`** -> `200 { success:true, user:{ id, name, email, image, role, phone, district, address, farmName, isVerified, createdAt } }`.
**`PATCH /api/users/me`** body (all optional, **strict**: unknown keys such as `role`, `isVerified`, `email`, `id` -> `400`): `name`, `image` (https URL or empty), `phone` (Bangladesh mobile), `district` (one of 64), `address`, `farmName` (operators only; buyers get `400`). Returns the updated `user`.

## Addendum (Phase 3: crops and batches, implemented; HTTP layer tested locally, real-MongoDB paths unverified)

Contract status stays **`draft`**: orders, payments, stats, admin users/payments, image upload and AI endpoints do not exist yet. The freeze happens when every contracted endpoint exists. Response envelope: `{ success:true, ... }` / `{ success:false, error:{ code, message, details? } }`.

**Crops**
- `GET /api/crops` (public, ACTIVE crops only): query `category`, `search`, `page` (>=1), `limit` (default 20, max 100, larger values are clamped) -> `{ crops, total, page, limit, totalPages }`.
- `GET /api/admin/crops` (admin): same plus `status=all|active|inactive`; each crop carries `batchCount`.
- `POST /api/crops`, `PATCH /api/crops/:id`, `DELETE /api/crops/:id` (admin only; strict bodies). Duplicate name (case-insensitive) -> `409 CONFLICT`. Deleting a crop referenced by any batch -> `409 CROP_IN_USE` with `details:{batchCount}` (deactivate instead). Renaming a crop or changing its category updates the copy on its batches.

**Batches**
- `GET /api/batches` (public): `search` (title OR crop name, literal substring, case-insensitive), `category`, `district`, `sort` = `latest` (default) | `price-asc` | `price-desc` | `harvest-asc`, `inStock=true`, `page` (>=1), `limit` (default **9**, max **50**, larger values are clamped; `0`, negatives and non-integers -> 400). Open batches only. Response `{ batches, total, page, limit, totalPages }` (`totalPages` is 0 for an empty result). Unknown sort/category/district, repeated parameters and malformed numbers -> `400 VALIDATION_ERROR`. Unknown or bracketed keys (e.g. `search[$ne]=x`) are ignored.
- `harvest-asc`: upcoming harvest days first (soonest first); open batches whose harvest day has ended come last (I-15). Every sort ends with `_id` so pages never overlap.
- `GET /api/batches/:id` (public): any status; unknown **or malformed** id -> `404 NOT_FOUND`.
- Each batch view adds server-computed `soldKg`, `isSoldOut`, `canOrder`, `orderBlockReason` (`NOT_OPEN` | `HARVEST_DATE_PASSED` | `SOLD_OUT`) and `orderClosesAt`. `operatorEmail` is **not** in public views; owner/admin views include it.
- `POST /api/batches` (verified operator). Body (strict): `cropId, title (5-120), description (20-1500), image (https), district (64 list), harvestDate (YYYY-MM-DD, strictly after today in Asia/Dhaka), totalKg, minOrderKg (whole kg >0, minOrderKg<=totalKg), pricePerKg, deliveryCharge (>0, max 2 decimals)`. Any other key (owner, status, availableKg, names...) -> 400. Errors: `400 INVALID_CROP` (unknown crop), `400 CROP_INACTIVE`, `400 FARM_NAME_REQUIRED` (operator profile has no farm name), `403 OPERATOR_NOT_VERIFIED`. Server sets `status:open`, `availableKg=totalKg`, and copies crop name/category and operator name/email/farm from the account/crop.
- `PATCH /api/batches/:id` (verified owner; strict, at least one of title, description, image, district, harvestDate, totalKg, pricePerKg, minOrderKg, deliveryCharge): only while `open` (else `409 BATCH_NOT_EDITABLE`); a *changed* harvestDate must be after today; `totalKg` below the sold kg -> `400` (details carry `soldKg`); `availableKg` is adjusted to keep sold kg. Non-owner -> `403 FORBIDDEN`.
- `PATCH /api/batches/:id/status` (operator owner; verification not required, I-2) body `{status}`: `open->dispatched`, `open->cancelled`, `dispatched->delivered`; anything else `409 INVALID_STATUS_TRANSITION`. Order effects: dispatch confirmed->dispatched; deliver dispatched->delivered; cancel confirmed->cancelled with `refund_pending`, pending/failed->cancelled. Response includes `affectedOrders`.
- `DELETE /api/batches/:id` (operator owner; verification not required): `409 BATCH_HAS_CONFIRMED_ORDERS` if any confirmed/dispatched/delivered order exists; otherwise pending/failed orders become cancelled and the batch is deleted.
- **Extra endpoints (I-9):** `GET /api/operator/batches` (operator; own batches, any status, filters `status/search/category/district/page/limit`) and `GET /api/admin/batches` (admin; all batches).

## Addendum (Phase 4: admin user management, implemented; HTTP layer tested locally)

Phase 4 reuses the Phase 2 authentication (BetterAuth + JWT, `/api/auth/*`, `/api/users/me`) unchanged and adds only the admin user endpoints from section 8. All require `verifyToken` then `verifyAdmin` (401 without a valid token, 403 for any other role).
- `GET /api/admin/users` query `role` (`user|operator|admin`), `search` (name or email, literal, case-insensitive, 1-100 chars), `page` (>=1), `limit` (default **10**, max 50, larger clamped; `0`/negative/non-integer -> 400). Response `{ success, users:[{ id,name,email,image,role,district,farmName,isVerified,createdAt }], total, page, limit, totalPages }`, newest first. Never returns password hashes, sessions, tokens or BetterAuth internals.
- `GET /api/admin/users/:id` -> `{ user:{ ...list fields, phone, address } }`; unknown **or malformed** id -> `404 NOT_FOUND`.
- `PATCH /api/admin/users/:id/verify` body strict `{ isVerified: boolean }` (anything else -> 400). Target must be an operator: user/admin accounts (including the caller) -> `409 NOT_AN_OPERATOR`; unknown -> 404; malformed id -> 400. Idempotent. Takes effect on the next request (role/verification are read from the DB per request).
- **Deliberately not implemented** (user decision, Phase 4 gate): role-change endpoints and editing other users' details. Admin accounts exist only via `npm run bootstrap-admin`; registration can never create an admin.

## Addendum (Phase 5: orders, payments, inventory — implemented; gateway = mocked, MongoDB paths unverified)

Contract status stays **`draft`**: `GET /api/user/stats`, operator/admin stats, `GET /api/admin/payments`, image upload and AI endpoints are not built yet. No endpoint outside the approved contract was added. Per-order dispatch/deliver endpoints do **not** exist by design: the contract moves orders through **`PATCH /api/batches/:id/status`** (Phase 3), which synchronises every order of the batch.

**Buyer (`verifyToken` + strict `verifyUser`: operators and admins get 403, anonymous 401)**
- `POST /api/orders` body strict `{ batchId, quantityKg, buyerPhone, deliveryAddress, deliveryDistrict }`. `quantityKg` must be a JSON number, whole, > 0. Price, delivery charge, total, status, tranId and buyer identity are server-side only; any extra key -> 400. Errors in check order: `503 PAYMENT_NOT_CONFIGURED` (no order created), `404 NOT_FOUND` (batch), `409 BATCH_NOT_OPEN`, `409 HARVEST_DATE_PASSED` (ordering is open until 23:59:59 on the harvest day, Asia/Dhaka), `409 SOLD_OUT`, `400 VALIDATION_ERROR` (quantity outside `minOrderKg..availableKg`, `details[0]` carries both; or total outside the gateway range 10.00-500000.00 BDT), `502 PAYMENT_GATEWAY_ERROR` (order marked `failed`). `201 { order, gatewayUrl }` where `gatewayUrl` is SSLCommerz's own `GatewayPageURL` (https `*.sslcommerz.com` only). Stock is **not** deducted.
- `POST /api/orders/:id/retry-payment` owner only (others/unknown/malformed id -> 404). Allowed for `pending|failed` + `unpaid` while the batch is still orderable for the same quantity; else `409 ORDER_NOT_RETRYABLE` with `details.reason`. Rotates `tranId` (old id kept in `previousTranIds`), status `pending`, re-initialises. Two simultaneous retries: exactly one wins.
- `GET /api/orders/my` (`status`, `page`, `limit` default 10 max 50 clamped) -> `{ orders, total, page, limit, totalPages }`; `GET /api/orders/:id`; `GET /api/orders/by-tran/:tranId` (current **or earlier** attempt id). Another buyer's order, unknown or malformed ids -> **404**.
- `GET /api/payments/my` (`status` VALID|FAILED|CANCELLED, `page`, `limit`) -> `{ payments:[{ id, orderId, batchId, cropName, tranId, amount, currency, cardType, status, createdAt }], … }` (no valId, no emails).
- Order view fields: `id, batchId, batchTitle, cropName, image, harvestDate, farmName, buyerName, buyerPhone, deliveryAddress, deliveryDistrict, quantityKg, pricePerKg, deliveryCharge, totalAmount, status, paymentStatus, refundReason, tranId, createdAt`. **New field `refundReason`** (`INVENTORY_UNAVAILABLE` | `BATCH_CANCELLED` | null).

**Operator** `GET /api/batches/:id/orders` (`verifyOperator`, verification not required; non-owner 403, unknown 404, malformed 400): `{ batch, summary:{ totalOrders, kgSold, kgLeft, revenue }, orders:[…no buyer email…], total, page, limit, totalPages }`; `kgSold`/`revenue` count **paid** orders only.

**Gateway callbacks (public, form-encoded, no cookies)** `POST /api/payment/success|fail|cancel|ipn`
- Only `tran_id` (and `val_id` for success) are read; every other body field (status, amount, currency…) is ignored. Success is accepted **only** if the server-side Validation API returns: status `VALID|VALIDATED`, the same `tran_id` as the callback, the same `val_id`, `currency_type` `BDT`, and `amount` (and `currency_amount` when present) equal to the order total **in integer paisa**.
- Outcomes -> always **`303 ${CLIENT_URL}/payment/{success|fail|cancel}?tranId=…`** (`/payment/fail` without a query for unknown/garbage input). `ipn` always `200`.
- Validation mismatch/negative: FAILED ledger row + order `failed` (still retryable); stock untouched. Validation API **unreachable**: no state change at all (order stays `pending`; IPN or a repeated callback can still settle it).
- Validated: one transaction inserts the VALID payment and runs the conditional stock update; `confirmed/paid`, or - if the kg cannot be reserved (sold out, batch no longer open) - `cancelled/refund_pending`, `refundReason=INVENTORY_UNAVAILABLE`, VALID payment kept. A validated payment on an order already cancelled by the operator -> `refund_pending`, `BATCH_CANCELLED`. No refund is executed by this app; `refund_pending` only means "owed".
- Duplicates are idempotent (second VALID for a tranId changes nothing). A second validated payment for an already-paid order is stored but never decrements stock again.

## Addendum (Final completion: stats, uploads, AI, profile completion, date clarification)

**F-2 resolution (dates).** The wire format of `harvestDate`, `orderClosesAt` and `createdAt` in responses is an **ISO-8601 instant** (the harvest day is stored as 00:00 Asia/Dhaka, e.g. `2027-01-09T18:00:00.000Z` is 10 Jan in Dhaka). Section 10's "calendar day" describes the business rule and the **request** format (`YYYY-MM-DD`, parsed as a Dhaka day). Public batch views now also carry **`harvestDay`** (`YYYY-MM-DD`, Dhaka), so clients never derive the day from the instant. Both fields are covered by tests.

**F-3 resolution (profile completion).** `GET /api/users/me` also returns `profileComplete: boolean` and `missingProfileFields: ('phone'|'district')[]` (operators additionally `farmName`). Completion uses the existing strict `PATCH /api/users/me` (role/email/isVerified remain unwritable). No auth rule was loosened.

**Stats** (all computed with MongoDB aggregation; operators/buyers see only their own data, taken from the token):
- `GET /api/user/stats` (`verifyToken, verifyUser`) → `{ success, stats }` (order counts by status, total spent = VALID payments, refund-pending amount separate)
- `GET /api/operator/stats` (`verifyToken, verifyOperator()`) → `{ success, stats, isVerified }`
- `GET /api/admin/stats` (`verifyToken, verifyAdmin`) → `{ success, stats, chart:{type:'revenueByCategory', data:[...]} }`
- `GET /api/admin/payments` (`verifyAdmin`) → paginated ledger + `totalValidRevenue` (refund-pending reported separately).

**Uploads.** `POST /api/uploads/image` (`verifyToken, verifyAccount`: any signed-in account; rate-limited), multipart field `image`, ≤ 2 MB, real type sniffed from magic bytes (jpeg/png/webp), forwarded to ImgBB with the key kept server-side → `{ success, url }`. `503 UPLOAD_NOT_CONFIGURED` when `IMGBB_API_KEY` is unset.

**AI** is implemented exactly as section 9. Env: `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-2.5-flash`; **confirm the model id in your Google AI Studio account**), `AI_PUBLIC_ENABLED`.

**Seed.** `npm run seed` (see README) creates demo data; it is a dev/demo tool, not an API.
