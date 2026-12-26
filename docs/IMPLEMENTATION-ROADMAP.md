# KrishiHaat — Implementation Roadmap

Strict gate: **I do not start phase N+1 until phase N's exit tests are green and you approve.** Phase 0 (this document set) ends with your approval of the plan and answers to D-1 … D-8.

Legend: **S** = `krishihaat-server`, **C** = `krishihaat-client`. "Evidence" = what I will show you at the gate. Where this workspace can't reach a service, evidence is a CI log or a result you run and paste (ARCHITECTURE §9.3).

---

## Workflow v2 — local Git repos + ZIP hand-off (replaces GitHub linking; user decision 2026-12-18)

- Two independent folders in this workspace, `krishihaat-server/` and `krishihaat-client/`, each `git init -b main` with its own `.git`, lockfile, `.gitignore`, `.env.example`, README. No monorepo; REST only.
- Real commits only, real timestamps, no history rewriting or backdating. Counts come from `git rev-list --count`.
- **ZIP checkpoint after every phase**, final ZIPs after Phase 12, each including `.git`, excluding `node_modules`/caches/`.env`; each verified by extracting to a fresh directory (`git fsck`, clean status, same HEAD, `npm ci`, tests, build) and a secret scan of tree and history.
- You push from your own computer (`git remote add origin ...; git push -u origin --all`). Details: GITHUB-SETUP.md.
- **Consequences:** GitHub Actions replica-set tests (Challenge 4 evidence) and the hosting POC run on your side after you push/deploy; you paste results; until then they are written but unverified. External services are tested via mocks here only.

## Dependency order and mapping to the Challenges

The master phase order is kept. To avoid rework, the batch-list endpoint is **designed in Phase 3 with the full query contract** (search/filter/sort/pagination) and the JWT middlewares are built in Phase 2; the UI controls, depth tests and formal sign-off for Challenges 1–4 happen in **Phase 9** as the master prescribes.

| Challenge | Built | Signed off |
|---|---|---|
| 1 Search/filter/sort | S: Phase 3 query builder · C: Phase 5 grid + Phase 9 URL controls | Phase 9 |
| 2 JWT + role middlewares | S: Phase 2 · C: Phase 4 token manager | Phase 9 (re-run role matrix end-to-end) |
| 3 Pagination | S: Phase 3 · C: Phase 9 | Phase 9 |
| 4 No overselling | S: Phase 7 | Phase 9 (CI concurrency run + sandbox run) |

---

## Phase 0 — Audit & architecture ✅ (this deliverable)
**Output:** PROJECT-SPEC, REQUIREMENTS-CHECKLIST, ARCHITECTURE, API-CONTRACT, DATABASE-SCHEMA, SECURITY-PLAN, IMPLEMENTATION-ROADMAP.
**Gate:** you approve and answer D-1…D-8; ~~link GitHub~~ (replaced by Workflow v2: you create two empty GitHub repos later and push from your computer); you approve Workflow v2 and choose the commit author.

---

## Phase 1 — Backend foundation & database (S)
- Connect **krishihaat-server**. Inspect it (README/LICENSE only expected).
- Scaffold: TS (ESM), Express, zod-validated env, pino, Helmet, CORS allow-list, error handler, health route, ESLint, Vitest, `.env.example`, `.gitignore`.
- Mongoose connection + the 5 models and indexes (DATABASE-SCHEMA).
- **Environment spike** (PROJECT-SPEC §8): real MongoDB for tests → GitHub Actions workflow with Mongo replica-set service as fallback (runs only after you push; results pasted by you). Also **BetterAuth document-shape spike** → align `User` model; confirm collection list is `users` + BetterAuth's.
- Copy the seven docs into `docs/`; write `HANDOFF.md`.
**Exit tests:** `tsc`, `eslint`, unit tests (env validation, constants = 64 districts, pricing helper), model/index tests on real MongoDB (CI), `/api/health` test.
**Hosting proof-of-concept (gate before any further Phase 1 work):** see DECISIONS-LOG §3 — health, BetterAuth + cookies through the client rewrite, Atlas connectivity, a real transaction on your Atlas cluster, CORS from a separate Next.js origin, cold-start and execution limits. The same POC suite runs on **Vercel and on Railway** (Railway's free plan after GitHub verification is enough for P1–P5; a Hobby subscription is only needed to confirm always-on behaviour). POC code lives on a throw-away `poc/hosting` branch in **each** local repo (server + client stub); you deploy it from your computer and paste P1-P7 results; nothing from it is merged unless it passes. If any critical test fails, I stop and present alternatives.
**Needs from you:** approval of Workflow v2 and the commit-author choice; later, two empty GitHub repos (push from your computer), an Atlas cluster, and a Vercel account (Railway only if you approve a paid plan) — all secrets entered only in dashboards. Your answers to Q8–Q9 (DECISIONS-LOG §6).

## Phase 2 — Authentication & security (S, then C handoff note)
- BetterAuth (MongoDB adapter, additional fields, `jwt` + `bearer`), Google provider config (needs your OAuth client at deploy time; tests mock it), sign-up pre-validation, create/update hooks, disabled `update-user`/`change-email`.
- `verifyToken`, `verifyUser`, `verifyOperator(requireVerified?)`, `verifyAdmin`; `GET/PATCH /api/users/me`; rate limiters; `bootstrap-admin`.
- Spikes from ARCHITECTURE §4.2 **[verify]** (JWT claims/JWKS, rewrite forwarding assumptions documented for the client phase).
**Exit tests:** register/login/token, JWT negative set, role matrix, **escalation tests**, operator-unverified rules, IDOR basics, rate-limit test. All in CI.
**Needs from you:** nothing new (Google credentials come later, at Phase 11).

## Phase 3 — Core backend modules (S)
- `crop` CRUD (+ in-use guard, admin list), `batch` (CRUD, edit/delete rules, status transitions with order updates, **query builder: search/filter/sort/paginate**, operator list), `order` (create with server pricing + rules, my orders, by-tran, retry), `stats` aggregation pipelines (user/operator/admin), `admin` endpoints, image upload proxy (ImgBB mocked in tests).
- `payment` read side (`/payments/my`, `/admin/payments`); gateway write side is Phase 7.
**Exit tests:** every business rule in PROJECT-SPEC §3 has a test; pagination/sort stability; aggregation results match hand-computed fixtures; API-CONTRACT v0.2 frozen for the client.
**Needs from you:** nothing new.

## Phase 4 — Frontend foundation & design system (C)
- Connect **krishihaat-client**. Scaffold Next.js (App Router, TS, Tailwind, shadcn/ui, Motion, Recharts, Sonner, RHF + Zod), tokens (palette, type scale, spacing, radii, status-badge map), primitives (Button, Card, Badge, Skeleton, EmptyState, ConfirmDialog, Toaster), **Navbar** (sticky, active route, hamburger, role dropdown), **Footer** (X logo), Dashboard shell (collapsible sidebar, top bar), typed `apiFetch` + token manager, `authClient`, `middleware.ts`, `AuthGuard`, rewrite config, `not-found.tsx`, `loading.tsx`.
- Contrast check (WCAG AA) on all token pairs, scripted.
**Exit tests:** unit/component tests (token manager, guard doesn't redirect while loading, `next` sanitiser), a11y contrast script, Playwright render at 375/768/1280, `next build`.
**Needs from you:** D-6 imagery decision.

## Phase 5 — Public frontend pages (C)
- `/` (hero + Motion, 6 latest open in-stock cards, How It Works, extra section), `/batches` (grid 3/2/1, Sold Out badge, empty state — controls added in Phase 9), `/batches/[id]` (all fields, progress bar, operator summary, pre-order form with live total, role-specific button states, Not Found), `/about`, `/login`, `/register` (district dropdown, operator farm field, password rules, Google), `/assistant` shell.
**Exit tests:** component + form validation tests; Playwright direct-navigation/reload on every public route against mock API; equal-height card assertions.

## Phase 6 — Three dashboards (C, with S fixes as needed)
- User: overview, orders (status filter, badges, retry), payments. Operator: overview + verification banner, add-batch (blocked until verified), my-batches (edit/delete/status/cancel with confirmations), batch orders. Admin: overview + 1 chart, crops CRUD modal, users (verify/unverify, role filter), batches, transactions (+ total revenue). Profile (updates navbar/top bar live).
**Exit tests:** per-role route-protection tests, **reload-on-private-route stays logged in**, forms, confirmations, empty states, responsive screenshots reviewed.

## Phase 7 — Stripe Checkout integration (S + C)
- S: Stripe Checkout Session creation, `POST /api/orders` wiring, signed raw-body webhook verification, **finalize transaction** (order/amount/currency checks, atomic conditional inventory, refund_pending path, idempotency), expiry/failure handling.
- C: pre-order redirect and payment outcome pages remain future client work; this server integration does not enable the disabled ordering UI.
**Exit tests (mocked Stripe client, CI):** full lifecycle; invalid signature; amount/order mismatch; duplicate event ×N; ordering (failure after success); retry rotation; inventory untouched before webhook settlement.
**Stripe test-mode check:** runs **after Phase 11 deploy** with your test keys and configured webhook; evidence = your pasted results (labelled "externally verified").
**Needs from you (at deploy):** eligible Stripe account test secret and webhook signing secret, stored only in server environment settings.

## Phase 8 — Gemini integration (S + C)
- S: `modules/ai` (catalogue builder, system instruction, structured output, validation of recommended ids, error mapping, limiter). C: `/assistant` chat UI (loading, errors, recommendation cards), links from navbar + user dashboard.
**Exit tests (Gemini mocked):** grounding, hallucinated-id drop, injection case, validation, 429/timeout mapping, no key in client bundle.
**Needs from you (at deploy):** Gemini API key; I confirm current model ID/config from live docs.

## Phase 9 — Four mandatory challenges (S + C)
- C: `/batches` search bar, category/district filters, sort dropdown, Previous/Next + page numbers + totals, all in URL params, page reset on filter change, reload-safe.
- S/C: re-run and extend tests for Challenges 1–4 (combined search+filter+sort+page, boundaries, junk params); **concurrency suite** in CI; role-matrix end-to-end.
**Exit tests:** Challenge-by-challenge evidence table (this is the sign-off record).

## Phase 10 — Complete testing & bug fixing (both)
- Full required checks: TypeScript, ESLint, unit, API integration, auth, authorization, payment lifecycle, concurrency, search/filter/sort, pagination, responsive UI, production build, `npm audit`, secret scans, client-bundle scan.
- Seed script finished and run in CI against a fresh DB; invariant tests (`availableKg = totalKg − paid kg`).
**Exit:** zero failing tests; known-issues list honest and short.

## Phase 11 — Independent deployments (S, C, DB)
- Atlas cluster + DB user + network access; server host (D-2) with env vars; client on Vercel with env vars and rewrite target; Google OAuth redirect/origins; Stripe webhook URL and server keys; `CORS_ORIGINS` + `trustedOrigins`; run seed on production DB only with explicit confirmation; bootstrap admin.
- **I provide a numbered, copy-paste checklist; you perform dashboard actions (I cannot reach these hosts).** Then a scripted live verification you run: health, CORS preflight, login (email + Google), role dashboards, **hard-reload on every route**, batches filters, one Stripe test-mode payment (success + failure + cancel), a sold-out/oversell attempt, AI query.
**Exit:** I mark items verified **only from your pasted results/screenshots**. Never "deployed" without them.

## Phase 12 — Final documentation & submission (both)
- READMEs (project name, purpose, live URL, admin creds, key features, npm packages, AI feature description, env setup, scripts, contract version), final REQUIREMENTS-CHECKLIST with evidence links, Final Report (Master §18), commit counts from `git rev-list --count`, known limitations. Then optional features (D-4) if all mandatory items are ✅.

---

## Planned commit map (real commits only; counts reported from git)

**Server — target ≥ 12 (planned ≈ 20):** 1 `chore: scaffold express ts app with env validation` · 2 `feat(db): connect mongoose and add shared constants` · 3 `feat(db): add user crop batch order payment models and indexes` · 4 `ci: add github actions with mongodb replica set` · 5 `docs: add project spec, api contract, schema, security plan` · 6 `feat(auth): configure betterauth with additional fields and jwt plugin` · 7 `feat(auth): add register validation and role hardening hooks` · 8 `feat(auth): add verifyToken and role middlewares` · 9 `feat(user): add profile endpoints and image upload` · 10 `feat(crop): add crop crud with in-use guard` · 11 `feat(batch): add batch crud and status transitions` · 12 `feat(batch): add server-side search filter sort pagination` · 13 `feat(order): add order creation with server-side pricing` · 14 `feat(stats): add aggregation pipelines for dashboards` · 15 `feat(payment): add Stripe Checkout and signed webhook` · 16 `feat(payment): add atomic inventory finalization and refund pending` · 17 `test(payment): add concurrency and idempotency suites` · 18 `feat(ai): add gemini harvest assistant module` · 19 `chore(seed): add seed and admin bootstrap scripts` · 20 `docs: finalize readme and env example`.

**Client — target ≥ 20 (planned ≈ 28):** scaffold · design tokens · shadcn primitives · navbar/footer · dashboard shell · api client + token manager · auth client + guards · login · register · home hero + motion · home sections · batch card · batches page · batch details · pre-order form · about + 404 + loading · user dashboard · user orders/payments · operator overview · add-batch · my-batches · batch orders · admin overview + chart · admin crops · admin users/batches/transactions · profile · payment result pages · assistant UI · search/filter/sort/pagination UI · tests · docs/README.

Commit messages follow Conventional Commits and carry the required attribution trailer. I will not squash, back-date or pad commits.

---

## Handoff protocol between repos
At the end of each repo segment I update `HANDOFF.md` in that repo: contract version, endpoints added/changed, env vars added, test status, what the other repo must do next, and anything **you** must do (credentials, dashboard clicks). I only touch a repo after it has been explicitly connected in the session.

---

## Risks tracked
| Risk | Mitigation |
|---|---|
| No real MongoDB in this workspace | Phase 1 spike → GitHub Actions replica set; runs only after your manual push, results pasted by you |
| Can't reach Stripe/Gemini/hosts from here | Mocks for CI; real runs by you at Phase 11 with scripted checklist |
| Rewrite-proxy cookie behaviour unverified | Phase 2 spike + Option B fallback |
| Hosting terms/quotas/cold starts | Vercel Hobby academic-use terms unclear → not production-approved; compare via POC; safer candidate Railway Hobby; Render free rejected for production use |
| Free-tier Gemini limits | Friendly 429 handling; per-user limiter; one call per question |
| Scope vs time | Optional features strictly last (Phase 12+) |
