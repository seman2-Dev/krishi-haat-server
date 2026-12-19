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
