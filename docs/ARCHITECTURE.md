# KrishiHaat — Architecture

Companion to PROJECT-SPEC.md. Nothing here is implemented yet; items marked **[verify]** are assumptions about third-party behaviour that I will prove with a test in the stated phase before relying on them.

---

## 1. System overview

```
 Browser ──► Vercel: krishihaat-client (Next.js)
   │             │  rewrites  /api/auth/*  ──────────────┐   (same-origin auth, see §4)
   │             │                                        ▼
   ├─ fetch + Authorization: Bearer <JWT> ──► Vercel (candidate): krishihaat-server (Express)
   │                                            ├─ /api/auth/*   BetterAuth (MongoDB adapter)
   │                                            ├─ /api/...      feature modules (REST)
   │                                            ├─ /api/payment/* SSLCommerz callbacks (public, form-POST)
   │                                            └─ /api/ai/*     Gemini (server-only key)
   │                                                     │
   └─ redirect ─► SSLCommerz sandbox ──callbacks──► server ──► MongoDB Atlas
                                                     └─ 303 redirect ─► client /payment/{success|fail|cancel}
```

The only coupling between repos is the HTTPS REST API documented in `API-CONTRACT.md`, plus the three callback redirect URLs (`CLIENT_URL/payment/*`).

---

## 2. Server (`krishihaat-server`) — feature-based modules

```
krishihaat-server/
├─ src/
│  ├─ server.ts            # boot: env → db → listen
│  ├─ app.ts               # express app factory (testable without listen)
│  ├─ config/              # env.ts (zod-validated, fails fast), db.ts, cors.ts, constants.ts (64 districts, enums)
│  ├─ auth/                # betterAuth.ts (instance + hooks), jwt.ts (jose verify helper)
│  ├─ middlewares/         # verifyToken, verifyUser, verifyOperator, verifyAdmin,
│  │                       # validate(zod), rateLimit, notFound, errorHandler
│  ├─ modules/
│  │  ├─ user/       user.model.ts  user.routes.ts  user.controller.ts  user.service.ts  user.validation.ts
│  │  ├─ crop/       crop.*
│  │  ├─ batch/      batch.*        (CRUD, search/filter/sort/paginate, status transitions)
│  │  ├─ order/      order.*        (create, my orders, retry, by-tran)
│  │  ├─ payment/    payment.*      (init, success/fail/cancel/ipn, finalize, my payments)
│  │  ├─ ai/         ai.*           (Gemini client, catalogue builder, chat)
│  │  ├─ admin/      admin.*        (users, verify, batches, payments, stats — thin, calls other services)
│  │  └─ stats/      stats.*        (aggregation pipelines for user/operator/admin)
│  ├─ utils/           ApiError, asyncHandler, pagination, escapeRegex, sslcommerz.client.ts, gemini.client.ts
│  └─ scripts/         seed.ts, bootstrap-admin.ts
├─ tests/              # integration + concurrency (use real MongoDB)
├─ docs/               # PROJECT-SPEC … IMPLEMENTATION-ROADMAP, API-CONTRACT (canonical)
├─ .github/workflows/ci.yml
├─ .env.example        # names only, no values
└─ package.json  tsconfig.json  eslint.config.js  vitest.config.ts  README.md
```

Rules: routes → controller (HTTP only) → service (business logic, DB) → model. Controllers never touch Mongoose; services never touch `req/res`. Every route declares its middleware chain and a Zod schema. One error shape everywhere: `{ success:false, error:{ code, message, details? } }`.

The assignment's `modules/crop, batch, order, payment, ai` are present exactly; `user`, `admin`, `stats` are additional supporting modules.

---

## 3. Client (`krishihaat-client`)

```
krishihaat-client/
├─ src/
│  ├─ app/
│  │  ├─ (public)/            layout.tsx (Navbar + Footer)
│  │  │   page.tsx (/), batches/page.tsx, batches/[id]/page.tsx, about/page.tsx, assistant/page.tsx
│  │  ├─ (auth)/              login/page.tsx, register/page.tsx
│  │  ├─ dashboard/           layout.tsx (DashboardShell: collapsible sidebar + top bar, role-aware)
│  │  │   user/{page,orders,payments}   operator/{page,add-batch,my-batches,my-batches/[id]}
│  │  │   admin/{page,crops,users,batches,transactions}   profile/page.tsx
│  │  ├─ payment/{success,fail,cancel}/page.tsx
│  │  ├─ not-found.tsx   error.tsx   loading.tsx (per segment)
│  │  └─ api/auth/[...]  → NOT a route; handled by next.config rewrites (§4)
│  ├─ components/  ui/ (shadcn)  layout/  batch/  dashboard/  charts/  assistant/  common/ (StatusBadge, EmptyState, ConfirmDialog, Skeletons)
│  ├─ lib/  api/ (apiFetch + typed endpoint fns)  auth/ (authClient, token manager, guards)  schemas/ (zod)  constants/ (districts, status→color map)
│  └─ middleware.ts   # optimistic cookie-presence redirect for /dashboard/* (§4.4)
├─ tests/  (vitest + RTL)   e2e/ (Playwright, mocked API)
└─ .env.example  next.config.ts  package.json  README.md
```

Data fetching: public pages (`/`, `/batches`, `/batches/[id]`) are Server Components calling the API (`cache:'no-store'` for stock-sensitive data). Dashboards are client-rendered behind the auth guard using a typed `apiFetch`. All `/batches` filters live in URL search params (Server Component reads `searchParams`; controls call `router.push`, resetting `page` on any filter change).

---

## 4. Authentication architecture (resolves the BetterAuth ↔ JWT question)

### 4.1 Requirements pulling in different directions
- Assignment: BetterAuth + MongoDB adapter, Google login, "JWT after login sent as `Authorization: Bearer`", Express middlewares verify it.
- Master: auth lives on the **server**; one auth system only; frontend/backend on different domains (Vercel vs Node host).
- Browsers increasingly block third-party cookies, so a Vercel-origin page talking cookie-auth to a different-site server is fragile (Safari/ITP, Chrome settings).

### 4.2 Proposed design (Option A — recommended)

1. **BetterAuth runs inside the Express server** (`/api/auth/*`, mounted *before* `express.json()`), MongoDB adapter, collection for users configured as **`users`**, plugins: **`jwt`** (issues signed JWTs, publishes JWKS) and **`bearer`**.
2. The client proxies `/api/auth/*` to the server using a **Next.js rewrite**, so auth cookies are first-party on the Vercel domain. Benefits: works with Safari/ITP, Google OAuth callback is `https://<client>/api/auth/callback/google`, and Next `middleware.ts` can see the session cookie to avoid login flashes on reload.
3. For **API calls** the client obtains a JWT (`authClient.token()`), caches it in memory until ~30 s before `exp`, and sends `Authorization: Bearer <jwt>` **directly to the server's API origin** (CORS allow-list). On a 401 it refreshes once, then signs out.
4. JWT payload is minimised via `definePayload` to `{ sub: userId, email }`. **Role is never read from the token** — `verifyUser/Operator/Admin` load the user by `req.user.email` from MongoDB (as Challenge 2 requires), so role/verification changes apply immediately.
5. `verifyToken` verifies with `jose` against the server's own JWKS (same process/DB; no network hop), checks issuer/audience/expiry, sets `req.user = { id, email }`. No token/invalid/expired → **401**.

**[verify in Phase 2]** (a) Next rewrites forward `Set-Cookie`/`Origin` correctly so BetterAuth's origin check passes with `trustedOrigins`; (b) the `jwt` plugin's `definePayload`/`issuer` options and key-rotation behaviour; (c) BetterAuth Mongo adapter's document shape (`_id` vs `id`) so the Mongoose `User` model matches. I will write a spike test for each and report results before building on them.

**Option B (fallback if A's rewrite proves unreliable):** no rewrite; client talks to the server origin directly; session token carried by the `bearer` plugin (`set-auth-token` response header stored in memory/sessionStorage), JWT fetched with that bearer token. Google OAuth then needs a cookie-free handoff page. More code, weaker reload UX — used only if needed.

**Rejected (Option C):** BetterAuth inside Next.js with Express verifying tokens — splits identity ownership across repos and contradicts "Backend responsibilities: Authentication and authorization".

### 4.3 Registration, roles, anti-escalation
- Additional user fields: `role` (default `user`), `phone`, `district`, `address`, `farmName`, `isVerified` (default `false`).
- A **Zod pre-validation middleware** on `POST /api/auth/sign-up/email` enforces: valid district (64), password rules, and **operator ⇒ farmName required**; coerces any `role` other than `operator` to `user`.
- `databaseHooks.user.create.before` is the second line of defence: role ∈ {user, operator} else `user`; `isVerified` forced `false`; social (Google) sign-ups forced `user`.
- **Mass-assignment block:** BetterAuth also exposes `update-user`. Because `role`/`isVerified` must be accepted at sign-up, the server (1) **disables** `/api/auth/update-user` and `/api/auth/change-email` at the Express layer (returns 404) and (2) adds a `user.update.before` hook that strips `role`, `isVerified`, `email`. Profile edits go only through `PATCH /api/users/me` (field whitelist). An **escalation test** (user tries `role:'admin'` via every path) is mandatory in Phase 2.
- **Admin creation:** only `scripts/bootstrap-admin.ts`, reading `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`ADMIN_NAME` from env. No admin password lives in the repo.

### 4.4 Protected routes without reload redirects
- `middleware.ts` (optimistic): `/dashboard/*` with **no session cookie** → `/login?next=…`. It never decides roles.
- Client `AuthGuard`: while `useSession().isPending` or the `/api/users/me` call is loading → render the dashboard skeleton (**never** redirect during loading). Only after a definitive "no session" → `/login?next=`. Wrong role → redirect to own dashboard (and a `/forbidden` view if rendered directly).
- Login/Register pages redirect logged-in users to their dashboard; post-login goes to `next` (validated as a same-origin relative path to avoid open redirects) else the role dashboard.

---

## 5. Request lifecycle, CORS, errors

Order of middleware: `helmet` → `cors(allow-list)` → request-id/pino-http → **BetterAuth handler** (raw body) → `express.json({limit:'100kb'})` + `express.urlencoded` (for SSLCommerz) → rate limiters → routers → `notFound` → `errorHandler`.

CORS: explicit allow-list from `CORS_ORIGINS` (client production origin + optional preview + localhost for dev); `credentials:true`; methods/headers explicit; `Authorization` allowed; preflight cached. Same list feeds BetterAuth `trustedOrigins`. Wildcards never used with credentials.

---

## 6. Payment architecture (SSLCommerz sandbox)

### 6.1 Endpoints
`POST /api/orders` (verifyUser) → validates, creates order, calls SSLCommerz **init** → returns `{ orderId, tranId, gatewayUrl }`. Client does `window.location = gatewayUrl`.
Callbacks (public, `application/x-www-form-urlencoded`, no auth, **no trust in body fields except `tran_id`/`val_id`**): `POST /api/payment/success|fail|cancel`, plus `POST /api/payment/ipn` (server-to-server safety net if the buyer closes the tab; same `finalize` code path). Each ends with **303 → `CLIENT_URL/payment/<result>?tranId=…`**.

`tranId` format: `KH-<yyyymmdd>-<12 random url-safe chars>` (crypto-random, unique index).

### 6.2 Finalization algorithm (success/IPN) — idempotent and crash-safe
1. Load order by `tranId` (or `previousTranIds`). Unknown → 404-style redirect to fail page; log.
2. Call **Validation API** (`val_id`, store credentials, server-side). Require: status `VALID|VALIDATED`, `tran_id` equals order's, `currency==='BDT'`, **amount equals `order.totalAmount`** (compared in paisa/integers), store match. Any mismatch → treat as failed/suspicious, no state change beyond a FAILED payment record.
3. Run **one MongoDB transaction** (Atlas replica set):
   a. Insert `payments` VALID record. A **unique compound index** `{tranId:1, status:1}` makes a duplicate VALID callback fail with E11000 → caught → *already processed* → skip to step 4 (idempotent).
   b. `Batch.findOneAndUpdate({_id, status:'open', availableKg:{$gte:q}}, {$inc:{availableKg:-q}}, {new:true})` — the **atomic conditional update** from Challenge 4.
   c. If result non-null → `Order.updateOne({_id, paymentStatus:'unpaid'}, {status:'confirmed', paymentStatus:'paid'})`.
      If null → `Order.updateOne({_id, paymentStatus:'unpaid'}, {status:'cancelled', paymentStatus:'refund_pending'})`; **payment record is kept**.
   d. Commit. `WriteConflict` is retried by `withTransaction`.
4. Redirect to `/payment/success?tranId=…`. The page then calls `GET /api/orders/by-tran/:tranId` (authenticated, owner-only) and renders **confirmed** or **"sold out — refund pending"** from the server's data, never from the query string.
   *(If transactions are unavailable the fallback is an ordered, compensating sequence with the same unique index; I recommend not shipping that — see D-8.)*

**Fail/cancel:** `Order.updateOne({_id, status:'pending'}, {status:'failed'})` — **conditional**, so a late fail callback can never downgrade a paid order — plus a FAILED/CANCELLED payment record (unique on `{tranId, status}` to dedupe).

### 6.3 Never-trust list
Frontend success flags, callback query/body amounts, `status` field in the callback body without Validation API confirmation, any `availableKg` change before step 3b.

### 6.4 Testing reality
Automated tests mock the SSLCommerz HTTP API (this workspace cannot reach it). **Real sandbox results can only come from a deployed server + your sandbox credentials**; the final report will label which results are mocked-automated and which are real-sandbox, and I will not fabricate the latter.

---

## 7. Inventory integrity (Challenge 4)

- Only one code path ever decrements `availableKg`: 6.2 step 3b. A repo-wide test greps/asserts no other `$inc` on `availableKg` and no read-modify-save.
- Edit batch: `totalKg` change uses a conditional update `{ _id, status:'open', $expr:{ $gte:[newTotal, {$subtract:['$totalKg','$availableKg']}] } }` with an aggregation-pipeline update that sets `totalKg` and `availableKg = newTotal − sold` in one statement, so edits can't race with payments.
- Mongoose schema validators: `availableKg ≥ 0` (belt and braces; atomic filter is the real guard).
- **Concurrency test:** N parallel finalize calls (distinct orders, last kg) → exactly one confirmed, N−1 `refund_pending`, `availableKg === 0`, N VALID payments kept; plus the same callback delivered M times → one decrement, one payment.

---

## 8. Gemini "Harvest Assistant" architecture

- Routes: `POST /api/ai/chat` (`verifyToken, verifyUser`, per-user limit 10/min) and **`POST /api/ai/public-chat`** (no auth, per-IP limit, stricter caps, kill switch) — decision I-8. Same service, two modes; public mode is grounded in public data only and answers account/order questions with a login prompt.
- Input (Zod): `message` ≤ 500 chars, optional `history` (≤ 6 turns, each ≤ 500 chars, roles whitelisted).
- **Grounding:** service loads open, in-stock, future-dated batches (top ≈ 40 by recency, compact projection: id, title, crop, category, district, harvestDate, pricePerKg, availableKg, minOrderKg, farmName) plus the active-crop list with seasons, and passes them as context.
- **One Gemini call** with a KrishiHaat system instruction (stay on produce/ordering/seasonal topics, refuse unrelated asks, never invent batches/prices, answer in the user's language — English/Bangla) and a **JSON response schema**: `{ reply: string, recommendedBatchIds: string[] }`.
- **Hallucination guard:** every returned id is re-queried from MongoDB; unknown ids dropped; the client renders real batch cards from DB data, not from model text. Quantity needs are understood by the model and the server checks `availableKg ≥ requested` when ranking.
- **Prompt-injection posture:** user text is data inside delimiters; the model has no tools and no write access; output is rendered as plain text (no HTML).
- Errors mapped: Gemini 429/quota → `429 AI_RATE_LIMITED` with friendly copy; timeout (15 s) → `504 AI_TIMEOUT` friendly; other → `502 AI_UNAVAILABLE`. Key only in server env; never logged.
- **[verify in Phase 8]** current Gemini model ID and the structured-output config name against live docs (`GEMINI_MODEL` env, no hard-coded guess). Gemini is unreachable from this workspace, so the call is tested with a mock; a real call is verified on your deployed server.

---

## 9. Testing strategy

### 9.1 Layers
| Layer | Tools | Covers |
|---|---|---|
| Static | `tsc --noEmit`, ESLint (both repos) | Types, lint |
| Unit | Vitest | pricing calc, status transition table, pagination/sort builders, regex escape, Zod schemas, token manager |
| API integration | Vitest + Supertest + **real MongoDB** | Auth, role matrix (401/403/200 for every endpoint × role), ownership/IDOR, crop-in-use delete, batch rules, orders, search/filter/sort/pagination, stats pipelines |
| Payment lifecycle | same, SSLCommerz HTTP mocked | init → success/fail/cancel, amount/tran mismatch, duplicate callback, late fail after success, IPN, retry rotates tranId |
| Concurrency | same, `Promise.all` of N finalizers | No overselling (see §7) |
| Client unit/component | Vitest + RTL + MSW | Forms/validation, StatusBadge map, URL-param filter logic, AuthGuard no-redirect-while-loading |
| Responsive/E2E | Playwright (preinstalled here) against a mock API | Layout at 375/768/1280, direct-navigation and reload on every route, keyboard focus, sidebar collapse |
| Build | `next build`, `tsc` build | Production builds |

### 9.2 Definition of "tested"
A checklist row turns ✅ only with a linked test name or a recorded manual verification (date, environment, evidence). Mocked ≠ real; reported separately.

### 9.3 Constraints and mitigations
- This workspace can't reach Atlas/SSLCommerz/Gemini/live URLs → integration tests need a local/CI MongoDB (Phase 1 spike, PROJECT-SPEC §8). **GitHub Actions** with a Mongo replica-set service is the guaranteed path and doubles as the submission's evidence.
- Live verification (CORS, reload-on-every-route, SSLCommerz sandbox, Google login, Gemini) is a **scripted checklist you run on the deployed apps**; you paste results; I mark items from your evidence only.
- Playwright cannot reach the real API from here → uses a mock server for UI/responsive tests.

---

## 10. Deployment architecture

| Piece | Plan |
|---|---|
| Client | Vercel project from `krishihaat-client`. Env: `NEXT_PUBLIC_API_URL`, `API_REWRITE_TARGET` (server origin, for `/api/auth/*` rewrite), `NEXT_PUBLIC_APP_URL`. |
| Server | Host **not final** (D-2). Code stays host-agnostic: `app.ts` builds the Express app; `server.ts` calls `listen` (Railway/Render/Fly); a thin entry file default-exports the app for Vercel. `/api/health` for checks. HTTPS enforced by the host. |
| DB | Atlas cluster; IP allow-list per host (or 0.0.0.0/0 with strong credentials if the host has no static egress — documented trade-off); least-privilege DB user. |
| Callbacks | `SSLCOMMERZ_*_URL = https://<server>/api/payment/{success,fail,cancel,ipn}`, built from `SERVER_PUBLIC_URL` (never localhost in production; env validation refuses localhost when `NODE_ENV=production`). |
| Google | OAuth client (Web). Redirect URI `https://<client>/api/auth/callback/google` (Option A). Authorised JS origin = client origin. |
| CORS / trusted origins | Both from `CORS_ORIGINS`. |
| Cold starts | Measured in the POC on each candidate (cold vs warm latency, limits, quotas). If a critical test fails, work stops and alternatives are presented **before** any hosting architecture change. |

---

## 11. Environment variable catalogue (names only — values never committed)

**Server `.env`:** `NODE_ENV`, `PORT`, `SERVER_PUBLIC_URL`, `CLIENT_URL`, `CORS_ORIGINS`, `MONGODB_URI`, `MONGODB_DB`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `JWT_EXPIRES_IN` (if configurable), `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_LIVE` (false), `GEMINI_API_KEY`, `GEMINI_MODEL`, `IMGBB_API_KEY` (if D-3 = proxy), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, `SEED_CONFIRM_DEMO`.
**Client `.env.local`:** `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_URL`, `API_REWRITE_TARGET`.
Both repos ship `.env.example` with names and comments only and a CI secret-scan step.

---

## 12. Technical conflicts found and safe resolutions

| # | Conflict / risk | Resolution |
|---|---|---|
| C-1 | "Exactly 5 collections" vs BetterAuth's extra collections (`session`, `account`, `verification`, `jwks`) | Allowed by assignment/Master; BetterAuth `user` model name set to **`users`**; no duplicate user collection. Verified in Phase 1 spike by listing collections. |
| C-2 | BetterAuth (cookie sessions) vs "JWT Bearer" | §4: BetterAuth issues JWT via plugin; one auth system; role from DB. |
| C-3 | Cross-site cookies between Vercel and Node host | Next rewrite for `/api/auth/*` (Option A) / bearer fallback (Option B). |
| C-4 | `update-user` lets a user set `role` | Disabled + hook + escalation test (§4.3). |
| C-5 | Optional Reviews need a 6th collection | Embed in `orders` (I-10). |
| C-6 | Payment retry vs single `order.tranId` | Rotate `tranId`, keep `previousTranIds` (I-4). |
| C-7 | Duplicate/concurrent/late callbacks | Unique `{tranId,status}` index + transaction + conditional status updates (§6.2). |
| C-8 | Crash between payment save and stock update | Single MongoDB transaction (§6.2). |
| C-9 | Operator-list endpoint absent from the Challenge 2 table | Add `GET /api/operator/batches` etc. (I-9). |
| C-10 | `req.user.email` ownership vs emails supplied in body/URL | Services take identity only from `req.user`; request schemas `.strict()` reject `email`/`operatorEmail`/`buyerEmail` fields. |
| C-11 | Regex search → ReDoS/NoSQL injection | Escape input, cap length 100, query params parsed by Zod into primitives (no objects). |
| C-12 | Unstable pagination when sort keys tie (price) | Always add `_id` as final sort key. |
| C-13 | Admin password must appear in README/submission vs secrets hygiene | Demo-only admin created by script from env; README lists the demo credentials *you* choose; never reused elsewhere; rotated after grading (D-5). |
| C-14 | Seed "paid orders/payments" vs "never fabricate successful production payments" | Seed records use `tranId` prefix `SEED-`, `valId` `SEED-VAL-…`, are inserted only by the seed script (refuses `NODE_ENV=production` unless `SEED_CONFIRM_DEMO=true`), and README states they are demo data. Genuine sandbox payments you make are separate and real. |
| C-15 | Module project similarity risk | Domain, naming, UI, copy and structure are original; the assignment's demo site is not consulted. |
| C-16 | Express 5 route syntax / BetterAuth mount | Mount with the wildcard form required by the installed Express major; confirmed in Phase 1/2. |
| C-17 | Server TS + ESM + BetterAuth | ESM (`"type":"module"`), `tsx` for dev, `tsc` for build; verified in Phase 1. |
| C-18 | ImgBB key must not be client-side | D-3: server upload proxy. |

---

## 13. Decisions I need from you with approval

| ID | Question | My recommendation |
|---|---|---|
| **D-1** ✅ approved (not *verified* until integration tests pass) | Auth topology | **Option A** (BetterAuth on server + Next rewrite for `/api/auth/*` + JWT Bearer for API). Fallback B if the Phase 2 spike fails. |
| **D-2** ⏳ open | Backend host | **Not final.** Vercel Hobby remains a proof-of-concept candidate only (academic-use terms unclear). Recommended safer production candidate: **Railway Hobby (paid, ≈ $5/month)**; Render free is not recommended (its docs say not for production). Final choice after the POC on both and your approval — DECISIONS-LOG §3. |
| **D-3** | Image uploads | Server endpoint proxies to ImgBB (key on server) **and** accepts an https image URL. |
| **D-4** | Optional features (assignment says do 2–5; Master says all if stable) | After Phase 12 passes: dark/light → invoice PDF → AI description writer (2nd Gemini feature) → embedded reviews → Bangla toggle. Each behind its own commit; none may touch mandatory flows. |
| **D-5** | Demo credentials | You choose three demo emails/passwords (admin, verified operator, buyer); I only reference env vars/seed. OK that the live site's README lists them (assignment requires it)? |
| **D-6** | Crop/hero imagery | This workspace can't fetch or verify images. Choose: (a) you supply a folder of licensed/own photos; (b) I use Unsplash URLs I list for you to confirm load; (c) original illustrated SVG crop art for fallbacks. Recommended: (a) or (b) + (c) fallback. |
| **D-7** | Confirm interpretation decisions I-1 … I-19 (PROJECT-SPEC §3a) | Approve as written or amend. |
| **D-8** ✅ approved | Payment finalization uses a MongoDB **transaction** with idempotency, duplicate-callback protection, concurrency handling, and replica-set integration tests | **Correction:** I earlier said Atlas M0 supports transactions. The official M0 limits page confirms a 3-node replica set but does **not** mention transactions, so this is **unverified**. A `txn-check` script will be run against your Atlas cluster in the Phase 1 hosting spike, before any payment code is written. |
