# KrishiHaat — Requirements Checklist (traceability matrix)

Source: `Assignment-10_CAT_0008.docx` (all 14 pages) + Master Project Instructions. **Total 60 marks: Main Part 50, Challenge Part 10.**

> **About marks.** The assignment gives only the two totals (50 and 10) and **no per-section mark breakdown**. I have not invented one. Every row is mandatory; Sections A–K and N–P cover the Main Part (50), Section L (C1-xx … C4-xx) is the Challenge Part (10). Section M (optional) carries no marks and starts only after every mandatory row is ✅ (decision D-4).

**Traceability:** each row runs **Requirement → Implemented in → Test(s) → Status**. *Implemented in* and *Test(s)* are blank in Phase 0 and are filled in the same commit that implements the row (file/module path and test name or CI run link). *Verified by* is the **planned** verification method. A row is ✅ only when both columns are filled and the test has actually passed (or, for live/sandbox items, when you have pasted evidence).

**Status:** ☐ not started · 🟡 in progress · ✅ done and evidenced. ✅ is used for a row only when its evidence level is stated in the Test(s) cell (LOCAL = ran in the build workspace). Anything that depends on a real MongoDB, Atlas, Vercel or another external service is shown as 🟡 and labelled UNVERIFIED until that evidence exists.

**Side:** S server · C client · B both. **Phase:** IMPLEMENTATION-ROADMAP. **Source:** A· assignment section, M§ master instructions.

**Total requirement rows: 200.**


## A. Submission rules & deployment guideline

_From the assignment's “Ensure the following…” and “Deployment Guideline” boxes, plus Master §1–3, §14–15._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| R-01 | ≥ 20 meaningful client commits with descriptive messages | A·Ensure; M§14 | C | 1–12 | `git rev-list --count` in client repo |  |  | ☐ |
| R-02 | ≥ 12 meaningful server commits with descriptive messages | A·Ensure; M§14 | S | 1–12 | `git rev-list --count` in server repo | server git history | `git rev-list --count HEAD` (see HANDOFF.md for current count) | 🟡 |
| R-03 | README.md in each repo: project name, purpose, live URL, admin credentials, key features, npm packages used (and what the AI feature does) | A·Ensure, A·AI | B | 12 | manual review |  |  | ☐ |
| R-04 | Client config keys in `.env.local` (no secrets in code); `.env.example` provided | A·Ensure | C | 4 | secret scan + review |  |  | ☐ |
| R-05 | Server secrets (MongoDB, BetterAuth, JWT, SSLCommerz, Gemini) only in `.env`; Gemini key server-only | A·Ensure | S | 1 | secret scan + client-bundle scan | .gitignore, .env.example, scripts/scan-secrets.sh | scan clean on tree+history (LOCAL-VERIFIED); client-bundle scan N/A yet | 🟡 |
| R-06 | Server follows modular pattern: `modules/crop, batch, order, payment, ai`, each with route, controller, service, Mongoose model | A·Ensure | S | 1–8 | tree review | modules/{user,crop,batch,order,payment} models only | routes/controllers/services pending (Phases 2-8) | 🟡 |
| R-07 | Recruiter-friendly design: pleasing contrast, alignment, spacing; not a clumsy design | A·Ensure | C | 4–6 | design review + contrast script |  |  | ☐ |
| R-08 | Original project — no similarity to module/concept projects; no copying of reference sites | A·Ensure, A·UI; M§13 | B | all | design review (reference sites & demo URL not consulted) |  |  | ☐ |
| R-09 | Production server works with **no CORS / 404 / 504 errors** | A·Deploy | S | 11 | live check (you) |  |  | ☐ |
| R-10 | Live link loads with no errors on landing | A·Deploy | C | 11 | live check (you) |  |  | ☐ |
| R-11 | No error when reloading from **any** route | A·Deploy | C | 5–6,11 | Playwright + live check |  |  | ☐ |
| R-12 | Logged-in user is **not** redirected to Login when reloading any private route | A·Deploy; M§7 | C | 4,6,11 | guard unit test + Playwright + live check |  |  | ☐ |
| R-13 | Production domain in BetterAuth trusted origins **and** server CORS allow-list | A·Deploy; M§15 | S | 11 | live check (you) |  |  | ☐ |
| R-14 | SSLCommerz success/fail/cancel URLs point to the **deployed server**, not localhost | A·Deploy | S | 7,11 | env unit test + live check |  |  | ☐ |
| R-15 | Frontend and backend are completely separate apps in separate GitHub repos with independent `package.json`, deps, config, deployment; no monorepo | M§1–2 | B | 1,4 | repo inspection | separate krishihaat-server repo/package.json | server side only; client not started | 🟡 |
| R-16 | Repos connect only via a documented, secure REST API | M§1.9 | B | all | contract tests |  |  | ☐ |
| R-17 | Shared API contract + spec + checklist maintained; client endpoints kept in sync with server | M§3 | B | all | contract version match in both READMEs |  |  | ☐ |
| R-18 | No feature claimed complete without implementation **and** test; no fake functionality; no invented URLs/keys/results | M§1.11–12, §3 | B | all | evidence rule (PROJECT-SPEC §10) |  |  | ☐ |
| R-19 | Work in the Claude Code web cloud environment; no dependence on user's local machine; explicit instructions for any credential/manual step | M§1.10, §3 | B | all | process |  |  | ☐ |

## B. Data design & database

_From “Logical Data Design & Database Architecture”._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| D-01 | Exactly 5 application collections: users, crops, batches, orders, payments (BetterAuth's session/account/verification/jwks allowed, not counted) | A·Data; M§5 | S | 1 | collection-list test | src/models.ts (5 models) | tests/unit/models.test.ts "collections" (LOCAL-VERIFIED); BetterAuth collections not yet added | 🟡 |
| D-02 | BetterAuth's user collection **is** `users`; extra fields via `additionalFields`; no duplicate user collection | A·Data; M§5 | S | 1–2 | spike + test | docs/BETTERAUTH-SPIKE.md; User model maps `users`; auth.ts user.modelName | Memory adapter honours modelName "users" (LOCAL); Mongo single-collection check: integration test WRITTEN, UNVERIFIED | 🟡 |
| D-03 | `users` fields: _id, name, email, image, role (default user), phone, district (64), address, farmName, isVerified (default false), createdAt | A·Data | S | 1–2 | model/API tests | src/modules/user/user.model.ts + auth additionalFields | LOCAL model tests; Mongo mapping/ObjectId: integration WRITTEN, UNVERIFIED | 🟡 |
| D-04 | `crops` fields: _id, name (unique), category (6-value enum), image, season, description, isActive (default true), createdAt | A·Data | S | 1 | model tests | src/modules/crop/* | LOCAL: models.test.ts; crops.api.test.ts (strict create/update validation, unique name 409). Mongo-dependent parts WRITTEN, UNVERIFIED (tests/integration/catalog.mongo.integration.test.ts; needs CI) | 🟡 |
| D-05 | `batches` fields: _id, cropId, cropName, category, title, description, image, district, harvestDate, totalKg, availableKg, pricePerKg, minOrderKg, deliveryCharge, status (default open), operatorName, operatorEmail, farmName, createdAt | A·Data | S | 1 | model tests | src/modules/batch/* | LOCAL: models.test.ts; batches.api.test.ts (server-owned fields, availableKg=totalKg, all numbers>0). Mongo-dependent parts WRITTEN, UNVERIFIED (tests/integration/catalog.mongo.integration.test.ts; needs CI) | 🟡 |
| D-06 | `orders` fields: _id, batchId, batchTitle, cropName, image, harvestDate, operatorEmail, farmName, buyerName, buyerEmail, buyerPhone, deliveryAddress, deliveryDistrict, quantityKg, pricePerKg, deliveryCharge, totalAmount, status (default pending), paymentStatus (default unpaid), tranId, createdAt | A·Data | S | 1 | model tests | src/modules/order/order.model.ts | unit (LOCAL-VERIFIED); unique tranId: integration (WRITTEN, UNVERIFIED) | 🟡 |
| D-07 | `payments` fields: _id, orderId, batchId, tranId, valId, amount, currency BDT, status (VALID/FAILED/CANCELLED), cardType, buyerEmail, operatorEmail, cropName, createdAt | A·Data | S | 1 | model tests | src/modules/payment/payment.model.ts | unit (LOCAL-VERIFIED); unique {tranId,status}: integration (WRITTEN, UNVERIFIED) | 🟡 |
| D-08 | A Mongoose model for each collection inside its module | A·Data | S | 1 | tree review | src/modules/*/\*.model.ts | tree review + models.test.ts | ✅ |
| D-09 | Relationships: crops→batches (cropId); operator→batches (operatorEmail); batches→orders (batchId); buyer→orders (buyerEmail); orders→payments (orderId, tranId) | A·Data | S | 1,3 | integration tests | cropId, operatorEmail refs | LOCAL: batches.api.test.ts (crop must exist+active; operator fields copied from account). Orders/payments links in later phases | 🟡 |
| D-10 | Indexes and validation for all fields (types, enums, ranges) | M§5 | S | 1 | model tests | all five models | unit validation (LOCAL-VERIFIED); index creation on a real DB WRITTEN, UNVERIFIED | 🟡 |
| D-11 | Batch status rules: open→dispatched (confirmed→dispatched); open→cancelled (confirmed→cancelled + refund_pending); dispatched→delivered (dispatched→delivered); delivered & cancelled final; all else rejected | A·Data | S | 3 | transition-table tests | src/modules/batch/batch.rules.ts; batch.repo.ts setStatus | LOCAL: batches.api.test.ts full 4x3 transition matrix + order effects on fake repo. Real transaction path WRITTEN, UNVERIFIED (integration) | 🟡 |
| D-12 | Workflow steps 1–7 (register → crops → verify → batch → pre-order → payment → fulfilment) work end to end | A·Data | B | 3,7,9 | E2E lifecycle test |  |  | ☐ |
| BR-01 | Only `isVerified` operators create batches, only from `isActive` crops | A·Data | S | 3 | API test | batch.service.ts create; verifyOperator({requireVerified}) | LOCAL: batches.api.test.ts (unverified 403 OPERATOR_NOT_VERIFIED; inactive crop 400 CROP_INACTIVE; unknown INVALID_CROP) | ✅ |
| BR-02 | Order only from `open` batch whose harvestDate has not passed ↳ I-14: open through the whole harvest day, Asia/Dhaka | A·Data | S | 3 | API test | src/modules/order/order.service.ts, order.routes.ts | LOCAL: orders.api.test.ts (open only; harvest day open to 23:59:59 Dhaka, closed 00:00; UTC-vs-Dhaka case; NOT_OPEN/HARVEST_DATE_PASSED) | ✅ |
| BR-03 | quantityKg whole number, ≥ minOrderKg, ≤ availableKg | A·Data | B | 3,5 | unit + API test | src/modules/order/order.service.ts, order.routes.ts | LOCAL: orders.api.test.ts (zero/negative/fractional/string/NaN/huge, min order, above available, sold out). Client form later | 🟡 |
| BR-04 | totalAmount always server-calculated | A·Data | S | 3 | tamper test |  |  | ☐ |
| BR-05 | availableKg decreases only after validated payment; at 0 shows Sold Out and cannot be ordered | A·Data | B | 7 | payment tests | src/modules/order/order.service.ts, order.routes.ts; order.repo.ts finalizeValid | LOCAL: payment.callbacks.test.ts (no deduction at create/init/fail/cancel/forged callback; deduction only after validated payment). Mongo path (order.repo.ts) WRITTEN, UNVERIFIED: tests/integration/orders.mongo.integration.test.ts (needs CI). Sold-out UI later | 🟡 |
| BR-06 | Edit batch only while open; totalKg cannot be < kg sold; delete only if no confirmed orders | A·Data | S | 3 | API test |  |  | ☐ |
| BR-07 | Crop used by any batch cannot be deleted (only deactivated) | A·Data | S | 3 | API test |  |  | ☐ |
| BR-08 | Buyer sees only own orders; operator sees only own batches and their orders | A·Data | S | 3 | IDOR tests | src/modules/order/order.service.ts, order.routes.ts | LOCAL: orders.api.test.ts (buyer own orders only, others 404; operator batch orders owner-only 403; buyer email withheld). Orders list for operator dashboards later | 🟡 |

## C. Layout & page structure

_From “Layout & Page Structure”._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| L-01 | Navbar: KrishiHaat logo + brand name, same style/size on every page | A·Layout | C | 4 | visual test |  |  | ☐ |
| L-02 | Public nav: Home /, Harvest Batches /batches, AI Assistant, About /about | A·Layout | C | 4 | component test |  |  | ☐ |
| L-03 | Logged-out: Login and Register buttons | A·Layout | C | 4 | component test |  |  | ☐ |
| L-04 | Logged-in: avatar → dropdown with name, role badge (User/Operator/Admin), Dashboard link (correct per role), Logout | A·Layout | C | 4 | component test |  |  | ☐ |
| L-05 | Navbar sticky; active route highlighted; hamburger on mobile | A·Layout | C | 4 | Playwright |  |  | ☐ |
| L-06 | Footer: logo + tagline, quick links, crop categories, contact (email, phone, address), copyright year, social links with the **new X logo** | A·Layout; A·UI | C | 4 | component test + visual |  |  | ☐ |
| L-07 | Public pages use main layout (Navbar+page+Footer); dashboards use separate Dashboard Layout (sidebar + top bar) | A·Layout | C | 4 | tree review |  |  | ☐ |
| L-08 | Routes exist and work: / , /batches, /batches/[id], /about, /login, /register | A·Layout; M§7 | C | 5 | Playwright direct nav |  |  | ☐ |
| L-09 | Routes: /payment/success, /payment/fail, /payment/cancel (User) | A·Layout | C | 7 | Playwright |  |  | ☐ |
| L-10 | Routes: /dashboard/user, /user/orders, /user/payments (User) | A·Layout | C | 6 | Playwright |  |  | ☐ |
| L-11 | Routes: /dashboard/operator, /dashboard/operator/add-batch, /dashboard/operator/my-batches, /dashboard/operator/my-batches/[id] (Operator) | A·Layout | C | 6 | Playwright |  |  | ☐ |
| L-12 | Routes: /dashboard/admin, /dashboard/admin/crops, /dashboard/admin/users, /dashboard/admin/batches, /dashboard/admin/transactions (Admin) | A·Layout | C | 6 | Playwright |  |  | ☐ |
| L-13 | Route /dashboard/profile for all logged-in users | A·Layout | C | 6 | Playwright |  |  | ☐ |
| L-14 | Any unknown route → Not Found page | A·Layout | C | 4 | Playwright |  |  | ☐ |
| L-15 | Every dashboard route protected: logged-out → /login; other role's route → own dashboard or Forbidden | A·Layout; M§7 | C | 4,6 | guard tests per role |  |  | ☐ |
| L-16 | Logged-in users opening /login or /register go to their dashboard | A·Layout | C | 5 | test |  |  | ☐ |
| L-17 | Responsive navbar/footer; role-specific navigation; responsive dashboard sidebar | M§7 | C | 4 | Playwright 375/768/1280 |  |  | ☐ |

## D. Authentication & authorization

_From “Authentication System” and Master §6._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| A-01 | BetterAuth + MongoDB adapter; role, phone, district, address, farmName, isVerified as additional fields; role default user, isVerified default false | A·Auth | S | 2 | API test | src/auth/auth.ts, src/auth/mongoDatabase.ts | LOCAL runtime on BetterAuth in-memory adapter: tests/unit/auth.runtime.test.ts. MongoDB adapter: tests/integration/auth.mongo.integration.test.ts WRITTEN, UNVERIFIED (needs CI) | 🟡 |
| A-02 | Register fields: Full Name, Email, Password, Phone, District (64-dropdown), Account Type (User/Operator) | A·Auth | B | 2,5 | form + API test | src/auth/validation.ts (signUpSchema), auth.ts before-hook | LOCAL runtime: auth.runtime.test.ts "sign-up validation" (server side). Register UI pending (Phase 5) | 🟡 |
| A-03 | Operator ⇒ extra required Farm/Group Name field | A·Auth | B | 2,5 | form + API test | validation.ts superRefine (farmName for operator) | LOCAL: auth.runtime.test.ts "rejects an operator without farmName". UI pending | 🟡 |
| A-04 | Admin cannot be chosen; server saves `user` for anything other than user/operator | A·Auth | B | 2 | escalation test | auth.ts databaseHooks.user.create.before + coerceSignUpRole | LOCAL runtime: 4 escalation tests in auth.runtime.test.ts, bootstrapAdmin.test.ts | ✅ |
| A-05 | Password: ≥6 chars, ≥1 uppercase, ≥1 lowercase; errors shown under the field | A·Auth | B | 2,5 | unit + component test | validation.ts passwordSchema (sign-up, change-password) | LOCAL: auth.runtime.test.ts (server). Field-level UI errors pending | 🟡 |
| A-06 | Register: success toast → send to dashboard; error toast on failure (e.g. email exists) | A·Auth | C | 5 | component test |  |  | ☐ |
| A-07 | Login (email/password) with validation and error toast for wrong credentials | A·Auth | C | 5 | component test |  |  | ☐ |
| A-08 | Google login via BetterAuth; Google users get role `user` | A·Auth | B | 2,5,11 | hook test + live check | auth.ts socialProviders.google (only if env pair set) | Google flow NOT tested (needs live Google). Non-email create path forced to role user: LOCAL test | 🟡 |
| A-09 | After login go to the page originally requested, else own dashboard | A·Auth | C | 5 | test (`next` sanitiser) |  |  | ☐ |
| A-10 | New operator can log in; dashboard shows banner “Your account is waiting for admin verification. You can create batches after you are verified.” | A·Auth | C | 6 | component test | verifyOperator; GET /api/users/me exposes isVerified | LOCAL: server half (isVerified false by default, in /me). Banner UI later | 🟡 |
| A-11 | Add Batch page blocked until isVerified is true | A·Auth | B | 3,6 | API + UI test | verifyOperator({requireVerified}) on POST/PATCH /api/batches | LOCAL: batches.api.test.ts + admin.users.test.ts (verify -> create 201 with same token; unverify -> 403). Page blocking UI later | 🟡 |
| A-12 | Roles user/operator/admin implemented | M§6 | B | 2 | role matrix | role in users; middlewares/auth.ts | LOCAL: middlewares.test.ts role matrix. Role UIs pending | 🟡 |
| A-13 | JWT token handling; verifyToken/verifyUser/verifyOperator/verifyAdmin; proper 401 vs 403 | M§6 | S | 2 | role matrix | src/auth/tokenVerifier.ts, src/middlewares/auth.ts | LOCAL: tokenVerifier.test.ts (10 jose tests), middlewares.test.ts (role matrix, 401 vs 403, DB-read role). Mongo-adapter path UNVERIFIED | ✅ |
| A-14 | Ownership enforced from authenticated identity, never an email in the request | M§6; A·Ch2 | S | 2–3 | IDOR tests | req.user from verified token; users.routes uses req.account.email | LOCAL: users.me.test.ts ("only ever edits the caller"). Batch/order ownership pending (Phases 3-6) | 🟡 |
| A-15 | Exact BetterAuth/JWT architecture resolved; no duplicate auth systems | M§6 | B | 2 | spikes + ARCHITECTURE §4 | Option A: BetterAuth + /token JWT + jose verify; no second auth system | LOCAL runtime OK on memory adapter. Client rewrite/cookies, Mongo adapter, Vercel hosting: UNVERIFIED (POC + CI) | 🟡 |

## E. Home page

_From “Home Page Requirements”._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| H-01 | Hero: headline about buying harvest from the farm, subtitle, buttons **Browse Harvests** (/batches) and **Sell Your Harvest** (/register) | A·Home | C | 5 | component test |  |  | ☐ |
| H-02 | Motion (framer-motion) on the banner and batch cards (entrance / scroll-reveal / hover) | A·Home | C | 5 | review + test |  |  | ☐ |
| H-03 | Dynamic section: 6 latest batches with status open and availableKg > 0 | A·Home | B | 3,5 | API + component test |  |  | ☐ |
| H-04 | Each card shows: image, title, crop name, district, harvest date, price/kg, available kg, farm name, **View Details** button | A·Home | C | 5 | component test |  |  | ☐ |
| H-05 | All cards equal height and width | A·Home; A·UI | C | 5 | Playwright size assertion |  |  | ☐ |
| H-06 | Extra section 1: How KrishiHaat Works — 4 steps (Choose a Harvest → Pre-order in kg → Pay Securely → Get It Delivered After Harvest) | A·Home | C | 5 | component test |  |  | ☐ |
| H-07 | Extra section 2: own themed design (static data allowed), professional | A·Home | C | 5 | design review |  |  | ☐ |

## F. Harvest Batches, Batch Details & Pre-Order

_From “Harvest Batches, Batch Details & Pre-Order”._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| B-01 | /batches: all `open` batches in responsive grid — 3 cols desktop, 2 tablet, 1 mobile — using the same card as Home | A·Batches | C | 5 | Playwright |  |  | ☐ |
| B-02 | availableKg = 0 ⇒ **Sold Out** badge and disabled order button | A·Batches | C | 5 | component test |  |  | ☐ |
| B-03 | Friendly empty state when nothing matches | A·Batches | C | 5 | component test |  |  | ☐ |
| B-04 | Details page shows: large image, title, crop name & category, description, district, harvest date, price/kg, min order, delivery charge, **available kg of total kg** (progress bar), operator summary (farm name, operator name, district) | A·Batches | C | 5 | component test |  |  | ☐ |
| B-05 | Non-existent batch ⇒ Not Found page | A·Batches | B | 3,5 | API + Playwright |  |  | ☐ |
| B-06 | **Pre-order Now** button: logged-out → /login and back after login | A·Batches | C | 5 | test |  |  | ☐ |
| B-07 | Operator/Admin: button hidden or disabled with note “Only buyers can place orders.” | A·Batches | C | 5 | component test |  |  | ☐ |
| B-08 | Sold out / not open / harvest date passed ⇒ button disabled with the reason ↳ server-computed `canOrder` (I-14) | A·Batches | B | 3,5 | API+component test |  |  | ☐ |
| B-09 | Order form: Name & Email read-only; Phone; Delivery District; Delivery Address; Quantity (kg) | A·Batches | C | 5 | component test |  |  | ☐ |
| B-10 | Live price summary: kg × price/kg + delivery = total | A·Batches | C | 5 | unit test |  |  | ☐ |
| B-11 | Quantity validated on client **and** server (whole number, ≥ min, ≤ available) | A·Batches | B | 3,5 | unit + API test |  |  | ☐ |
| B-12 | Submit ⇒ server recalculates total, creates order pending/unpaid with unique tranId, starts SSLCommerz payment | A·Batches; A·Pay | S | 3,7 | API test | src/modules/order/order.service.ts, order.routes.ts | LOCAL: server half only (server recalculates total, pending/unpaid, unique tranId, starts payment; mocked gateway). Client form later | 🟡 |

## G. Dashboards

_From “Dashboard Layout”, User/Operator/Admin dashboards and Profile._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| DL-01 | One responsive Dashboard Layout: collapsible sidebar; top bar with user photo, name, role; link back to Home | A·Dash | C | 4 | Playwright |  |  | ☐ |
| DL-02 | Sidebar menu changes by role | A·Dash | C | 4,6 | component test |  |  | ☐ |
| DL-03 | Operator & Admin overview numbers from **MongoDB aggregation** ($match, $group, $sum) | A·Dash; M§8 | S | 3 | fixture-based pipeline tests |  |  | ☐ |
| U-01 | /dashboard/user: stat cards Total Orders, Active Orders (confirmed+dispatched), Total Kg Purchased, Total Spent (BDT) | A·Dash | B | 3,6 | API + component test |  |  | ☐ |
| U-02 | /dashboard/user/orders: table (cards on mobile): image, title, farm, kg, total, harvest date, order-status badge, payment badge (Unpaid/Paid/Refund Pending), distinct colour per status | A·Dash | C | 6 | component test | src/modules/order/order.service.ts, order.routes.ts GET /api/orders/my | LOCAL: server half (own orders, status filter, pagination). UI later | 🟡 |
| U-03 | Orders status filter: All/Confirmed/Dispatched/Delivered/Cancelled/Failed | A·Dash | B | 3,6 | API + UI test |  |  | ☐ |
| U-04 | /dashboard/user/payments: batch/crop, amount, transaction ID, method, status (VALID/FAILED/CANCELLED), date | A·Dash | B | 3,6 | API + UI test | src/modules/order/order.service.ts, order.routes.ts GET /api/payments/my | LOCAL: server half (own payments incl. failed/cancelled). UI later | 🟡 |
| O-01 | /dashboard/operator: verification banner if unverified | A·Dash | C | 6 | component test |  |  | ☐ |
| O-02 | Operator stat cards via aggregation: Total Batches, Open Batches, Total Kg Sold, Total Revenue (BDT = sum of VALID payments; I-11) | A·Dash | B | 3,6 | pipeline test |  |  | ☐ |
| O-03 | /add-batch (verified only): validated form — Crop (active crops dropdown), Title, Description, Image, District, Harvest Date (future), Total Kg, Price/kg, Min Order, Delivery Charge; all numbers positive | A·Dash | B | 3,6 | form + API test |  |  | ☐ |
| O-04 | Operator name/email/farm name from session (read-only); saved open with availableKg = totalKg; success toast | A·Dash | B | 3,6 | API test |  |  | ☐ |
| O-05 | /my-batches table: image, title, crop, harvest date, sold/total kg, price/kg, status badge | A·Dash | C | 6 | component test |  |  | ☐ |
| O-06 | Edit (only while open) with pre-filled form; totalKg cannot go below sold | A·Dash | B | 3,6 | API + UI test |  |  | ☐ |
| O-07 | Delete only with no confirmed orders, confirmation modal | A·Dash | B | 3,6 | API + UI test |  |  | ☐ |
| O-08 | Status buttons per rules: Mark Dispatched (open), Mark Delivered (dispatched), Cancel Batch (open; modal warns paid orders become Refund Pending) | A·Dash | B | 3,6 | API + UI test |  |  | ☐ |
| O-09 | View Orders ⇒ /my-batches/[id]: buyer name, phone, delivery district & address, kg, amount, order status, payment status; summary: total orders, kg sold, kg left, revenue | A·Dash | B | 3,6 | API + UI test | src/modules/order/order.service.ts, order.routes.ts GET /api/batches/:id/orders | LOCAL (fake): orders list + summary (paid-only) + owner 403. Mongo aggregation WRITTEN, UNVERIFIED. UI later | 🟡 |
| AD-01 | /dashboard/admin stat cards via aggregation: Total Users (**all accounts** + user/operator/admin breakdown; I-11b), Total Operators (+ pending verification), Total Batches, Total Revenue (BDT = sum of VALID payments; I-11) | A·Dash | B | 3,6 | pipeline test |  |  | ☐ |
| AD-02 | One chart from an aggregation (Recharts): revenue by category or orders per month | A·Dash | B | 3,6 | pipeline + render test |  |  | ☐ |
| AD-03 | /admin/crops: table (image, name, category, season, status); Add/Edit (modal/page); Activate/Deactivate; Delete only if unused else error toast | A·Dash | B | 3,6 | API + UI test |  |  | ☐ |
| AD-04 | /admin/users: table (photo, name, email, role, district, joined, operator verification); role filter; Verify/Unverify operator | A·Dash | B | 3,6 | API + UI test | src/modules/user/admin.routes.ts (server half) | LOCAL: admin.users.test.ts (list+role filter+search+pagination, details, verify/unverify, 401/403/404/409/400). Mongo repository path WRITTEN, UNVERIFIED (tests/integration/admin.users.mongo.integration.test.ts; needs CI). Table UI in Phase 9 | 🟡 |
| AD-05 | /admin/batches: read-only table (operator, crop, harvest date, sold/total, status) + status filter | A·Dash | B | 3,6 | API + UI test |  |  | ☐ |
| AD-06 | /admin/transactions: table (tranId, buyer, operator, crop, amount, method, status, date) + status filter + total valid revenue above | A·Dash | B | 3,6 | API + UI test |  |  | ☐ |
| P-01 | /dashboard/profile: view and update Name, Photo, Phone, District, Address (+ Farm Name for operators); Email & Role read-only | A·Dash | B | 2,6 | API + UI test | GET/PATCH /api/users/me (field whitelist) | LOCAL: users.me.test.ts (server). Profile page pending (Phase 6) | 🟡 |
| P-02 | After saving, new name/photo appear in navbar and top bar without logout | A·Dash | C | 6 | component test |  |  | ☐ |

## H. SSLCommerz payment (sandbox)

_From “SSLCommerz Payment Integration” and Master §9._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| PAY-01 | Protected API (POST /api/orders) creates order and starts payment | A·Pay | S | 7 | API test | src/modules/order/order.service.ts, order.routes.ts POST /api/orders | LOCAL: orders.api.test.ts (buyers only; 401/403 matrix; 201 with gatewayUrl). gateway = MOCKED HTTP; real SSLCommerz sandbox run PENDING (you) | 🟡 |
| PAY-02 | Server checks order rules, computes totalAmount, saves pending/unpaid with unique tranId | A·Pay | S | 3,7 | API test | src/modules/order/order.service.ts, order.routes.ts | LOCAL: orders.api.test.ts (server total in integer paisa, strict body rejects price/total/status/owner/tranId, pending/unpaid, unique tranId) | 🟡 |
| PAY-03 | Calls SSLCommerz init with total_amount, currency BDT, tran_id, buyer details, success/fail/cancel URLs on the server | A·Pay | S | 7 | mock + sandbox | src/modules/payment/sslcommerz.client.ts | MOCKED: sslcommerz.client.test.ts (documented v4 form, BDT, limits, callback URLs from SERVER_PUBLIC_URL). gateway = MOCKED HTTP; real SSLCommerz sandbox run PENDING (you) | 🟡 |
| PAY-04 | Server returns GatewayPageURL; client redirects buyer | A·Pay | B | 7 | component + sandbox | sslcommerz.client.ts isTrustedGatewayUrl; order.routes.ts | MOCKED: only https *.sslcommerz.com GatewayPageURL accepted. gateway = MOCKED HTTP; real SSLCommerz sandbox run PENDING (you). Client redirect later | 🟡 |
| PAY-05 | Success callback: **validate** via Validation API with val_id; check amount and tran_id match the order | A·Pay | S | 7 | mock tests | src/modules/payment/payment.service.ts, payment.routes.ts, payment.logic.ts | MOCKED: payment.logic.test.ts + payment.callbacks.test.ts (status, tran_id, val_id, currency, amount in paisa, forged body, Validation API down). gateway = MOCKED HTTP; real SSLCommerz sandbox run PENDING (you) | 🟡 |
| PAY-06 | If VALID: order confirmed/paid, VALID payment saved, availableKg decreased by quantityKg, redirect to client /payment/success | A·Pay | S | 7 | mock + sandbox | src/modules/payment/payment.service.ts, payment.routes.ts, payment.logic.ts; order.repo.ts | MOCKED+LOCAL: payment.callbacks.test.ts (confirmed/paid, VALID row, stock -qty once, 303 to client success). Mongo path (order.repo.ts) WRITTEN, UNVERIFIED: tests/integration/orders.mongo.integration.test.ts (needs CI); gateway = MOCKED HTTP; real SSLCommerz sandbox run PENDING (you) | 🟡 |
| PAY-07 | Fail/Cancel: order failed; FAILED/CANCELLED payment saved; redirect to /payment/fail or /payment/cancel | A·Pay | S | 7 | mock + sandbox | src/modules/payment/payment.service.ts, payment.routes.ts, payment.logic.ts | MOCKED+LOCAL: payment.callbacks.test.ts (fail/cancel -> failed + FAILED/CANCELLED row, 303s, late fail cannot downgrade paid). Mongo path (order.repo.ts) WRITTEN, UNVERIFIED: tests/integration/orders.mongo.integration.test.ts (needs CI) | 🟡 |
| PAY-08 | /payment/success shows batch, kg, amount, tranId + button to My Orders | A·Pay | C | 7 | component test |  |  | ☐ |
| PAY-09 | /payment/fail and /cancel: clear “nothing was charged” + button back to batch | A·Pay | C | 7 | component test |  |  | ☐ |
| PAY-10 | Tested with sandbox test cards / mobile-banking numbers; client amount never trusted | A·Pay | B | 11 | **real sandbox run (you)** |  |  | ☐ |
| PAY-11 | Unique transaction ID per attempt | M§9 | S | 7 | unit test | payment.logic.ts generateTranId; unique indexes | LOCAL: payment.logic.test.ts (5000 unique ids, 30-char limit). Unique index WRITTEN, UNVERIFIED (integration) | 🟡 |
| PAY-12 | Duplicate-callback protection and idempotency | M§9 | S | 7,9 | replay tests | src/modules/payment/payment.service.ts, payment.routes.ts, payment.logic.ts; order.repo.ts | LOCAL (fake): 6 duplicate callbacks / IPN+browser -> one row, one decrement, gateway asked once. Real parallel duplicates (20x): WRITTEN, UNVERIFIED (integration) | 🟡 |
| PAY-13 | Never trust frontend success; never reduce availableKg before validated payment | M§9 | B | 7 | tests | src/modules/payment/payment.service.ts, payment.routes.ts, payment.logic.ts | LOCAL: payment.callbacks.test.ts (forged form/query/JSON, forged IPN, tran_id mismatch, amount/currency mismatch never confirm; no deduction before validation) | ✅ |
| PAY-14 | Payment retries and concurrent requests handled safely ↳ I-4: retry on same order, new unique tranId per attempt | M§9 | S | 7,9 | retry + concurrency tests | src/modules/order/order.service.ts, order.routes.ts retry; order.repo.ts rotateTranId | LOCAL (fake): orders.api.test.ts + payment.callbacks.test.ts (same order, new tranId, history kept, late old-attempt payment honoured once, double payment recorded not double-deducted). Concurrent retries (conditional update): WRITTEN, UNVERIFIED | 🟡 |
| PAY-15 | Payment records for every transaction (valid, failed, cancelled) | A·Data | S | 7 | tests | order.repo.ts recordNegative/finalizeValid; payment.model.ts | LOCAL (fake): VALID/FAILED/CANCELLED rows incl. retries; GET /api/payments/my. Mongo unique {tranId,status}: WRITTEN, UNVERIFIED | 🟡 |

## I. Google Gemini AI

_From “AI Integration (Must)” and Master §11._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| AI-01 | At least one useful AI feature; Harvest Assistant recommends **real** available batches, answers crop questions, understands quantity needs, helps find products by district & season | A·AI; M§11 | B | 8 | tests with mocked Gemini + live check |  |  | ☐ |
| AI-02 | Server-side only: key in server `.env`; client calls own API (POST /api/ai/…), never Gemini; code in `modules/ai` | A·AI | S | 8 | bundle scan |  |  | ☐ |
| AI-03 | Clear system instruction (friendly farm-produce assistant, on-topic) | A·AI | S | 8 | prompt test |  |  | ☐ |
| AI-04 | Real data: relevant MongoDB data (open batches, crops) sent with the prompt | A·AI | S | 8 | prompt test |  |  | ☐ |
| AI-05 | UI: clean interface, loading state, friendly error if request fails or free-tier limit reached | A·AI | C | 8 | component test |  |  | ☐ |
| AI-06 | Reachable from navbar or right dashboard; README explains the feature ↳ I-8: page public; public chat general-only; buyer data owner-only | A·AI | C | 8,12 | review |  |  | ☐ |
| AI-07 | Input validation, rate-limit handling, error handling | M§11 | S | 8 | tests |  |  | ☐ |

## J. Additional requirements

_From “Additional Requirements”._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| AR-01 | Custom loading state/skeleton (loading.tsx or spinner) on public pages and dashboard routes | A·Addl | C | 4–6 | review |  |  | ☐ |
| AR-02 | Custom 404 (not-found.tsx) with farm-themed illustration and **Back to Home** button | A·Addl | C | 4 | Playwright |  |  | ☐ |
| AR-03 | Toasts (sonner) for register, login, logout, every create/update/delete, status changes, payments, errors; **no browser alerts** | A·Addl | C | 5–7 | lint rule (`no-alert`) + review |  |  | ☐ |
| AR-04 | Friendly empty states where there is no data | A·Addl | C | 5–6 | component tests |  |  | ☐ |
| AR-05 | Confirmation modal before deleting or cancelling anything | A·Addl | C | 6 | component tests |  |  | ☐ |
| AR-06 | Seed data: ≥ 8 crops, ≥ 2 verified operators, 10+ batches (some sold out, dispatched or delivered), a few paid orders — live site looks complete | A·Addl; M§12 | S | 10–11 | seed test + live check |  |  | ☐ |
| AR-07 | Dev seed scripts; no fabricated production payments; secure test-account setup instructions (admin, operator, buyer) | M§12 | S | 10,12 | review |  |  | ☐ |

## K. UI design requirements

_From “UI Design Requirements” and Master §13._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| UI-01 | Consistent main-heading style (font, size, colour) across sections | A·UI | C | 4–6 | token review |  |  | ☐ |
| UI-02 | Balanced paragraph spacing, readable text | A·UI | C | 4–6 | review |  |  | ☐ |
| UI-03 | Uniform image sizes and spacing; grid with equal image sizes | A·UI | C | 4–6 | Playwright |  |  | ☐ |
| UI-04 | Same button style as home across the site | A·UI | C | 4 | component library |  |  | ☐ |
| UI-05 | Good spacing and alignment | A·UI | C | 4–6 | review |  |  | ☐ |
| UI-06 | Navbar logo/heading identical to home | A·UI | C | 4 | visual |  |  | ☐ |
| UI-07 | All cards equal height and width (especially batches) | A·UI | C | 5 | Playwright |  |  | ☐ |
| UI-08 | New X logo (not the Twitter bird) | A·UI | C | 4 | review |  |  | ☐ |
| UI-09 | Responsive for mobile, tablet, desktop | A·UI | C | 4–6 | Playwright 375/768/1280 |  |  | ☐ |
| UI-10 | Palette: forest green, warm cream, muted olive, subtle orange accents; editorial typography; high-quality crop imagery; accessible contrast; meaningful Framer Motion | M§13 | C | 4–5 | contrast script + review |  |  | ☐ |
| UI-11 | Original identity; no copying of Chaldal / Khaas Food / others; avoid generic template dashboards | M§13 | C | 4–6 | review |  |  | ☐ |
| DU-01 | Dashboard: responsive on mobile & tablet; consistent colour theme; full-width | A·UI | C | 4,6 | Playwright |  |  | ☐ |
| DU-02 | Stats cards + one chart (admin overview); user profile section | A·UI | C | 6 | component test |  |  | ☐ |
| DU-03 | Status badges use consistent colours across all dashboards | A·UI | C | 4,6 | shared map unit test |  |  | ☐ |

## L. Challenge Part (10 marks) — all four mandatory

_From “Challenge Part”._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| C1-01 | Search bar on /batches by batch title **or** crop name | A·Ch1 | B | 3,9 | API + UI test | batch.query.ts (escaped $regex on title|cropName) | LOCAL-RUNTIME (mingo stand-in, not MongoDB): batch.query.test.ts, batches.api.test.ts. Real MongoDB: WRITTEN, UNVERIFIED. UI in Phase 9 | 🟡 |
| C1-02 | Filters: crop category and district | A·Ch1 | B | 3,9 | API + UI test | batch.query.ts category/district filters | LOCAL-RUNTIME (mingo): batch.query.test.ts; batches.api.test.ts (+ enum validation 400). Real MongoDB WRITTEN, UNVERIFIED. UI Phase 9 | 🟡 |
| C1-03 | Sort dropdown: Price Low→High, Price High→Low, Harvest Date Soonest ↳ I-15 approved: upcoming first, expired-but-open last | A·Ch1 | B | 3,9 | API + UI test | batch.query.ts sort stage (_expired flag, _id tiebreak) | LOCAL-RUNTIME (mingo): price asc/desc, harvest-asc expired-last at Dhaka boundary, page stability. Real MongoDB WRITTEN, UNVERIFIED. UI Phase 9 | 🟡 |
| C1-04 | Everything executed on the server with MongoDB queries (no client `.filter()`) | A·Ch1 | S | 3,9 | code review + test | GET /api/batches builds filter+aggregation; no client filtering | Server side complete (code review + tests above); client half in Phase 9 | 🟡 |
| C1-05 | Filters kept in URL search params (useSearchParams + router.push); reload preserves results | A·Ch1 | C | 9 | Playwright reload test |  |  | ☐ |
| C1-06 | API: `GET /api/batches?search=mango&category=Fruit&district=Rajshahi&sort=price-asc`; query built in batch service | A·Ch1 | S | 3,9 | API test | src/modules/batch/batch.routes.ts GET /api/batches | LOCAL (HTTP layer, fake repo + mingo stand-in): batches.api.test.ts combined search+category+district+sort+page; bad/array/duplicate params 400 ; real MongoDB WRITTEN, UNVERIFIED | 🟡 |
| C2-01 | Client obtains JWT after login and sends `Authorization: Bearer <token>` on every protected request | A·Ch2 | C | 4,9 | test |  |  | ☐ |
| C2-02 | `verifyToken`: verifies token, puts email on req.user; none/invalid ⇒ 401 | A·Ch2 | S | 2,9 | negative-token tests | src/middlewares/auth.ts verifyToken | LOCAL: middlewares.test.ts, tokenVerifier.test.ts | ✅ |
| C2-03 | `verifyUser`, `verifyOperator`, `verifyAdmin`: look up user by req.user.email, check role; mismatch ⇒ 403 | A·Ch2 | S | 2,9 | role matrix | src/middlewares/auth.ts verifyUser/Operator/Admin | LOCAL: middlewares.test.ts role matrix (5 probes x 5 actors) | ✅ |
| C2-04 | Creating/changing a batch also needs a **verified** operator ↳ I-2: enforced on create + update (PATCH); delete/status/orders need operator role only | A·Ch2 | S | 2–3,9 | API test | verifyOperator({requireVerified}) on POST/PATCH /api/batches | LOCAL: batches.api.test.ts (create/edit need verified; delete/status/own-list do not — I-2). Orders in Phase 5 | 🟡 |
| C2-05 | Data filtered by req.user.email from token, never URL/body email | A·Ch2 | S | 2–3,9 | IDOR tests | owner from req.account; list scope from token; ownership 403 | LOCAL: batches.api.test.ts (body email rejected; ?operatorEmail ignored; non-owner 403). Orders/payments IDOR in later phases | 🟡 |
| C2-06 | Middleware assignment matches the assignment's API table exactly (user / operator / admin / public groups) | A·Ch2 | S | 2–3,9 | role matrix vs API-CONTRACT §2 | routers in crop/batch/user modules | LOCAL: crops.api.test.ts + batches.api.test.ts role matrices for crop/batch routes. Orders/stats/admin routes not built yet | 🟡 |
| C3-01 | 9 batches per page | A·Ch3 | B | 3,9 | API + UI test | PAGINATION default 9 | LOCAL: batches.api.test.ts (default limit 9). UI in Phase 9 | 🟡 |
| C3-02 | Previous/Next buttons and page numbers | A·Ch3 | C | 9 | component test |  |  | ☐ |
| C3-03 | Backend reads page & limit, uses skip/limit, returns batches + total + page + totalPages | A·Ch3 | S | 3,9 | API test | batch.query.ts $skip/$limit; paginated response | LOCAL (HTTP layer, fake repo + mingo stand-in): batches.api.test.ts (batches,total,page,limit,totalPages; limit clamped to 50; page<1 400) ; real MongoDB WRITTEN, UNVERIFIED | 🟡 |
| C3-04 | Total count and total pages displayed | A·Ch3 | C | 9 | component test |  |  | ☐ |
| C3-05 | Pagination correct with search/filter/sort; resets to page 1 when they change | A·Ch3 | B | 9 | Playwright + API |  |  | ☐ |
| C4-01 | Atomic conditional update `findOneAndUpdate({_id, status:'open', availableKg:{$gte:qty}}, {$inc:{availableKg:-qty}})` after validation | A·Ch4 | S | 7,9 | code + concurrency test | order.repo.ts finalizeValid | Static guard LOCAL (inventory.guard.test.ts: conditional filter + $inc). Execution on real MongoDB WRITTEN, UNVERIFIED | 🟡 |
| C4-02 | If update returns null: order cancelled + paymentStatus refund_pending; VALID payment record kept; redirect to success page with “sold out, refund pending” message | A·Ch4 | B | 7,9 | test + component | order.repo.ts finalizeValid; order.view.ts | LOCAL (fake): refund_pending + INVENTORY_UNAVAILABLE + VALID row kept + by-tran truth. Real MongoDB WRITTEN, UNVERIFIED. Client message later | 🟡 |
| C4-03 | availableKg never below 0 under simultaneous payments for the last kg — concurrent callbacks tested | A·Ch4; M§10 | S | 9 | CI concurrency suite | tests/integration/orders.mongo.integration.test.ts | WRITTEN, UNVERIFIED: 12 parallel buyers for 30 kg, 20 parallel duplicates, cancel-vs-pay race; passes only when CI shows them executed | 🟡 |
| C4-04 | No read-subtract-save inventory code anywhere | A·Ch4 | S | 7,9 | static assertion | tests/unit/inventory.guard.test.ts | LOCAL: static assertion — only order.repo.ts decrements availableKg, conditionally; no read-modify-write anywhere | ✅ |

## M. Optional requirements (no marks; Master §16 — only after all mandatory ✅)

_Order proposed in D-4._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| OP-01 | Rating & review after delivery (1–5 + comment); farm average rating on batch cards — stored embedded in orders (no 6th collection) | A·Opt; M§16 | B | 12+ | tests |  |  | ☐ |
| OP-02 | Second Gemini AI feature (e.g. batch description writer) | A·Opt; M§16 | B | 12+ | tests |  |  | ☐ |
| OP-03 | Downloadable PDF invoice for paid orders | A·Opt; M§16 | B | 12+ | tests |  |  | ☐ |
| OP-04 | Bangla/English toggle on main public pages | A·Opt; M§16 | C | 12+ | tests |  |  | ☐ |
| OP-05 | Dark/light mode (public site + dashboard) | A·Opt; M§16 | C | 12+ | tests |  |  | ☐ |

## N. Tech stack

_From “Tech Stack” and Master §2._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| T-01 | Client: Next.js App Router, React, TypeScript, Tailwind, shadcn/ui, Framer Motion, Recharts, Lucide, Sonner, React Hook Form, Zod | A·Stack; M§2 | C | 4 | package.json review |  |  | ☐ |
| T-02 | Server: Node, Express (modular), TypeScript, MongoDB Atlas + Mongoose, BetterAuth (Mongo adapter), JWT, Gemini, SSLCommerz sandbox | A·Stack; M§2 | S | 1 | package.json review | Express 5, TS, Mongoose, BetterAuth, jose, zod | Gemini/SSLCommerz pending | 🟡 |
| T-03 | Backend responsibilities: auth, models, business logic, REST, crops, batches, orders, payments, AI, analytics, search/filter/sort/pagination, inventory, security & validation | M§2 | S | 1–9 | module review |  |  | ☐ |
| T-04 | Client responsibilities: public pages, auth UI, 3 dashboards, profile, payment pages, assistant UI, API communication, responsive UI | M§2 | C | 4–9 | route review |  |  | ☐ |
| T-05 | Both repos independently installable, testable, deployable | M§2 | B | 1,4,11 | fresh-clone CI |  |  | ☐ |

## O. “What to submit”

_From “What to Submit”._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| SUB-01 | Admin email + password (working on live site) | A·Submit | B | 11–12 | live login (you) |  |  | ☐ |
| SUB-02 | Verified operator email + password | A·Submit | B | 11–12 | live login (you) |  |  | ☐ |
| SUB-03 | User email + password | A·Submit | B | 11–12 | live login (you) |  |  | ☐ |
| SUB-04 | Live site link | A·Submit | C | 11 | live check (you) |  |  | ☐ |
| SUB-05 | GitHub repository (Server) and (Client) | A·Submit | B | 1,12 | URLs |  |  | ☐ |
| SUB-06 | Seed data covers every flow: open, sold out, dispatched, delivered batches and paid orders — examiner can check everything quickly | A·Submit | S | 10–11 | live check (you) |  |  | ☐ |

## P. Master-instruction process & delivery requirements

_From Master §4, §15, §17, §18._

| ID | Requirement | Source | Side | Phase | Verified by (planned) | Implemented in | Test(s) | Status |
|---|---|---|---|---|---|---|---|---|
| M-01 | Phase 0 audit: read 14 pages, extract every requirement, checklist, FE/BE split, entities, API contract, security, roadmap, conflicts, repo inspection; 7 docs produced; **STOP for approval** | M§4 | B | 0 | this document set |  |  | ☐ |
| M-02 | Strict phase-by-phase execution; no next phase before tests pass and you approve | M§17 | B | all | process |  |  | ☐ |
| M-03 | Required checks pass: TypeScript, ESLint, unit, API integration, authentication, authorization, payment lifecycle, inventory concurrency, search/filter/sort, pagination, responsive UI, production build | M§15 | B | 10 | CI logs |  |  | ☐ |
| M-04 | Independent deployments: Vercel (client), server host (**not final**; Vercel POC candidate, Railway Hobby only as a candidate if you explicitly approve a paid plan; $0 Vercel POC first; D-2), Atlas (DB); prod env vars, trusted origins, CORS, SSLCommerz callback URLs, API base URL, HTTPS | M§15 | B | 11 | live checklist (you) |  |  | ☐ |
| M-05 | Never claim deployment succeeded without verifying the live app | M§15 | B | 11 | evidence rule |  |  | ☐ |
| M-06 | Final report: requirement-by-requirement checklist, repo URLs, deployment URLs, admin/operator/buyer credential setup, test results, payment sandbox results, overselling results, commit counts, known limitations | M§18 | B | 12 | final report |  |  | ☐ |

---

## Coverage self-audit
Every bullet in the assignment's sections (*Ensure the Following*, *Deployment Guideline*, *Logical Data Design* incl. Business Rules and Batch Status Rules, *Layout & Page Structure*, *Authentication*, *Home*, *Batches/Details/Pre-Order*, *Dashboard Layout* incl. User/Operator/Admin/Profile, *SSLCommerz*, *AI Integration*, *Additional Requirements*, *UI Design*, *Challenges 1–4*, *Optional*, *Tech Stack*, *What to Submit*) maps to at least one row. Master-only requirements (testing list, deployment configuration, seed accounts, final report, process rules) are in Section P and rows tagged `M§`.

**Not verifiable by me:** the assignment's linked explanation video (Google Drive) — blocked by this workspace's network. If it contains requirements beyond the document, tell me and I will add rows.

