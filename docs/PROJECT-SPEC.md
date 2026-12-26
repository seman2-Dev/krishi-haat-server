# KrishiHaat — Project Specification

**Farm-to-Home Harvest Pre-Order Platform** · Assignment-10 · CAT_0008 · 60 marks (Main 50 + Challenge 10)

Status: **Phase 0 — awaiting approval.** No implementation code exists yet.
Primary source of truth: `Assignment-10_CAT_0008.docx` (14 pages, read in full; no embedded images). Secondary: Master Project Instructions. Where they differ, the assignment wins on *what* to build and the Master Instructions win on *how* (stack, repo split, security).

> This file is mirrored in both repositories (see §10). The copy in `krishihaat-server/docs/` is canonical; the client copy is synced from it.

---

## 1. Product summary

Verified farmer groups (**Operators**) post an upcoming **Harvest Batch** (crop, district, harvest date, kg, price/kg, min order, delivery charge). City **Buyers (Users)** pre-order whole kilograms and pay through **Stripe Checkout**. An **Admin** curates the crop master list, verifies operators, and monitors the platform. A **Gemini-powered Harvest Assistant** helps buyers find real open batches.

### Roles

| Role | Can do |
|---|---|
| `user` (Buyer) | Browse, pre-order, pay, track own orders, see own payments, use AI assistant, edit profile |
| `operator` | Register (starts **unverified**), see dashboard, once verified: create/edit/delete/status-change own batches, see buyers of own batches, cancel a failed batch |
| `admin` | CRUD crops, verify/unverify operators, view all users/batches/payments, platform analytics. Cannot be created through registration |

### Core lifecycle

1. Register as user or operator (operator → `isVerified:false`).
2. Admin creates crops. Admin verifies operator.
3. Verified operator creates a batch from an **active** crop → `status:'open'`, `availableKg = totalKg`.
4. Buyer orders N kg → server validates, computes total, saves order `pending/unpaid` with unique `tranId`, creates a Stripe Checkout Session.
5. Stripe-signed webhook → server verifies the signature against the raw body and validates order metadata, currency and amount → on paid: order `confirmed/paid`, VALID payment saved, `availableKg` decremented **atomically and conditionally**. Expired/failed checkout → order `failed`, FAILED payment saved.
6. Operator: `open → dispatched → delivered`, orders follow. Or `open → cancelled`, confirmed orders → `cancelled` + `refund_pending`.
7. Dashboards use MongoDB aggregation (`$match`, `$group`, `$sum`).

---

## 2. State machines (authoritative)

**Batch status** — `open → dispatched` (owner), `open → cancelled` (owner), `dispatched → delivered` (owner). `delivered` and `cancelled` are final; everything else is rejected (409).

| Transition | Orders affected |
|---|---|
| open → dispatched | `confirmed` → `dispatched` |
| open → cancelled | `confirmed` → `cancelled`, `paymentStatus` → `refund_pending` |
| dispatched → delivered | `dispatched` → `delivered` |

**Order status** — `pending | confirmed | dispatched | delivered | failed | cancelled`; **paymentStatus** — `unpaid | paid | refund_pending`.

**Sold Out** is *derived*, not stored: `status==='open' && availableKg===0`. (The assignment's batch enum has no `sold_out`.)

---

## 3. Business rules (from the assignment, verbatim intent)

- Only `isVerified` operators **create or edit (PATCH)** batches, and only from `isActive` crops (assignment: "isVerified for batch create/update"). Delete, status changes (dispatch/deliver/cancel), viewing batch orders and stats need the operator role only, so an operator who is later un-verified can still fulfil existing orders (I-2).
- Buyer can order only if batch is `open`, `availableKg > 0`, and the harvest date has not passed in **Asia/Dhaka** time: ordering stays open **through the whole harvest date** and closes when that calendar day ends (I-14). One server helper enforces this everywhere.
- `quantityKg`: whole number, `≥ minOrderKg`, `≤ availableKg`. Validated client **and** server.
- `totalAmount = quantityKg × pricePerKg + deliveryCharge`, computed **server-side only**.
- `availableKg` decreases **only after validated payment**. At 0 → Sold Out, not orderable.
- Operator edits only while `open`; `totalKg ≥ kg already sold`. Delete only if no confirmed orders.
- A crop used by any batch cannot be deleted (admin may deactivate).
- Buyer sees only own orders; operator sees only own batches and their orders.
- Registration: anything other than `user`/`operator` is saved as `user`.
- Password: ≥ 6 chars, ≥ 1 uppercase, ≥ 1 lowercase.
- Google login → role `user`.

---

## 3a. Interpretation decisions (assignment is silent — **please confirm**)

| # | Gap | Proposed decision |
|---|---|---|
| I-1 | Home shows "open and availableKg > 0"; `/batches` shows "all open" incl. sold-out badge | Public list returns `status:'open'` (sold-out included, badge + disabled button). Home passes `inStock=true`. |
| I-2 ✅ approved (Q1) | Operator un-verified after creating batches | Follows the assignment strictly: `isVerified` is required on batch **create and update (PATCH)** only. An un-verified operator **cannot create or edit** batches but **can** dispatch, deliver, cancel, delete (when allowed) and view orders/stats for existing batches. No suspension feature (Q2: out of scope). |
| I-3 | Pending (unpaid) orders when operator dispatches/cancels the batch | Not touched by the transition. If such an order is later paid, validation finds batch not `open` → **refund_pending path** (payment preserved). |
| I-4 ✅ decided | Payment retry on the same order | `POST /api/orders/:id/retry-payment` on an unpaid `failed`/`pending` order: **new unique `tranId` for every attempt**; old ids in `previousTranIds` so late callbacks resolve; unique `{tranId,status}` index + transaction guarantee a duplicate successful payment never reduces inventory twice. |
| I-5 | A second VALID payment arrives for an already-paid order | Saved as a VALID payment (never discarded); order untouched; flagged for admin refund review in logs/transactions view. |
| I-6 | `harvestDate` passes while payment is in flight | Conditional update checks `status:'open'` + stock only (per Challenge 4). Order-time check enforces the date. |
| I-7 | Which order statuses show in My Orders filter | All/Confirmed/Dispatched/Delivered/Cancelled/Failed exactly as listed; `pending` visible under All with an "Awaiting payment" badge and a **Retry payment** action. |
| I-8 ✅ decided | AI page visibility | `/assistant` visible to **everyone**. Public visitors use `POST /api/ai/public-chat` (general marketplace data only). Logged-in buyers use `POST /api/ai/chat` (`verifyUser`, exactly as in the assignment table). The AI receives **no** order/account data in v1; anything buyer-specific is only ever served by an authenticated, owner-scoped endpoint. |
| I-9 ✅ approved | Operator "My Batches" list endpoint missing from Challenge 2 API table | Add `GET /api/operator/batches` (verifyOperator). Also add `GET /api/user/stats`, `GET /api/users/me`, `PATCH /api/users/me`, `GET /api/orders/by-tran/:tranId`. Documented in API-CONTRACT. |
| I-10 | Optional **Reviews** would need a 6th collection | Violates "exactly five". Store review as an embedded sub-document on `orders` (`review:{rating,comment,createdAt}`). |
| I-11 ✅ approved (Q5) | Stat definitions | **Revenue = sum of VALID payments** (literal), identical on dashboards and the transactions page; "Refund pending (BDT)" is reported separately. Kg and spent count `paid` orders only. Details: DATABASE-SCHEMA §7. |
| I-11b ✅ approved | Total Users | **All registered accounts**, with breakdown `user / operator / admin` and operators pending verification. There is no account deletion and no suspension feature, so neither is counted; every account is included. |
| I-12 ✅ approved (Q5) | `deliveryCharge` "all numbers positive" | **Strictly > 0 for every number** in the Add Batch form (kg, price, min order, delivery charge). |
| I-13 ✅ approved (Q5) | Non-owner operator on another operator's batch | `403 FORBIDDEN`; orders/payments of others return `404`. |
| I-14 ✅ approved (Q7) | Harvest-day ordering & timezone | All date rules use **Asia/Dhaka** (IANA zone, not a fixed offset). Create/edit: harvest date must be **after today** ("a future date"). Ordering: allowed through the harvest date itself, closes at the end of that calendar day. Stored as the Dhaka calendar day; enforced only on the backend helper `isOrderableAt(harvestDate, now)`; the UI shows what the server returns. |
| I-15 ✅ approved | "Harvest Date: Soonest" sort | Upcoming harvest dates first (ascending), then expired-but-open batches last labelled "Harvest date passed" and not orderable; done in MongoDB; `_id` tie-break. |
| I-16 ✅ approved | Required fields at register | Name, email, password, phone (BD format), district required for email sign-up (operator also farm name). Google users add missing details later (profile / order form). |
| I-17 ✅ approved | No email verification / password reset | Not built — the assignment does not require them. Listed as a known limitation. |
| I-18 ✅ approved | No buyer self-cancel | Not built. |
| I-19 ✅ approved | `limit` query parameter | Accepted; default **9**, clamped 1–50; page coerced ≥ 1; UI always requests 9. |

---

## 4. Technology stack

| Area | Choice | Notes |
|---|---|---|
| Client | Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Framer Motion (`motion`), Recharts, Lucide, Sonner, React Hook Form + Zod | Versions pinned at install time after checking current stable; no guessing. |
| Server | Node.js ≥ 22, Express, TypeScript (ESM), Mongoose, Zod, Helmet, express-rate-limit, pino | Feature-based modules. |
| Auth | BetterAuth + MongoDB adapter, `jwt` + `bearer` plugins, `jose` verification | See ARCHITECTURE §4 and decision D-1. |
| DB | MongoDB Atlas (replica set → transactions available) | 5 app collections + BetterAuth's own. |
| Payments | Stripe Checkout | Server-created sessions; signed webhook settlement. |
| AI | Google Gemini API (server-only) | Model ID via env `GEMINI_MODEL`, confirmed against current docs in Phase 8. |
| Tests | Vitest, Supertest, mongodb replica-set test DB, MSW/nock for gateway/Gemini, React Testing Library, Playwright | See ARCHITECTURE §9. |
| Hosting | Client: Vercel (per assignment/Master). Server: **not final** — Vercel is a proof-of-concept candidate only; the recommended safer production candidate is Railway Hobby (see DECISIONS-LOG §3). Atlas (DB). | D-2 open until POC + comparison are approved. |

---

## 5. Repository plan

Two independent repos, **no shared code, no monorepo, no workspace links.** Each has its own `package.json`, lockfile, lint/TS config, CI, env template, README and deployment.

- `krishihaat-server` — canonical home of the contract docs (`docs/`).
- `krishihaat-client` — consumes the API; holds a synced copy of `docs/API-CONTRACT.md` and a hand-written typed API layer (no code sharing; types are re-declared and verified by contract tests).

Contract sync rule: every API change = one commit in the server repo updating `API-CONTRACT.md` (with a version bump in its header) **then** a commit in the client repo updating its copy and types. A "Contract version" line in both README files makes drift visible.

---

## 6. Design direction (original identity)

Palette (tokens, WCAG AA checked in Phase 4): forest green (primary), warm cream (surface), muted olive (secondary), restrained orange (accent/CTA highlights only). Editorial type pairing (serif display for headlines + humanist sans for UI; a Bangla-capable font reserved for the optional toggle). Real crop photography with consistent aspect ratios; equal-height cards; one button system; one heading scale; status-badge colour map shared by all dashboards. Motion: hero entrance, batch-card stagger/scroll-reveal/hover, with `prefers-reduced-motion` respected.

Not consulted for design: Chaldal, Khaas Food, ThemeForest templates, or the assignment's demo URL — to avoid any similarity.

Image sourcing is an open item (D-6): this workspace cannot reach image hosts, so URLs cannot be verified from here.

---

## 7. Environment constraints discovered in the audit

| Finding | Consequence |
|---|---|
| **No repository is connected** to this session; the directory is not a git repo. | Superseded by Workflow v2: I create two local git repos in this workspace and hand you ZIPs; you push manually (GITHUB-SETUP.md). |
| `gh` token in the environment is invalid; GitHub account is **not linked** to this session. | Not needed: by your decision GitHub stays unlinked (Workflow v2). |
| Outbound network is restricted to package registries (npm works). **Blocked:** MongoDB Atlas, MongoDB binary downloads, Stripe, Gemini, ImgBB, Unsplash, Vercel, Render. Your plan (Free) allows only package managers to be added. | I cannot reach Atlas, Stripe, Gemini or live URLs from here. Real-service tests and live-deployment verification must run on your side or on GitHub Actions. See ARCHITECTURE §9.3. |
| Free plan: no browser/computer control. | I cannot open or click through your deployed site; I will give you a scripted verification checklist and you report results. I will not claim a deployment works unverified. |
| Docker binary exists; whether images can be pulled is untested (the audit did not try). | Phase 1 begins with an environment spike (§8). |

---

## 8. Phase 1 environment spike (first task after approval)

Find a **real MongoDB** for tests, because the oversell/concurrency tests are meaningless against a mock. Try in order: (1) `mongodb-memory-server` replica set; (2) Docker `mongo` image; (3) **GitHub Actions** in the server repo with a `mongo` service container run as a replica set — this is the guaranteed fallback and becomes the CI that proves Challenge 4. If only (3) works, I'll still write tests locally but results come from CI logs you paste (or that I read once GitHub is linked).

---

## 9. What I need from you (blocking, in order)

1. **Approve Workflow v2** (GITHUB-SETUP.md): local repos here, ZIP hand-off, you push manually. Choose the commit author.
2. **Later, create two empty GitHub repos** `krishihaat-server` and `krishihaat-client` with no README (the assignment needs both URLs to be viewable by examiners, so make them public or grant access).
3. Approve this plan and answer decisions **D-1 … D-8** (ARCHITECTURE §13) — D-7 covers interpretation decisions I-1 … I-19.
4. Later (by phase): MongoDB Atlas URI, Google OAuth client, Stripe secret and webhook signing keys, Gemini API key, ImgBB key, hosting accounts. **Put these only in the hosting dashboards / local `.env` files, never in chat or git.** If any secret is ever pasted into chat, rotate it.

---

## 10. Workflow rules for the two-repo cloud setup

- One repo is active per session segment. At each handoff I write `HANDOFF.md` (what's done, endpoints added, env vars added, what the other repo must now do).
- I never edit a repo that isn't explicitly connected.
- Meaningful, conventional commits (`feat(batch): …`, `fix(payment): …`) each ending with the required attribution trailer. Commit targets: **≥ 12 server, ≥ 20 client** — planned in IMPLEMENTATION-ROADMAP.md; counts reported only from `git rev-list --count`.
- Nothing is marked done in REQUIREMENTS-CHECKLIST.md without a test or recorded manual verification.

---

## 11. Out of scope / explicit non-goals

No real refunds (refund_pending is a state only), no multi-item cart, no delivery tracking beyond statuses, no email/SMS, no admin-created admins via UI, no extra application collections.
