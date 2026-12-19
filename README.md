# krishihaat-server

REST API for **KrishiHaat: Farm-to-Home Harvest Pre-Order Platform** (Assignment-10 CAT_0008).
Independent repository: it shares no code or dependencies with `krishihaat-client` and talks to it only through the documented REST API (`docs/API-CONTRACT.md`).

**Status: Phase 1 (backend foundation) only.** Implemented: Express 5 + TypeScript app, zod-validated environment, CORS allow-list, Helmet, structured logging, error envelope, `/api/health`, MongoDB connection helper, the five Mongoose models and indexes, Asia/Dhaka date rules, integer-paisa pricing helpers, CI workflow. **Not implemented yet:** authentication, CRUD modules, payments, AI, statistics (see `docs/IMPLEMENTATION-ROADMAP.md`). Nothing in this repo has been deployed.

## Stack
Node 20+ (tested on 22), Express 5, TypeScript (ESM), Mongoose 8, zod, helmet, cors, pino, Vitest + Supertest.

## Setup
```
npm ci
cp .env.example .env     # then edit values; NEVER commit .env
npm run dev              # needs a reachable MongoDB (Atlas or local replica set)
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
`GET /api/health` -> `{ success:true, data:{ status, service, env, db, time } }`. Everything else returns the standard 404 envelope.

## Deployment
Host not final (see `docs/DECISIONS-LOG.md` section 3). Requirements: HTTPS, env vars set in the host dashboard, `SERVER_PUBLIC_URL` = the public https URL (never localhost in production; the app refuses to start otherwise), `CORS_ORIGINS` = the exact client origin(s). Deployment instructions will be completed in Phase 11 after the hosting proof-of-concept.

## Docs
`docs/` holds the finalized Phase 0 documents (spec, architecture, API contract, DB schema, security plan, roadmap, decisions, 200-row requirements checklist), `TESTING.md` and `BETTERAUTH-SPIKE.md`.
