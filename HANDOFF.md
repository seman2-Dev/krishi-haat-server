# HANDOFF (server -> client and -> you)

**Checkpoint:** Phase 5 (orders, payments, inventory) — server only. Earlier phases included. Client not started. Nothing deployed.

## Phase 5 additions
- `src/modules/order/*`, `src/modules/payment/*` (`sslcommerz.client.ts`, `payment.logic.ts`, `payment.service.ts`, callbacks), `orders.refundReason`. Env: optional `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_LIVE` (without them: 503 `PAYMENT_NOT_CONFIGURED`).
- Contract addendum + decisions D-24..D-33. Client rules for `/payment/*` pages are in contract section 7 (render server truth from `GET /orders/by-tran/:tranId`).
- **Pending external verification:** CI integration run (Mongo), real SSLCommerz sandbox payment, Vercel POC, Google login.

## Phase 4 additions
- `src/modules/user/admin.routes.ts`, `admin.validation.ts`; `UserRepo` gained `list`, `findById`, `setOperatorVerified`. See the Phase 4 addendum in `docs/API-CONTRACT.md` and decisions D-19..D-23.

## Phase 3 additions
- `src/modules/crop/*`, `src/modules/batch/*` (validation, repo port + Mongoose implementation, service, routes, views, pure list-query builder `batch.query.ts`).
- Endpoints: see the Phase 3 addendum in `docs/API-CONTRACT.md` (crops CRUD, batches CRUD + status, public list/detail, `/api/operator/batches`, `/api/admin/batches`).
- Decisions D-9…D-18 in `docs/DECISIONS-LOG.md` §3.8. Order model: an `unpaid` order may now also be `cancelled`.
- Not yet built: orders, payments, stats, admin users/payments, image upload, AI. The API contract therefore stays `draft`.

## What exists now (on top of Phase 1)
- BetterAuth (`src/auth/auth.ts`): email+password, optional Google, `bearer` + `jwt` plugins, `users` collection, additional fields, anti-escalation hooks, update-user/change-email/delete-user disabled.
- JWT verification (`src/auth/tokenVerifier.ts`, jose, EdDSA/ES256/RS256 allow-list, iss/aud/exp, JWKS refresh on unknown kid).
- Middlewares (`src/middlewares/auth.ts`): `verifyToken` (401), `verifyUser`, `verifyOperator({requireVerified})`, `verifyAdmin` (403); role/verification read from the DB each request.
- `GET/PATCH /api/users/me`, auth rate limit, `npm run bootstrap-admin`.
- Branch **`poc/hosting`** (throw-away): Vercel entry + POC routes + static origin page. Instructions: `docs/VERCEL-POC.md`.

## API contract for the client
Addendum at the end of `docs/API-CONTRACT.md` is implemented. The contract stays `draft` until Phase 3 adds the crop/batch endpoints; **no client work starts yet** (your instruction).

## Evidence summary (docs/TESTING.md)
- LOCAL-VERIFIED: typecheck, lint, build, pure unit tests, 10 jose token tests, secret scan.
- LOCAL-RUNTIME (BetterAuth **in-memory adapter**, not MongoDB): sign-up/sign-in, role escalation attempts, JWT claims, cookies, disabled endpoints, origin check, rate limit, role matrix, users/me, bootstrap-admin.
- WRITTEN, UNVERIFIED: all tests in `tests/integration/` (MongoDB adapter, ObjectId, `users` mapping, cookies on the real adapter, models/indexes, transaction rollback). **BetterAuth integration is NOT marked verified.** Transactions/concurrency stay unverified until GitHub Actions passes.
- NOT RUN: Vercel POC (needs your deploy + pasted results). **No Vercel compatibility claim is made.**

## Needs from you (Phase 5 gate)
1. Push the ZIP to an empty GitHub repo (all branches) so CI runs; paste the Actions result (especially `tests/integration/*`).
2. Run the Vercel POC (`docs/VERCEL-POC.md`) and paste results (optional timing: before Phase 3 is ideal).
3. Review Phase 3, then approve Phase 4 explicitly (no client work starts before that).
4. CI must show `tests/integration/*` passing (incl. `catalog.mongo.integration.test.ts`) before the Mongo-dependent crop/batch parts can be called verified.
