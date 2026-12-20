# krishihaat-server

REST API for **KrishiHaat: Farm-to-Home Harvest Pre-Order Platform** (Assignment-10 CAT_0008).
Independent repository: it shares no code or dependencies with `krishihaat-client` and talks to it only through the documented REST API (`docs/API-CONTRACT.md`).

**Status: Phase 5 (orders, SSLCommerz payments, atomic inventory) complete locally; nothing deployed.** Adds buyer orders + retry, payment callbacks settled only via the SSLCommerz Validation API, atomic conditional stock reservation in a MongoDB transaction, the operator batch-orders view, and `GET /api/payments/my`. The gateway is **mocked** in tests and the MongoDB-dependent paths are **unverified** until CI runs the integration tests. Stats, admin payments/stats, image upload and AI are not built yet.
**Evidence:** crop/batch rules and HTTP behaviour are tested against in-memory repositories; list pipelines are executed with `mingo` (a stand-in, not MongoDB). The Mongoose repositories, transactions and pipeline-style edits are WRITTEN, UNVERIFIED until `tests/integration/*` run on a replica set. Auth runtime tests pass locally on BetterAuth's in-memory adapter; the MongoDB-adapter tests and the Vercel hosting POC are *not yet verified* (`docs/TESTING.md`, `docs/VERCEL-POC.md`).

## Stack
Node 20+ (tested on 22), Express 5, TypeScript (ESM), Mongoose 8, zod, helmet, cors, pino, Vitest + Supertest.

## Setup
```
npm ci
cp .env.example .env     # then edit values; NEVER commit .env
npm run dev              # needs a reachable MongoDB (Atlas or local replica set)
# BETTER_AUTH_SECRET in .env must be >= 32 random chars: openssl rand -base64 32
```
Environment variables are documented in `.env.example` (names and safe placeholders only).

## Scripts
| Script | Purpose |
|---|---|
| `npm run dev` | watch mode (tsx) |
| `npm run build` / `npm start` | compile to `dist/` and run |
| `npm run typecheck`, `npm run lint` | static checks |
| `npm test` / `test:unit` / `test:integration` | tests (see `docs/TESTING.md` for evidence levels) |
| `bash scripts/scan-secrets.sh` | secret heuristics over tree and git history |

## Endpoints available now
`GET /api/health`; BetterAuth at `/api/auth/*` (see `docs/API-CONTRACT.md` addendum); `GET /api/users/me`, `PATCH /api/users/me`. Everything else returns the standard 404 envelope.

## Admin account
There is no way to register an admin. After deploying, run once with the values set in your shell or host dashboard (never in the repo):
`ADMIN_EMAIL=... ADMIN_NAME=... ADMIN_PASSWORD=... npm run bootstrap-admin` (needs the same env as the server). Choose a strong password (>=6 chars, upper+lower; longer is better). Demo credentials are chosen with the project owner at Phase 10.

## Deployment
Host not final (see `docs/DECISIONS-LOG.md` section 3). Requirements: HTTPS, env vars set in the host dashboard, `SERVER_PUBLIC_URL` = the public https URL (never localhost in production; the app refuses to start otherwise), `CORS_ORIGINS` = the exact client origin(s). Deployment instructions will be completed in Phase 11 after the hosting proof-of-concept.

## Docs
`docs/` holds the finalized Phase 0 documents (spec, architecture, API contract, DB schema, security plan, roadmap, decisions, 200-row requirements checklist), `TESTING.md` and `BETTERAUTH-SPIKE.md`.
