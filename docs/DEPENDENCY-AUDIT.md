# Dependency audit (server) — 2026-12-22

Command: `npm audit --omit=dev` (production dependencies). Findings and decisions; no breaking upgrade was forced.

| Advisory | Package | Severity | Exploitable here? | Status / mitigation |
|---|---|---|---|---|
| GHSA-77w5-j825-v4qm (driver timeout may expose another client's reply, range >=6.11.0 <6.22.0) | mongodb | critical | Possible under timeouts on a shared connection | **Fixed** by `overrides: { "mongodb": "6.22.0" }` (same 6.x line mongoose 8 supports). Verified: typecheck, 320 unit tests, compiled import check. **Not yet verified against a real MongoDB** (CI run pending). |
| GHSA-qmhq-mh7j-xr7c (SRV validation redirect, <7.8.0) | mongodb | critical | Requires an attacker able to influence DNS/SRV records of the Atlas host | **No non-breaking fix:** needs driver 7.x, which mongoose 8 does not allow; would need `mongoose@9` (breaking). Mitigation: connection string is operator-supplied from env, never user input; use Atlas over TLS. Revisit after submission. |
| GHSA-c5cf-gf4q-92vj (OIDC environment confusion, <7.9.0) | mongodb | critical | **No**: MongoDB OIDC authentication is not used | Not applicable; same upgrade path as above. |
| mongoose / better-auth flagged transitively | — | via mongodb | Same as above | Cleared by the same upgrade. |
| GHSA-mrhx-c7xc-m3w5 (unbounded collection memory exhaustion; disputed) | zod 3.25.76 | high | Only for schemas that accept unbounded arrays/records of attacker-controlled size | Fix only in zod 4 (breaking). Mitigation: Express JSON body limit is capped, and list inputs in this API have `.max()` bounds; request size is limited before parsing. Documented, not upgraded. |

Result after the override: `npm audit` still lists 5 findings (1 high, 4 critical) that all stem from the rows above with no safe fix.
