# Testing and evidence levels

Every result is labelled with ONE of these levels. A claim is never promoted without evidence.

| Level | Meaning | Examples in this repo (Phase 1) |
|---|---|---|
| **LOCAL-VERIFIED** | Ran here in the cloud workspace, real code, no network services | `npm run typecheck`, `lint`, pure-logic unit tests (env, dates, pricing, models validation, jose token verification), `build` |
| **MOCKED** | Passes against a mock/stub of an external service | none yet (SSLCommerz/Gemini mocks arrive in Phases 7-8) |
| **EXTERNALLY-VERIFIED** | Ran against the real service/CI and the output was shown | none yet |
| **LOCAL-RUNTIME (stand-in)** | Real library code running here, but on a stand-in for the real dependency | BetterAuth hooks/JWT/bearer/cookies on BetterAuth's **in-memory** adapter (`tests/unit/auth.runtime.test.ts`, `middlewares.test.ts`, `users.me.test.ts`, `bootstrapAdmin.test.ts`) |
| **WRITTEN, UNVERIFIED** | Test exists but has not run anywhere with its real dependency | `tests/integration/*` (real MongoDB replica set: BetterAuth Mongo adapter, ObjectId compatibility, `users` mapping, cookies, transactions) |

## Commands
```
npm run typecheck | lint | test:unit | build
npm run test:integration     # needs TEST_MONGODB_URI -> a REPLICA SET, e.g. mongodb://localhost:27017/?replicaSet=rs0&directConnection=true
bash scripts/scan-secrets.sh # tree + git history secret heuristics
```
Without `TEST_MONGODB_URI`, integration tests are reported as *skipped* (never as passed).
The MongoDB transaction / concurrency tests (Challenge 4) stay **unverified until a GitHub Actions run of `.github/workflows/ci.yml` is shown**.

### Run a local replica set yourself (optional, on your computer)
```
docker run -d --name kh-mongo -p 27017:27017 mongo:7 --replSet rs0 --bind_ip_all
docker exec kh-mongo mongosh --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"localhost:27017"}]})'
TEST_MONGODB_URI="mongodb://localhost:27017/?replicaSet=rs0&directConnection=true" npm run test:integration
```

## Why BetterAuth is NOT marked verified yet
The auth runtime tests pass here, but on BetterAuth's in-memory adapter. The MongoDB adapter, ObjectId storage, the Mongoose `User` mapping on the same collection, and cookie behaviour on the real adapter are covered by `tests/integration/auth.mongo.integration.test.ts`, which is WRITTEN, UNVERIFIED until a real replica-set run (GitHub Actions) passes and the output is shown. Hosting behaviour on Vercel is covered only by `docs/VERCEL-POC.md` once you paste results.

## Findings from the runtime tests (kept for honesty)
- BetterAuth silently **skips its origin/CSRF check when NODE_ENV=test**. `auth.ts` now sets `disableOriginCheck:false` and `disableCSRFCheck:false` explicitly, and a test proves a cookie-authenticated cross-origin sign-out is refused with 403.
- The origin check applies to requests carrying cookies; a cookie-less sign-up from an untrusted origin is accepted by BetterAuth (no CSRF risk without a cookie). CORS still withholds the response from untrusted browsers.
- BetterAuth's own errors (`{message, code}`) do not use this API's error envelope.

## Phase 3 additions
- LOCAL: `tests/unit/crops.api.test.ts` (13), `tests/unit/batches.api.test.ts` (37) over HTTP with in-memory repositories (`tests/support/fakeRepos.ts`).
- LOCAL-RUNTIME (stand-in): `tests/unit/batch.query.test.ts` (22) executes the REAL filter/pipeline with `mingo`. mingo implements MongoDB operators in JavaScript; it is **not** MongoDB, so index use, collation, transactions and real concurrency are not covered.
- WRITTEN, UNVERIFIED: `tests/integration/catalog.mongo.integration.test.ts` (15) — crop repo (case-insensitive unique, batchCount lookup), real list pipeline, atomic edit incl. `$` strings and concurrency, status/delete transactions, snapshot sync. Skipped without `TEST_MONGODB_URI`; skipped tests are not passes.

## Phase 4 additions
- LOCAL: `tests/unit/admin.users.test.ts` (12) over HTTP, real BetterAuth in-memory adapter plus a stand-in user repository (list filter evaluated with mingo, not MongoDB); `tests/unit/logger.test.ts` (1).
- WRITTEN, UNVERIFIED: `tests/integration/admin.users.mongo.integration.test.ts` (3) for the Mongoose admin queries. All integration files run in the existing GitHub Actions workflow (mongo:7 replica set).
- **How to verify after pushing:** push all branches, open the Actions tab, run "CI"; the `Integration tests` step must show 0 skipped. Paste that output back; only then can the Mongo-dependent rows become ✅.

## Phase 5 additions (four separate evidence classes)
1. **Unit/HTTP (LOCAL, in-memory repositories):** `orders.api.test.ts` (25), `payment.callbacks.test.ts` (28), `payment.logic.test.ts` + `sslcommerz.client.test.ts` (34), `inventory.guard.test.ts` (3).
2. **Mocked SSLCommerz:** the client tests mock `fetch`; the callback tests use `tests/support/fakeOrders.ts createMockGateway()`. They prove request shape and decision logic only.
3. **Real MongoDB integration (WRITTEN, UNVERIFIED, skipped locally):** `tests/integration/orders.mongo.integration.test.ts` (17): unique indexes, atomic conditional stock update, 20 parallel duplicate callbacks, 12 buyers racing for the last 30 kg, cancel-vs-pay race, transaction rollback, concurrent retries. The in-memory fakes are **not** evidence for any of these (JavaScript is single-threaded). No stand-in (mingo) is used for orders.
4. **External SSLCommerz sandbox (PENDING, needs you):** nothing has run against the real gateway.

**How to verify after pushing:** CI (`.github/workflows/ci.yml`) already starts a mongo:7 replica set and runs `npm run test:integration`; the step must report 0 skipped and 0 failed. For the sandbox: create a free SSLCommerz sandbox store, set `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_LIVE=false` and a public `SERVER_PUBLIC_URL` **only in your host's dashboard / local .env** (never in chat or git), place an order, pay with the sandbox test card, and paste the resulting order + payment JSON (no credentials).

## Final completion additions
- **F-1 (boot crash) fixed and guarded:** `scripts/boot-check.mjs --import-only` imports every compiled module (runs locally, passes); the full mode spawns `node dist/server.js`, checks `/api/health` and clean SIGTERM exit and needs `MONGODB_URI` (CI runs it against the replica set; **not run locally: no mongod here**). Regression unit test `tests/unit/esmInterop.test.ts`.
- **LOCAL:** `stats.api` (buyer/operator/admin stats, ownership scoping), `ai.api` (privacy refusal without a model call, validation, rate limits, hallucinated ids dropped, kill switch, safe errors; **mock Gemini only**), `upload.profile` (magic-byte sniffing, size cap, profileComplete), `seedData` (demo plan consistency).
- **Flaky test root-caused, not re-run:** `tokenVerifier` "re-fetches the JWKS once on an unknown kid" depended on a same-millisecond boundary (`>` vs `>=` in the refresh throttle); fixed in `src/auth/tokenVerifier.ts`. Three consecutive full runs passed.
- **Totals (2026-12-22): 320 unit tests pass (26 files)**; MongoDB integration tests remain WRITTEN, UNVERIFIED until the user's CI run.
- **Still PENDING (need your accounts):** MongoDB replica-set tests and concurrency suite (CI), BetterAuth on Mongo, Google login, SSLCommerz sandbox, real Gemini, real ImgBB, Vercel POC.
