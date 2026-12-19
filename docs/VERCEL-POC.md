# Vercel hosting proof-of-concept — instructions and test checklist

**Status: PREPARED, NOT RUN.** Nothing here proves Vercel compatibility. I will record a test as passed only from the output **you** paste. Vercel Hobby academic eligibility is also unconfirmed (see DECISIONS-LOG §3.6).

The code is on the throw-away branch **`poc/hosting`** (never merged to `main`): a Vercel serverless entry (`api/index.ts`, `vercel.json`), POC-only routes (`src/poc/pocRouter.ts`, enabled only if `POC_ENABLED=true`) and a static test page (`poc-static-client/`) that acts as the *separate origin* standing in for the future Next.js client. The static page uses a `vercel.json` rewrite for `/api/auth/*`; this approximates, but is not identical to, a Next.js rewrite, so **P2 must be repeated with the real client in Phase 11**.

Never paste secrets (connection string, BETTER_AUTH_SECRET) into chat. Values go only into Vercel/Atlas dashboards.

## 0. Prerequisites (your side)
1. The server ZIP pushed to your own empty GitHub repo (GITHUB-SETUP.md), including the `poc/hosting` branch: `git push -u origin --all`.
2. A free MongoDB Atlas cluster (M0 is fine) with: a **dedicated database user** (password only in Atlas/Vercel), and Network Access allowing `0.0.0.0/0` (Vercel functions have no fixed IPs; use a throw-away database name `krishihaat_poc`).
3. A Vercel account (Hobby). Do not upgrade or add a card.

## 1. Deploy the server project (Project A)
1. Vercel dashboard -> **Add New... -> Project** -> import the server repo. (Wording may differ; follow your screen.)
2. Make the **`poc/hosting`** branch the one that deploys to production: Project **Settings -> Environments/Git -> Production Branch = `poc/hosting`**. If you cannot, deploy from a checkout of that branch with the Vercel CLI on your computer instead.
3. Framework preset: **Other**. Root directory: repository root. Leave build command empty.
4. **Settings -> Environment Variables** (Production). `<server>` = Project A's production domain, `<poc-client>` = Project B's (step 2 gives it; deploy once, copy the domains, set the variables, then **redeploy**):

| Name | Value |
|---|---|
| NODE_ENV | production |
| SERVER_PUBLIC_URL | https://`<server>` |
| CLIENT_URL | https://`<poc-client>` |
| CORS_ORIGINS | https://`<poc-client>` |
| BETTER_AUTH_URL | https://`<poc-client>` (auth is served through the client's rewrite, so cookies are first-party) |
| MONGODB_URI | your Atlas connection string |
| MONGODB_DB | krishihaat_poc |
| BETTER_AUTH_SECRET | output of `openssl rand -base64 32` |
| POC_ENABLED | true |

5. **Settings -> Deployment Protection**: make sure the production domain is publicly reachable (a protected deployment answers 401/403 from Vercel itself and would invalidate every test).

## 2. Deploy the static origin page (Project B)
1. On `poc/hosting`, edit two non-secret placeholders: `poc-static-client/vercel.json` (`REPLACE-WITH-YOUR-SERVER-DOMAIN` -> `<server>`) and the `SERVER` constant in `poc-static-client/index.html` (`https://<server>`). Commit and push.
2. Add New -> Project -> same repo -> **Root Directory = `poc-static-client`**, Framework **Other**, branch `poc/hosting`.
3. Open `https://<poc-client>/` — the test page.

## 3. Tests and what to paste back
Each test says exactly what to run, the pass criterion, and whether it is critical. Paste the page's result blocks (or terminal output) back to me.

| # | Test | How | Pass criterion | Critical |
|---|---|---|---|---|
| P1 | Express health + DB | `curl -s https://<server>/api/health` | HTTP 200, `data.db` = `connected` | Yes |
| P2 | BetterAuth + cookies | On the page: buttons 1,2, then **reload the page**, then 3, 4, 5. Repeat once in a browser profile with **third-party cookies blocked** | sign-up/in 200; get-session by cookie still returns the user after reload; token obtained; `/users/me` 200 with role `user` (JWT verified by server via jose) | Yes |
| P3 | Atlas connectivity | Buttons "P3 db roundtrip" and "P3 x20" | all `ok:true`; paste min/median/p95/max (proposed bar: warm p95 <= 800 ms incl. network) | Yes |
| P4 | Transactions + concurrency | "P4 tx commit", then "P4 20 parallel buys" | `committed:true`; `ok200=5, soldout409=15, finalStock=0`, no 500s | Yes |
| P5 | CORS | "P5 401 readable", "P5 blocked preflight" | 401 body readable cross-origin; extra-header preflight blocked. (Local tests cover header logic; this proves it on Vercel.) | Yes |
| P6a | Cold starts | After >= 30 min idle: `curl -s -o /dev/null -w '%{http_code} %{time_total}s\n' https://<server>/api/poc/info`; then `curl -s https://<server>/api/poc/info` (shows `firstRequestOnThisInstance`). Collect >= 5 samples on different occasions | typical <= 5 s, none > 10 s (proposed bars). > 10 s = critical failure | Yes |
| P6b | Form POST + redirect | `curl -i -X POST -d 'tran_id=TEST1&status=VALID' https://<server>/api/poc/form` | `HTTP/2 303` and a `location:` header to `https://<poc-client>/poc-result?...` | Yes |
| P6c | Limits/quota | Screenshot of Vercel **Usage** page after the tests; note function duration and any warnings | recorded | Info |
| P7 | Terms | Send the support message drafted in DECISIONS-LOG §3.3; paste Vercel's reply (or "no reply yet") | recorded | Gate |

**Stop rule (unchanged):** if any critical test fails I stop and present alternatives with your evidence before changing the architecture. **I will not state that Vercel is compatible or approved for production** until all critical results are pasted and reviewed, and P7 is answered.

## 4. Results template
```
P1: <paste curl output>        P2: <paste blocks>      P3: <paste>
P4: <paste>                    P5: <paste>
P6a samples: <time_total x5 + firstRequestOnThisInstance values>
P6b: <paste curl -i output>    P6c: <screenshot/notes>  P7: <reply>
```

## 5. Cleanup after the POC
Delete both Vercel projects (or the `poc/hosting` deployments), drop the `krishihaat_poc` database, remove the Atlas `0.0.0.0/0` rule if you do not need it, and **rotate** BETTER_AUTH_SECRET and the Atlas password. The POC branch is never merged.
