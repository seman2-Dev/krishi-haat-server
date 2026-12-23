# KrishiHaat — Decisions Log (v4, 2026-12-18)

Single record of every decision, its check against the original assignment, the hosting analysis, and what is still open. **The original assignment remains the source of truth.** Nothing is implemented; no repository has been touched.

**Gate status:** You chose NOT to connect GitHub (2026-12-18). New **Workflow v2**: local Git repos in this workspace + ZIP hand-off, you push manually (see `GITHUB-SETUP.md`). Phase 1 starts only after you approve Workflow v2 and say so explicitly. **No paid subscription has been created and no charge incurred.** Exact GitHub steps: see `GITHUB-SETUP.md`.

---

## 1. Decisions (all your answers applied)

| ID | Decision | Status |
|---|---|---|
| D-1 | BetterAuth on server + Next.js same-site auth proxy + Bearer JWT | ✅ Approved — *not "verified" until integration tests pass* |
| D-2 | Backend hosting | ⏳ **Open.** Vercel Hobby retained as a proof-of-concept candidate only. Safer production candidate recommended in §3. Not final until POC + your approval |
| D-3 | ImgBB forwarding on the server + validated https image URLs | ✅ Approved |
| D-4 | Optional features only after all mandatory rows are ✅ | ✅ Approved |
| D-5 | Demo accounts via documented setup; no secrets in GitHub; ask you before choosing credentials | ✅ Approved (asked at Phase 10) |
| D-6 | Unsplash only after verifying availability, relevance, licence | ✅ Approved (protocol §7) |
| D-8 | MongoDB transactions + idempotency + duplicate-callback protection + concurrency handling + replica-set tests | ✅ Approved — Atlas M0 transaction support still **unverified**; proven on your real cluster in the POC |
| I-1, I-3, I-5, I-6, I-7, I-10 | Match the assignment text | ✅ Standing |
| **I-2 / Q1** | Follow the assignment strictly: `isVerified` required on batch **create and update (PATCH)** only. Un-verified operator: cannot create/edit; **can** dispatch, deliver, cancel, delete (when allowed), view orders and stats for existing batches | ✅ Approved |
| **Q2** | **No suspension feature** (out of scope). Authorization stays on the three roles + verification | ✅ Approved — all suspension wording removed from the documents |
| I-4 | Retry on the same order; unique `tranId` per attempt; duplicate success never decrements twice | ✅ Approved |
| **I-8 / Q3** | `/assistant` visible to all; `POST /api/ai/public-chat` (public data only) and `POST /api/ai/chat` (`verifyUser`); **AI receives no account, payment or order data in v1**; Gemini key server-only | ✅ Approved |
| I-9 | Extra endpoints OK if documented and non-contradicting | ✅ Approved |
| I-11b | Total Users = all accounts + `user/operator/admin` breakdown. No deletion and no suspension exist, so every account is included | ✅ Approved |
| **I-11, I-11c, I-12, I-13 / Q5** | Revenue = sum of VALID payments; refund-pending reported separately; kg/spent count paid orders only; every required number > 0; non-owner operator on another's batch = 403; others' private orders/payments = 404 | ✅ Approved (provided consistent with the assignment — checked in §2) |
| I-14 / **Q7** | Asia/Dhaka. **Create:** harvest date strictly after today. **Order:** allowed through the whole harvest date, closes when that day ends in Bangladesh time; one backend rule | ✅ Approved |
| **I-15 … I-19 / Q4** | I-15 upcoming first, expired-but-open last with labels · I-16 name/email/password/phone/district required for email sign-up · I-17 no email verification/reset · I-18 no buyer self-cancel · I-19 default 9, max 50, UI uses 9 | ✅ Approved |
| **Q6** | Vercel Hobby **not** approved for production; compare alternatives; explain academic terms, quotas, reliability, cold starts, DB connectivity, deployment limits; don't assume academic use qualifies; if unclear, recommend a safer alternative | ✅ Done in §3 |

Standing instructions: two separate repos, no monorepo; no mandatory requirement skipped; no feature added outside the assignment unless it is needed to deliver an assignment requirement and is documented; no integration claimed working unless tested; no secrets in chat.

---

## 2. Cross-check against the original assignment (final)

| Item | Assignment text | Result |
|---|---|---|
| I-2 / Q1 | "Creating or changing a batch also needs a **verified** operator." Process: "isVerified for batch create/update." Table: PATCH, DELETE, status, orders, stats → `verifyOperator`. | ✅ Consistent. Create + PATCH need verified; delete/status/orders/stats need operator only. Your fulfilment needs are met without contradicting the text. |
| Q2 | No suspension in the assignment | ✅ Not added. |
| I-8 / Q3 | Nav: "AI Assistant (if your AI feature has a page)"; table: `POST /api/ai/…` buyer-only; "client calls your own API… never Gemini"; key only on server | ✅ Consistent: buyer endpoint exactly as the table; public endpoint is additive. *Risk noted:* anonymous LLM use can drain the free Gemini quota; mitigated by per-IP limit, short caps, kill switch `AI_PUBLIC_ENABLED`; limits are per-instance on serverless hosts. |
| I-11 | "Total Revenue (sum of valid payments for this operator's batches)"; transactions: "total valid revenue" | ✅ Literal. |
| I-11b | "Total Users"; "Table of all users" | ✅ All accounts + breakdown. |
| I-12 | "all numbers positive" | ✅ All > 0 (no free delivery). |
| I-14 / Q7 | "Harvest Date (a future date)"; "orders close on this date"; "harvestDate has not passed" | ✅ Create: strictly after today (Dhaka). Order: through the harvest date. Finalisation after a started payment does not re-check the date (Challenge 4's filter is status + stock only). |
| I-15 | Sort "Harvest Date: Soonest"; /batches "all batches with status open" | ✅ Expired-but-open batches still listed (last, labelled); server-side MongoDB sort + pagination preserved. |
| I-16 | Register lists Name, Email, Password, Phone, District, Account Type | ✅ Stricter, not weaker. |
| I-17 | No email verification/reset in the assignment | ✅ Nothing required is dropped. |
| I-18 | No buyer cancel described | ✅ Nothing required is dropped. |
| I-19 | "9 batches per page"; backend reads `page` and `limit` | ✅ Default 9, UI 9, cap 50. |

No decision removes or weakens an assignment requirement.

---

## 3. Hosting (D-2) — comparison, academic-use terms, recommendation

### 3.1 What each provider's own terms say about academic/non-commercial use
| | Terms of use found | Academic coursework addressed? |
|---|---|---|
| **Vercel Hobby** | ToS §4: "You shall only use the Services under a Hobby plan for your **personal or non-commercial use**." "Commercial" is not defined. | **No.** A student's thread asking exactly this has no staff answer. Not safe to assume. |
| **Render free** | Free docs: for "testing… a hobby project"; "**Do not use them for production applications.**" Acceptable-use policy bans "unauthorized commercial purposes" and lets Render suspend "in its sole discretion". | No. A graded live site that must stay up conflicts with "not for production". |
| **Railway** | Docs position Free as "small apps that can sleep when idle" and **Hobby ($5/mo) as for "personal projects"** (Pro for production). A staff reply on commercial use on Hobby was non-committal. The ToS page I could read has no personal/commercial rule; its separate Fair Use Policy was **not readable here (unverified)**. | **No explicit mention**, but Hobby is a paid plan designed for personal projects, so the risk is lower. |

**Conclusion:** none of the three explicitly covers academic coursework. Vercel Hobby's non-commercial-only wording and Render's "not for production" wording are the most restrictive; Railway Hobby is the least ambiguous because it is a paid personal-projects plan.

### 3.2 Reliability, quotas, cold starts, DB connectivity, deployment limits
| | Vercel Hobby (serverless Express) | Render free | Railway Free / Hobby |
|---|---|---|---|
| Cost | Free | Free | Free: $5 credit/mo, no card, services stop when credit ends. **Hobby: $5/mo incl. $5 usage, card required**, overage billed |
| Cold start / idle | Scales to zero; docs mention cold-start prevention (**unmeasured**) | **Sleeps after 15 min, ≈ 1 min wake** — looks like a CORS error to the browser | Free sleeps after 5–10 min without outbound traffic. Hobby: not stated; "can sleep" is only attached to Free — **always-on unverified, POC measures it** |
| Quota risks | 1M invocations, 4 CPU-h, 360 GB-h per **team**; exceeding can **pause the team ~30 days**; client + server would share one quota | 750 h/mo; **may suspend free services with "unusually high traffic" such as heavy external-database calls** (our app calls Atlas constantly) | Hobby: pay-as-you-go delta; set a usage cap. Free: stops when $5 spent |
| MongoDB Atlas | Dynamic egress IPs → Atlas allow-list `0.0.0.0/0`; needs connection reuse; transactions **untested** | Docs don't mention Atlas; likely `0.0.0.0/0` (**unverified**) | Standard long-running Node + Mongoose; unverified "Limited Trial" accounts have **restricted outbound access** until GitHub-verified |
| Deployment limits | 300 s max duration, 4.5 MB body, per-instance rate limits, 1-hour runtime logs; BetterAuth/Express need a serverless entry | One instance, no persistent disk, SMTP ports blocked (irrelevant) | Long-running process, normal `listen`, GitHub deploy, env vars in dashboard |
| Fit for the 504/CORS rule | Good if cold starts are short | **Poor** | Good if Hobby is always-on |

### 3.3 Recommendation
1. **Safer production candidate: Railway Hobby (≈ $5/month).** Least ambiguous terms, normal Node process (no serverless adaptation, no per-instance rate limiting issue), no shared-team pause risk. Needs a payment card (Q8). Always-on behaviour must be confirmed by the POC.
2. **Vercel Hobby: POC candidate only.** Free and convenient, but its non-commercial wording is unresolved for academic use. I will not recommend it for the live submission unless Vercel confirms in writing. You can ask Vercel support, e.g.: *"Is a university course assignment (graded, no revenue, sandbox payments only, no ads) permitted on the Hobby plan as non-commercial use?"*
3. **Render free: not recommended** (its own docs say not for production; suspension risk from database traffic; 1-minute wake).
4. Koyeb and Fly.io remain rejected (0.1 vCPU + card hold; CLI-only paid deployment).

### 3.4 Hosting proof-of-concept (before main implementation)
Same suite on **Vercel and Railway**. I write the code on a throw-away `poc/hosting` branch in each repo; you deploy with your accounts (secrets only in dashboards) and paste results; I mark a test passed only from your evidence.

| # | Test | Pass criterion | Critical |
|---|---|---|---|
| P1 | Express health | `GET /api/health` → 200, `db:"up"` | Yes |
| P2 | BetterAuth + cookies | From a **separate** Next.js stub on its own origin via the `/api/auth/*` rewrite: sign-up → sign-in → reload keeps session; `/api/auth/token` JWT verified by the server with `jose`; works with third-party cookies blocked | Yes |
| P3 | Atlas connectivity | Connection reused; read/write round-trip; warm p95 ≤ 800 ms over 20 calls *(proposed)* | Yes |
| P4 | Transactions on **your real cluster** | `withTransaction` commit works; 20 parallel requests for stock = 5 → exactly 5 succeed, stock 0, never negative, WriteConflicts retried | Yes |
| P5 | CORS | Preflight correct; unlisted origin rejected; **401/404/500 responses also carry CORS headers** | Yes |
| P6 | Cold starts & limits | ≥ 5 first-request-after-30-min-idle samples: typical ≤ 5 s, none > 10 s *(proposed)*; form-encoded POST answered with `303`; usage meter/quota checked; Hobby/Railway always-on behaviour recorded | Cold start > 10 s = critical |
| P7 | Terms | Outcome of §3.1 recorded (Vercel support answer if you ask) | Gate |

Not in the POC: Google OAuth, SSLCommerz, Gemini, ImgBB (tested in their own phases).

**Stop rule:** if any critical test fails, I stop and present alternatives with evidence before changing the hosting architecture.
**Decision rule for the final server host:** (1) terms clear for academic use, (2) no critical POC failure, (3) cold starts acceptable, (4) payment feasible for you. If Vercel's terms stay unclear, the default is Railway Hobby.

### 3.5 Client hosting note (gap in the instructions)
The assignment and Master Instructions put the **frontend on Vercel**, so the same Hobby "personal or non-commercial" wording applies to the client too (Q9).

---

### 3.6 Q8 / Q9 findings (cost, $0 options, Vercel academic terms)

**Railway Hobby — documented cost (from Railway's own pages, fetched 2026-12-18)**
- Plan fee **$5/month**, which *includes* $5 of resource usage; usage above $5 is billed as the difference. Credit card required (Railway: "only accepts credit cards for plan subscriptions"). Cancel from Billing; active to end of cycle.
- Usage rates: RAM **$10/GB/month**, CPU **$20/vCPU/month**, egress **$0.05/GB**, volume storage **$0.15/GB/month**; metered per minute.
- **My estimate (not a quote, not tested):** a small always-on Express API using ~0.2-0.3 GB RAM and ~0.02-0.05 vCPU averages roughly $2.5-$4.5 of usage, so the bill would most likely be the **$5 fee**, rising only if traffic, RAM or CPU grow. Possible extras: egress, RAM spikes, build usage, any volume. The docs page does not describe a hard spend cap (an FAQ on limiting spend exists; I did not read it). Always-on behaviour on Hobby is not stated in the docs. The POC must confirm it.
- Railway **Free plan** ($5 credit/month, no card): sleeps after idle, services stop when credit ends, restricted outbound network on trial. It is unproven for the assignment's no-504 rule, so I would not rely on it for submission.

**$0 options compatible with the assignment**
| Option | $0? | Verdict |
|---|---|---|
| Vercel Hobby (server as functions) | Yes | Candidate for the POC. Terms unresolved (below). Per-team quotas; cold starts; per-instance rate limits. Works with the assignment only if POC tests P1-P7 pass. |
| Railway Free | Yes, no card | Sleeps/stops at credit end. Too risky for a graded demo. |
| Render free | Yes | Not recommended (docs: not for production; ~1 min wake -> risk of 504). |
| Others (Cloud Run, Cloudflare Workers, etc.) | Not researched | Cloud Run needs a billing account; Workers need Node-compat work. Not evaluated, so I make no claim. |

**Honest conclusion:** I found **no $0 server host I can call reliable for a graded production demo** without testing. The only $0 path that avoids a card is Vercel Hobby, and its terms are unresolved. So: run the **Vercel POC first** (free), and ask Vercel for written confirmation. Railway Hobby stays a *candidate only* and nothing is bought without your explicit approval.

**Q9 - Vercel Hobby for the client (assignment requires Vercel)**
- Vercel ToS: Hobby is for "personal or non-commercial use". "Commercial" is not defined and academic coursework is not mentioned.
- Community thread (Nov 2026, Vercel staff Amy Egan): for an app that is "educational, non-commercial, stays within Hobby limits" and breaks no other rules, it is "not likely to be a problem on the Hobby plan". She declined to give a definitive yes/no. This is informal, not a written policy.
- **Status: uncertain, probably acceptable for a graded, no-revenue, no-ads project, NOT confirmed.** Client stays on Vercel (assignment requirement unchanged). Recommended: email Vercel support for written confirmation (draft in 3.3) and keep a screenshot of the reply. Fallback if refused: stop and bring you options, not a silent change.

## 4. Date, AI and retry rules as they will be implemented
- **I-14:** one helper `isOrderableAt(harvestDay, now)` using the IANA zone `Asia/Dhaka`; create/edit require harvest date > today (Dhaka); `POST /orders`, `retry-payment` and `canOrder` use the helper; responses include `orderClosesAt`.
- **I-8:** public chat → public batch/crop data only; "my order / my payment" questions get a fixed "log in and open My Orders" reply; no private field is ever placed in a prompt.
- **I-4:** crypto-random unique `tranId` per attempt; unique `{tranId,status}` + transaction ⇒ second VALID payment stored but never decrements stock again; flagged as duplicate in admin transactions via `count(VALID by orderId) > 1` (no schema change).

---

## 5. Open items

**Blocking Phase 1**
1. **Approve Workflow v2** (GITHUB-SETUP.md) and choose the commit author. GitHub linking is no longer required.
2. **Q8 (updated):** No paid plan is assumed. Phase 1 starts with the free Vercel POC. Railway Hobby (~$5/month, card) is only created if you explicitly approve it after the POC.
3. **Q9 (updated):** Client stays on Vercel. Please consider asking Vercel support for written confirmation of Hobby use for coursework.
4. Create an Atlas cluster and the POC host accounts when I send click-by-click steps. **No secrets in chat.**

**Later:** Google OAuth client, SSLCommerz sandbox credentials, Gemini key, ImgBB key (Phases 7–11); demo credentials (Phase 10); your sandbox-payment and live-site test runs (Phase 11).

## 6. Questions resolved this round
Q1–Q7 are closed (§1). New: Q8 (Railway payment), Q9 (client on Vercel Hobby).

## 7. Imagery protocol (D-6)
At Phase 4: find candidates, read each Unsplash photo page to confirm it exists, matches the crop and carries the Unsplash licence; record URL/photographer in `ASSETS.md`; you confirm each loads in your browser; only confirmed images are used, with a styled fallback.

---

## Sources
- Vercel Terms of Service §4: https://vercel.com/terms
- Vercel Hobby plan: https://vercel.com/docs/plans/hobby · fair use: https://vercel.com/docs/limits/fair-use-guidelines · function limits: https://vercel.com/docs/functions/limitations · backends: https://vercel.com/docs/frameworks/backend
- Vercel community thread (academic project, no staff answer): https://community.vercel.com/t/does-an-academic-scholarship-count-as-commercial-use-on-the-hobby-plan/50096
- Render free tier: https://render.com/docs/free · acceptable use: https://render.com/acceptable-use
- Railway plans: https://docs.railway.com/pricing/plans.md · free plan: https://docs.railway.com/pricing/free-plan · free trial: https://docs.railway.com/pricing/free-trial · terms: https://railway.com/legal/terms.md · staff reply on Hobby commercial use: https://station.railway.com/questions/is-commercial-use-allowed-on-the-hobby-p-f397f3cd
- Atlas free-tier limits: https://mongodb.com/docs/atlas/reference/free-shared-limitations/

### 3.7 Phase 2 decisions (2026-12-19)
- Vercel POC runs **alongside** Phase 2 (user decision). Code on throw-away branch `poc/hosting`; instructions `docs/VERCEL-POC.md`. No compatibility claim until the user pastes results.
- Commit author: `Claude Code <claude-code@localhost>`, no Co-Authored-By trailers (user decision, Phase 1 gate).
- Finding: BetterAuth skips origin/CSRF checks when `NODE_ENV=test`; we set `disableOriginCheck:false` / `disableCSRFCheck:false` explicitly.
- Finding: a local real MongoDB could not be set up in this workspace (an attempted conda-forge download was blocked by a safety check and I did not work around it), so the MongoDB-adapter tests stay UNVERIFIED until CI.

### 3.8 Phase 3 decisions (2026-12-19): crops and batches
- **D-9 Search/sort/pagination in one MongoDB aggregation** built by a pure function (`batch.query.ts`): escaped `$regex` over title/cropName, `$sort` ending in `_id` (stable pages), `$skip/$limit`; count by the same filter. User text is never a pattern; only string query params are accepted.
- **D-10 Query params:** `limit` above the maximum is clamped (not an error); `limit<1`, `page<1`, non-integers, arrays/duplicates, unknown enum values -> 400. Bracketed keys like `category[$ne]` are ignored by Express's simple parser (safe).
- **D-11 Atomic batch edit:** one conditional update on an `open` batch with `$expr` guards (`minOrderKg<=total`, `total>=sold`) that recomputes `availableKg = total - sold`. Pipeline-style update with string values wrapped in `$literal` so a title such as `$5 off` is stored literally. A changed harvestDate must be after today; an unchanged one passes.
- **D-12 Editing only while `open`** (409 `BATCH_NOT_EDITABLE`).
- **D-13 Status transitions and orders:** open->dispatched, open->cancelled, dispatched->delivered, in a transaction with the order updates (see API-CONTRACT). Cancelling refunds are only *marked* `refund_pending`.
- **D-14 Delete rule:** blocked if any confirmed/dispatched/delivered order exists; otherwise unpaid orders are cancelled and the batch deleted. Consequence: the order invariant was relaxed so `unpaid` allows `pending|failed|cancelled`.
- **D-15 Crop snapshot sync:** renaming a crop / changing its category updates `cropName`/`category` on its batches so search stays consistent. Crops referenced by batches cannot be deleted (409 `CROP_IN_USE`); deactivate instead.
- **D-16 Visibility:** public views never contain `operatorEmail`; `canOrder`/`orderBlockReason`/`orderClosesAt` are computed on the server from the Dhaka clock.
- **D-17 Hexagonal repos for tests:** services depend on `CropRepo`/`BatchRepo`; in-memory fakes execute the real pipelines with `mingo` (devDependency). This is a stand-in, **not** MongoDB; real-Mongo tests are separate and unverified until CI.
- **D-18 Extra endpoints** `/api/operator/batches` and `/api/admin/batches` (I-9, documented).

### 3.9 Phase 4 decisions (2026-12-19): admin user management
- **D-19 Scope = contract only (user decision):** `GET /admin/users`, `GET /admin/users/:id`, `PATCH /admin/users/:id/verify`. No role-change endpoint and no editing of other users: neither is in the assignment or approved contract, and omitting them removes a privilege-escalation surface. Alternative (limited edit + user<->operator role change) was offered and declined.
- **D-20** The Phase 4 brief's auth/registration/middleware items were already delivered and tested in Phase 2; they were re-audited (full suite re-run), not rebuilt. (The roadmap's own "Phase 4" is the client foundation; this brief is a server-only Phase 4 and the roadmap numbering for later phases is unchanged.)
- **D-21 Verify is one conditional update** (`_id` + `role:'operator'`), so a role race can never verify a non-operator; user/admin targets (including self) -> 409 `NOT_AN_OPERATOR`.
- **D-22** Admin list: default limit 10 (max 50, clamped), newest first with `_id` tiebreak; search regex-escaped; response uses allow-listed fields only.
- **D-23** The logger factory accepts an optional stream so redaction of Authorization/Cookie/Set-Cookie can be unit-tested.

### 3.10 Phase 5 decisions (2026-12-20): orders, payments, inventory
- **Phase 4 gate:** the user acknowledged Phase 4's scope as correct but said it was *not fully verified* (33 integration tests skipped) and asked to wait for CI results before Phase 5; a later message supplied the Phase 5 brief without CI results. I treated the Phase 5 brief as the instruction to proceed, **without** any new verification claim: every MongoDB-dependent item remains unverified.
- **D-24 `orders.refundReason`** (optional enum, schema addition): the brief requires "a clear reason for the refund" and the schema had no place for it. Alternatives (a 6th collection, free text) were rejected.
- **D-25 No per-order dispatch/deliver endpoints:** the brief mentions operators dispatching/delivering orders; the approved contract does it through the batch status route. I kept the contract (no unapproved endpoints). If per-order fulfilment is wanted it needs an explicit contract change.
- **D-26 Create + init in one call** (`POST /api/orders`), retry = "initialise payment for an eligible order" (`retry-payment`), exactly as contract section 7.
- **D-27 Settlement rules:** success requires Validation API `VALID|VALIDATED` + same `tran_id` + same `val_id` + `currency_type=BDT` + amount (and `currency_amount`) equal in paisa. Source: SSLCommerz Order Validation API documentation (endpoint `…/validator/api/validationserverAPI.php`, params `val_id, store_id, store_passwd, format`; fields `status, tran_id, val_id, amount, currency_type, currency_amount`; guidance: check tran_id, amount and currency against your own records). Session init per the v4 session API (`…/gwprocess/v4/api.php`, `total_amount` 10.00-500000.00, tran_id max 30 chars). Both read from SSLCommerz docs on 2026-12-20; nothing was run against the real service.
- **D-28 Gateway outage during validation changes nothing** (never fail an order we cannot judge); validation *rejection* marks the attempt FAILED (retryable). A forged fail/cancel callback can only fail a `pending` order of an attempt whose random tranId the forger must know, and a later genuinely validated payment still settles a `failed` order.
- **D-29 Late payments are never dropped:** payments for a rotated-out tranId are honoured; a second VALID payment for an already-paid order is stored (for admin/refund reconciliation) without touching stock; a validated payment after the operator cancelled the batch -> `refund_pending(BATCH_CANCELLED)`.
- **D-30 Harvest date is checked at order creation/retry only**, not at settlement: a buyer who legitimately started paying before the day ended is not punished by gateway latency.
- **D-31 Total range guard:** totals outside 10.00-500000.00 BDT return a clear 400 instead of a gateway failure (gateway limit).
- **D-32 Operator order list shows all statuses** (pending/failed included, status visible); summary counts paid orders only (I-11 family). Buyer email is withheld.
- **D-33 Single decrement path** enforced by a static test (`tests/unit/inventory.guard.test.ts`).

### 3.11 Final completion decisions (2026-12-22)
- **D-34 F-1:** `import mongoose, { Schema, model } from 'mongoose'` + `mongoose.models.X ?? model(...)` (mongoose is CommonJS; `models` is not a valid ESM named export). Guarded by `boot:check:import` locally and `boot:check` in CI.
- **D-35 F-2:** wire format stays an ISO instant; added `harvestDay` (YYYY-MM-DD, Dhaka) to batch views; contract clarified.
- **D-36 F-3:** `profileComplete`/`missingProfileFields` on `/users/me`; completion through the existing strict PATCH.
- **D-37 mongodb override 6.22.0** for GHSA-77w5-j825-v4qm; remaining advisories documented in `DEPENDENCY-AUDIT.md` (no non-breaking fix).
- **D-38 Flaky JWKS test** fixed at root (`>=` boundary in the refresh throttle).
- **D-39 Seed** is a separate dev/demo script; demo ledger rows are not real payments; passwords come from env, never the repo.
