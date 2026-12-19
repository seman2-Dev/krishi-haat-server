# BetterAuth document-shape spike (Phase 1) — source-reading result, NOT a runtime test

**Evidence level:** I read the installed source of `better-auth@1.7.30` and `@better-auth/mongo-adapter` (in a throw-away folder, not this repo). I could NOT run it against MongoDB (no database reachable from this workspace). Everything below is therefore *read from code*, and must be confirmed by integration tests in Phase 2 (CI).

| Question | Finding (from `@better-auth/mongo-adapter/dist/index.mjs`) | Impact |
|---|---|---|
| `_id` type | Adapter maps `id` <-> `_id`; default generated id is a Mongo `ObjectId` (`customIdGenerator` returns `new ObjectId().toString()`, converted to `ObjectId` on write, back to hex string on read). | The Mongoose `User` model's default ObjectId `_id` matches. Reference fields (e.g. `session.userId`) are also stored as ObjectId. |
| Collection naming | `usePlural` defaults to false; BetterAuth `user.modelName` option overrides the collection name. | Phase 2 must set `user: { modelName: 'users' }` so there is one users collection (assignment rule). `session`, `account`, `verification`, `jwks` remain auth-owned and are not app collections. |
| Transactions | If a Mongo `client` is passed, adapter transactions default to ON (`session.withTransaction`). | Needs a replica set (Atlas, or CI replica set). On a standalone local mongod, set `transaction:false`. Must be verified on the real Atlas cluster. |
| Additional fields | Declared via `user.additionalFields` (Phase 2); stored as plain fields on the same document. | `strict:false` on the Mongoose `User` model tolerates auth-owned fields. |

**Still unverified (Phase 2 tests):** the exact stored shape of `additionalFields`, the JWT plugin claims/JWKS, and cookie behaviour through the client rewrite.
