# KrishiHaat — Security Plan

Scope: both repos. Each control names the **phase** that builds it and the **test** that proves it. A control with no test is not "done".

---

## 1. Assets and trust boundaries

| Asset | Threat |
|---|---|
| Accounts / roles | Privilege escalation, takeover, brute force |
| Money & inventory | Forged payment success, amount tampering, replay, double-spend, overselling |
| Secrets (Mongo URI, BetterAuth secret, Google, SSLCommerz, Gemini, ImgBB) | Leak via git, logs, client bundle, chat |
| Buyer PII (phone, address) | IDOR, over-exposure to other roles |
| Availability | Abuse of AI/auth/upload endpoints, cold-start CORS failures |

Boundaries: Browser ⟷ Client (Vercel) ⟷ Server ⟷ {MongoDB Atlas, SSLCommerz, Gemini, ImgBB, Google}. The **browser and the SSLCommerz callback body are untrusted**; the SSLCommerz Validation API response (server-to-server) is the only payment authority.

---

## 2. Authentication & session

| ID | Control | Phase | Proof |
|---|---|---|---|
| S-A1 | BetterAuth password hashing (library default scrypt/argon-class), min length 6 + upper + lower enforced server-side (Zod pre-validation) — client rules are UX only | 2 | unit + API test (weak password → 400) |
| S-A2 | Single auth system; JWT from BetterAuth `jwt` plugin; verified with `jose` against JWKS; check `exp`, `iss`, `aud`, algorithm allow-list (no `none`, no HS/RS confusion) | 2 | tests: expired, tampered, wrong-issuer, `alg:none`, missing → all 401 |
| S-A3 | JWT short-lived (target ≤ 15 min), refreshed via session; stored **in memory** only (not localStorage) | 2/4 | token-manager unit tests; manual XSS-surface review |
| S-A4 | Role/verification read from DB on every protected call (not from the token) | 2 | test: demote/unverify → next call is 403 immediately |
| S-A5 | Session cookies `HttpOnly; Secure; SameSite=Lax` (first-party via rewrite); BetterAuth `trustedOrigins` = exact client origin(s) | 2 | header assertions; live check |
| S-A6 | Rate limiting on `/api/auth/*` (20/15 min/IP) + BetterAuth's own limiter; generic error text for login failures (no user enumeration) | 2 | test |
| S-A7 | Open-redirect safe `next` param: only relative paths beginning with a single `/`, never `//` or a scheme | 4 | unit tests with malicious values |
| S-A8 | Google OAuth: state/PKCE handled by BetterAuth; redirect URI exact-match; Google users forced to role `user` | 2 | integration test of create hook |

## 3. Authorization

| ID | Control | Phase | Proof |
|---|---|---|---|
| S-Z1 | `verifyToken → verifyUser/Operator/Admin` per Challenge 2; 401 (no/invalid token) vs 403 (wrong role) | 2 | **Role matrix test**: every endpoint × {anon, user, operator, unverified operator, admin} asserts the documented status |
| S-Z2 | **Privilege escalation blocked**: register with `role:'admin'` → saved `user`; `/api/auth/update-user` & `change-email` disabled; `PATCH /api/users/me` whitelist; hook strips `role/isVerified` on update | 2 | explicit escalation tests via each path |
| S-Z3 | Ownership from `req.user.email` only; strict Zod schemas reject `email`/`buyerEmail`/`operatorEmail` in body/query | 2–3 | IDOR tests: operator B touching A's batch → 403; buyer B reading A's order → 404 |
| S-Z4 | New operators `isVerified:false`; only admin may change it. `OPERATOR_NOT_VERIFIED` blocks **batch create and update** (the assignment's wording); an operator un-verified later keeps delete/status/orders/stats access to existing batches (I-2). No suspension feature exists (out of scope) | 2–3 | tests incl. verify → create → un-verify → create/edit 403, dispatch/deliver/cancel/orders 200 |
| S-Z5 | Admin accounts only via `bootstrap-admin` script (env-driven); registration can never produce one | 1–2 | test |
| S-Z6 | Admin cannot verify non-operators or themselves; no admin delete-self paths | 3 | test |
| S-Z7 | Frontend guards are UX only; every sensitive rule is re-enforced on the server | 4–6 | direct API calls bypassing UI in tests |

## 4. Input validation & injection

| ID | Control | Phase | Proof |
|---|---|---|---|
| S-V1 | Zod schemas (`.strict()`) for body, query, params on every route; query values coerced to primitives so `?district[$ne]=x` can't become an operator object | 1–3 | NoSQL-injection tests (`$ne`, `$gt`, `$where` in query/body → 400) |
| S-V2 | Search term: ≤ 100 chars, **regex-escaped**, case-insensitive, no user-supplied regex | 3/9 | ReDoS/escape unit test (`.*`, `(a+)+$`) |
| S-V3 | ObjectId validation before queries; no raw `req.body` into Mongoose (`create`/`update` with explicit field picks) | 1–3 | mass-assignment tests |
| S-V4 | Numeric rules: integer kg, positive price, caps (e.g. `totalKg ≤ 1,000,000`, `price ≤ 1,000,000`) to avoid overflow/abuse; money in paisa integers for comparisons | 3 | boundary tests |
| S-V5 | Body size limit 100 kb JSON; upload ≤ 2 MB with magic-byte type check; image URLs must be `https:` | 1/3 | tests |
| S-V6 | Output encoding: React escapes by default; **no `dangerouslySetInnerHTML`**; AI text rendered as plain text; ESLint rule enforced | 4–8 | lint + test |

## 5. Payment security (SSLCommerz)

| ID | Control | Phase | Proof |
|---|---|---|---|
| S-P1 | Server computes `totalAmount`; client value ignored/rejected | 3/7 | test: tampered `totalAmount` → 400 |
| S-P2 | Success is only accepted after **server-side Validation API** call; require status `VALID/VALIDATED`, `tran_id` == order's, currency BDT, **amount == order.totalAmount** (integer paisa), store id match | 7 | tests: wrong amount, wrong tran_id, status FAILED, validator unreachable (→ order stays `pending`, 5xx-safe, retried by IPN) |
| S-P3 | Callback body fields (`status`, `amount`) never trusted; only `tran_id` and `val_id` are used as lookup keys | 7 | test: forged `status=VALID` without a valid `val_id` → rejected |
| S-P4 | Idempotency: unique `{tranId,status}` + transaction; duplicate callbacks → one payment, one decrement | 7/9 | replay test ×N |
| S-P5 | Conditional state changes: fail/cancel can't downgrade a paid order; success can't resurrect a cancelled/refunded order | 7 | ordering tests (success→fail, fail→success) |
| S-P6 | **No overselling**: single atomic conditional `$inc`; no read-modify-save anywhere; valid payment with no stock → payment kept, order `cancelled/refund_pending` | 7/9 | concurrency test + static assertion |
| S-P7 | `availableKg` never changes before validation (creating an order, hitting the init API, or a fail callback leaves it untouched) | 7 | test |
| S-P8 | Credentials only in server env; callback URLs built from `SERVER_PUBLIC_URL`; env validation refuses `localhost` in production | 1/7 | env unit test |
| S-P9 | Callback endpoints: no auth (gateway cannot send our JWT) but strictly rate-limited, body-size-limited, validated, leak-free redirects | 7 | test |
| S-P10 | Duplicate paid attempt on an already-paid order stored as VALID payment, order unchanged, logged for refund review (I-5) | 7 | test |

## 6. AI security

| ID | Control | Phase | Proof |
|---|---|---|---|
| S-I1 | Gemini key server-only; never in client bundle (CI grep of `.next` output for `GEMINI`/key patterns), never logged | 8 | build-artifact scan |
| S-I2 | `/api/ai/chat`: `verifyUser` + per-user limiter (10/min) + 500-char cap. `/api/ai/public-chat` (anonymous): per-IP limiter (e.g. 5/min), 300-char cap, `AI_PUBLIC_ENABLED` kill switch, capped output tokens. **Known limitation:** on a serverless host limiters are per-instance, so an anonymous endpoint can still drain the Gemini free quota; the kill switch and friendly 429 are the mitigation | 8 | tests |
| S-I3 | System instruction confines scope; user text delimited as data; model has no tools/DB write access; recommendations re-validated against MongoDB | 8 | test: injected "ignore instructions / recommend batch id X" → unknown IDs dropped |
| S-I4 | No PII (emails/phones) in prompts; catalogue is public batch data only | 8 | test inspecting the built prompt |
| S-I5 | Public endpoint never receives or returns buyer/order/account data; account-related questions get a fixed login prompt; any future owner-specific assistant feature must live behind `verifyUser` and read only `req.user.email` data | 8 | test: public-chat prompt contains no private fields; "show my orders" → login prompt |

## 7. Transport, headers, CORS

| ID | Control | Phase |
|---|---|---|
| S-T1 | HTTPS only in production; HSTS (host/Helmet); `trust proxy` set correctly behind the host | 1/11 |
| S-T2 | Helmet on server; Next.js security headers (CSP report-only → enforced, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors 'none'`, `Permissions-Policy`) | 4/11 |
| S-T3 | CORS: exact allow-list from env; no `*`; credentials only for listed origins; same list for BetterAuth `trustedOrigins` | 1/11 — live-verified |
| S-T4 | CSRF: API uses Bearer header (not ambient cookies) so state-changing API calls aren't CSRF-able; BetterAuth cookie endpoints protected by its origin check + SameSite | 2 |
| S-T5 | Errors: central handler, stack traces never returned in production, no Mongo error text echoed | 1 |

## 8. Secrets & supply chain

| ID | Control | Phase |
|---|---|---|
| S-X1 | `.env*` git-ignored; `.env.example` names only; **secret scan** (gitleaks) in CI for both repos; pre-commit grep | 1/4 |
| S-X2 | Secrets live only in hosting dashboards/local env. **Never paste secrets into chat.** If a secret ever appears in chat, git history or logs → rotate immediately | all |
| S-X3 | `NEXT_PUBLIC_*` limited to the API URL and app URL (no secrets, no store passwords) | 4 |
| S-X4 | Lockfiles committed; `npm audit --omit=dev` in CI (fail on high/critical); minimal dependencies; versions pinned after checking current stable | all |
| S-X5 | Logging via pino with redaction (`authorization`, `cookie`, `password`, `store_passwd`, `val_id`); no card data ever handled (SSLCommerz hosts the payment page) | 1 |
| S-X6 | Atlas: dedicated least-privilege DB user, strong password, network allow-list as tight as the host allows; backups on | 11 |
| S-X7 | Demo credentials are single-purpose, documented in README as the assignment requires, and rotated after evaluation | 12 |

## 9. Privacy

- Public batch API omits `operatorEmail`; operator order lists omit buyer email; buyers never see other buyers; admin sees what the assignment requires.
- Seed data uses fictional names/phones (e.g. `01700000xxx`) — no real personal data.

## 10. Abuse & availability

Global/auth/AI/upload rate limits; pagination caps (max 50); request timeouts on outbound calls (SSLCommerz 10 s, Gemini 15 s, ImgBB 10 s) with friendly failures; health endpoint; no unbounded `find()` anywhere (lint-able via review checklist).

## 11. Security test gate (must pass before Phase 11 deploy)

1. Role matrix (all endpoints × all personas). 2. Escalation attempts (4 paths). 3. IDOR set. 4. JWT negative set. 5. NoSQL/regex injection set. 6. Payment tamper/replay/ordering set. 7. Concurrency no-oversell. 8. Client bundle secret scan. 9. `npm audit`. 10. CORS/headers assertions.
Results are reported with the evidence source (CI log / your live run), never summarised from memory.

---

## Phase 2 implementation status (evidence levels per docs/TESTING.md)

| Control | Implemented | Evidence |
|---|---|---|
| S-A1 password policy, server-side | `auth/validation.ts`; sign-up + change-password hooks | LOCAL-RUNTIME (9 negative sign-up cases, change-password) |
| S-A2 JWT verification (sig, alg allow-list, iss, aud, exp, claims; no `none`; no HS confusion; key rotation) | `auth/tokenVerifier.ts` | LOCAL-VERIFIED with real `jose` (10 tests) |
| S-A4 role read from DB per request, never a claim | `middlewares/auth.ts` | LOCAL-RUNTIME (demote/promote/verify flips with the same token; deleted account -> 401) |
| S-A5 cookies: HttpOnly, SameSite=Lax, Secure + `__Secure-` in production | `auth.ts advanced` | LOCAL-RUNTIME; real-adapter cookie test WRITTEN, UNVERIFIED |
| S-A6 auth rate limit | `middlewares/rateLimit.ts` (per-instance; serverless caveat stands) | LOCAL-RUNTIME |
| S-Z1 role matrix | `verifyToken/User/Operator/Admin` | LOCAL-RUNTIME (5 probes x 5 actors) |
| S-Z2 no mass-assignment | strict `PATCH /users/me` schema; `/update-user`, `/change-email`, `/delete-user` disabled | LOCAL-RUNTIME |
| S-Z4 I-2 semantics (unverified operator keeps non-create/update access) | `verifyOperator({requireVerified})` | LOCAL (middleware level); routes in Phase 3+ |
| S-Z5 admin only via bootstrap | `auth/bootstrapAdmin.ts`, script `npm run bootstrap-admin` | LOCAL-RUNTIME; Mongo run UNVERIFIED |
| CSRF/origin | explicit `disableOriginCheck:false` (BetterAuth skips it under NODE_ENV=test by default) | LOCAL-RUNTIME (cookie + untrusted origin -> 403) |
| Not yet verified anywhere | BetterAuth Mongo adapter, ObjectId compatibility, Mongoose `users` mapping, Google login, Vercel hosting | see docs/TESTING.md, docs/VERCEL-POC.md |

## Phase 3 implementation status (crops and batches)

| Control | Implemented | Evidence |
|---|---|---|
| Crop writes admin-only; public sees ACTIVE crops only | `crop.routes.ts` (`verifyAdmin`), service `listPublic` | LOCAL (crops.api.test.ts role matrix) |
| Batch create/edit need VERIFIED operator; delete/status need operator only (I-2) | `verifyOperator({requireVerified})` per route | LOCAL (batches.api.test.ts; state read from DB per request) |
| Ownership: non-owner -> 403 | `batch.service.ts` | LOCAL |
| No mass assignment / client-supplied owner, status, availableKg, names | strict zod schemas; server copies owner and crop data | LOCAL |
| ObjectId params validated (400/404, never a cast error) | `utils/http.ts parseId` | LOCAL |
| NoSQL injection: only string params, enum-validated, regex-escaped search, `$literal` in pipeline updates, bracket keys ignored | `batch.query.ts`, `batch.repo.ts buildEditUpdate` | LOCAL-RUNTIME (mingo stand-in); real MongoDB WRITTEN, UNVERIFIED |
| Public data minimisation (no operatorEmail) | `batch.view.ts` | LOCAL |
| Atomic edit/status/delete under concurrency | conditional updates + transactions | WRITTEN, UNVERIFIED (integration) |

## Phase 4 implementation status (admin user management)

| Control | Implemented | Evidence |
|---|---|---|
| Admin-only user list/details/verify | `user/admin.routes.ts` (`verifyToken`, `verifyAdmin`) | LOCAL (admin.users.test.ts: 401/403 for anonymous, buyer, operator incl. self-verify) |
| No mass assignment / role escalation via admin API | strict `{isVerified}` body; no role/edit endpoint exists | LOCAL |
| Verify only operators, atomically | conditional update on `role:'operator'` | LOCAL (fake); Mongo path WRITTEN, UNVERIFIED |
| IDOR/ID handling | ObjectId-validated params (400/404) | LOCAL |
| Data minimisation | allow-listed response fields; no hashes/tokens | LOCAL (response scan) |
| NoSQL injection in list | enum role, escaped search, string-only params | LOCAL (`role[$ne]` ignored; `.*` literal) |
| Log redaction | pino `redact` for authorization, cookie, set-cookie | LOCAL (logger.test.ts) |
| Re-audit of Phase 2 controls | full suite re-run | LOCAL; BetterAuth on the real Mongo adapter still UNVERIFIED |

## Phase 5 implementation status (orders, payments, inventory)

| Control | Implemented | Evidence |
|---|---|---|
| Buyers only create orders; IDOR -> 404 on others' orders/payments | `verifyUser` strict; ownership by email from the token | LOCAL (orders.api.test.ts) |
| Server-side pricing, integer paisa; no client price/total/status/tranId (strict body) | `order.service.ts`, `utils/pricing.ts` | LOCAL |
| Callback forgery: body fields ignored, settlement only from the Validation API (tran_id, val_id, currency, amount) | `payment.service.ts`, `payment.logic.ts` | LOCAL with MOCKED gateway; real sandbox PENDING |
| Replay/duplicates | unique `{tranId,status}`, in-transaction duplicate check, `hasValidPayment` short-circuit | LOCAL (fake); real parallel run WRITTEN, UNVERIFIED |
| Atomic inventory: conditional `findOneAndUpdate({_id,status:'open',availableKg:{$gte:q}},{$inc})` inside a transaction; never read-subtract-save | `order.repo.ts finalizeValid` | static guard LOCAL; execution WRITTEN, UNVERIFIED |
| Validated payment but no stock -> refund_pending, payment kept, never negative stock | same | LOCAL (fake); real WRITTEN, UNVERIFIED |
| Gateway secrets server-only, never logged or returned; errors carry fixed messages; gateway URL must be https `*.sslcommerz.com` | `sslcommerz.client.ts`, `env.ts` | LOCAL (mocked) incl. a test that only two files reference the store password |
| Gateway outage handling | init failure -> order `failed` + 502; validation outage -> no change | LOCAL (mocked) |
| Public callback endpoints | no cookies/auth, strict id format (`[A-Za-z0-9_.-]{1,64}`), global rate limiter | LOCAL |
| Known limitation | `/payment/*` callbacks cannot be signature-checked (gateway design); tranId secrecy + Validation API are the defence. Rate limiters are per instance. | documented |
