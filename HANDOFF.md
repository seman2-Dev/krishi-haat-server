# HANDOFF (server -> client and -> you)

**Checkpoint:** Phase 2 (authentication + authorization) — server only. Client not started. Nothing deployed.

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

## Needs from you (Phase 2 gate)
1. Push the ZIP to an empty GitHub repo (all branches) so CI runs; paste the Actions result (especially `tests/integration/*`).
2. Run the Vercel POC (`docs/VERCEL-POC.md`) and paste results (optional timing: before Phase 3 is ideal).
3. Review, then approve Phase 3 (crops + batches API, search/sort/pagination).
