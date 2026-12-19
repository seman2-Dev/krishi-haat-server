# HANDOFF (server -> client and -> you)

**Checkpoint:** Phase 1 (backend foundation) — server only. Client not started. Nothing deployed.

## What exists
- Express 5 + TS app factory (`src/app.ts`), `server.ts` (listen), zod env validation, CORS allow-list, helmet, pino, error envelope.
- `GET /api/health` (only endpoint). Standard envelopes: success `{ success:true, data }`, error `{ success:false, error:{ code, message, details? } }`.
- Five Mongoose models + indexes, Asia/Dhaka date rules (`utils/dhakaDate.ts`), integer-paisa pricing (`utils/pricing.ts`).
- CI workflow with a MongoDB replica set (not yet run anywhere).

## API contract status for the client
`docs/API-CONTRACT.md` (v0.1.1-draft) is NOT yet stable: auth endpoints depend on the Phase 2 BetterAuth runtime checks. The client must not start until Phase 2 verifies auth and the contract is frozen (as agreed).

## Evidence summary (see docs/TESTING.md)
- LOCAL-VERIFIED: typecheck, lint, 40 unit tests, build, secret scan.
- WRITTEN, UNVERIFIED: 5 integration tests (replica-set transaction, unique indexes) — need a GitHub Actions run.
- BetterAuth document shape: read from source only (docs/BETTERAUTH-SPIKE.md).
- Hosting proof-of-concept (Vercel): NOT started; requires you to deploy and paste results.

## Needs from you (Phase 1 gate)
1. Review the checkpoint ZIP; push it to an empty GitHub repo (docs: GITHUB-SETUP.md) if you want CI to run, then paste the Actions result for the integration tests.
2. Approve Phase 2, and say whether to do the Vercel POC before or alongside it (the roadmap places the POC as a Phase 1 gate).
