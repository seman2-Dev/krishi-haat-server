# Testing and evidence levels

Every result is labelled with ONE of these levels. A claim is never promoted without evidence.

| Level | Meaning | Examples in this repo (Phase 1) |
|---|---|---|
| **LOCAL-VERIFIED** | Ran here in the cloud workspace, real code, no network services | `npm run typecheck`, `lint`, `test:unit`, `build` |
| **MOCKED** | Passes against a mock/stub of an external service | none yet (SSLCommerz/Gemini mocks arrive in Phases 7-8) |
| **EXTERNALLY-VERIFIED** | Ran against the real service/CI and the output was shown | none yet |
| **WRITTEN, UNVERIFIED** | Test exists but has not run anywhere with its real dependency | `tests/integration/*` (needs a real MongoDB replica set) |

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
