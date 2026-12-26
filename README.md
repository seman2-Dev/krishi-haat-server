# krishihaat-server

REST API for **KrishiHaat: Farm-to-Home Harvest Pre-Order Platform** (Assignment-10 CAT_0008).
Independent repository: it shares no code or dependencies with `krishihaat-client` and talks to it only through the documented REST API (`docs/API-CONTRACT.md`).

**Status: feature-complete locally; nothing deployed.** Auth + roles, crops, batches (search/filter/sort/pagination), orders with Stripe Checkout and atomic inventory, admin user management, role stats, image upload (ImgBB), Gemini public + buyer chat, demo seed. The client checkout flow is enabled and uses Stripe by project decision; the assignment brief specifies SSLCommerz.
**Evidence:** see `docs/TESTING.md`. MongoDB paths (transactions, concurrency, BetterAuth Mongo adapter), Stripe live/test account, Google login, real Gemini/ImgBB and the Vercel POC are **WRITTEN, UNVERIFIED** until you run them (steps below). The compiled server still has the documented plain-Node startup limitation (F-1); a successful build is not runtime verification.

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
| `npm run build` | compile to `dist/` (does not verify runtime startup) |
| `npm start` | plain-Node startup is not verified; see F-1 before relying on it |
| `npm run typecheck`, `npm run lint` | static checks |
| `npm test` / `test:unit` / `test:integration` | tests (see `docs/TESTING.md` for evidence levels) |
| `npm run seed` / `bootstrap-admin` | demo data / the only way to create an admin |
| `npm run boot:check:import` / `boot:check` | compiled-module import / startup checks (full startup check needs `MONGODB_URI`; not evidence of a CI runtime pass) |
| `bash scripts/scan-secrets.sh` | secret heuristics over tree and git history |

## API
Full contract: `docs/API-CONTRACT.md`. Groups: `/api/health`, `/api/auth/*`, `/api/users/me`, `/api/crops`, `/api/batches` (+ operator routes), `/api/orders`, `/api/payment/*` (gateway callbacks), `/api/payments/my`, `/api/admin/*`, `/api/{user,operator,admin}/stats`, `/api/uploads/image`, `/api/ai/{chat,public-chat}`.

## Demo data
`SEED_CONFIRM_DEMO=yes SEED_DEMO_PASSWORD='<your choice>' npm run seed` creates 1 admin, 2 verified operators, 1 unverified operator, 2 buyers, 36 crops, 39 batches (open, sold out, dispatched, delivered, cancelled) and demo orders/ledger rows (labelled `SEED-`, **not real payments**). Safe to re-run. For the examiner database add `SEED_ALLOW_PRODUCTION=yes`. Crop images are placeholders (`images.example.com`): replace them through the operator/admin image upload.

## Env vars needed before going live (set in the host dashboard, never in git)
`MONGODB_URI`, `MONGODB_DB`, `BETTER_AUTH_SECRET`, `SERVER_PUBLIC_URL`, `CLIENT_URL`, `CORS_ORIGINS`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL` (confirm the id), `IMGBB_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

## Admin account
There is no way to register an admin. No live demo admin credentials have been provisioned. After deploying, run once with the values set in your shell or host dashboard (never in the repo):
`ADMIN_EMAIL=... ADMIN_NAME=... ADMIN_PASSWORD=... npm run bootstrap-admin` (needs the same env as the server). Choose a strong password (>=6 chars, upper+lower; longer is better). For demo data, supply `SEED_DEMO_PASSWORD` through a local environment or secret manager; never commit or publish the password.

## Deployment
Host not final (see `docs/DECISIONS-LOG.md` section 3). Requirements: HTTPS, env vars set in the host dashboard, `SERVER_PUBLIC_URL` = the public https URL (never localhost in production; the app refuses to start otherwise), `CORS_ORIGINS` = the exact client origin(s). See `docs/VERCEL-POC.md` for the hosting proof of concept and `docs/DEPENDENCY-AUDIT.md` for audit findings. Configure Stripe Checkout and a webhook endpoint at `https://<server>/api/payment/webhook`; set `STRIPE_SECRET_KEY` and the endpoint signing secret `STRIPE_WEBHOOK_SECRET` only in server environment settings.

## Docs
`docs/` holds the finalized Phase 0 documents (spec, architecture, API contract, DB schema, security plan, roadmap, decisions, 200-row requirements checklist), `TESTING.md` and `BETTERAUTH-SPIKE.md`.
