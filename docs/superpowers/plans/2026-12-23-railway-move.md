# Railway Move Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run WorkersFoodClub on Railway, with a test site and a closed live site, without loosening any safeguard.

**Architecture:** A small Node server serves `public/` and calls the existing `api/` handlers. One helper reads `APP_ENV` and replaces every `VERCEL_ENV` check. Vercel keeps serving `main` until cutover.

**Tech Stack:** Node 22 (`node:http`, `node:test`, no web framework), pnpm 9.15.4, Neon, Railway.

**Spec:** `docs/superpowers/specs/2026-12-23-railway-move-design.md`

## Global Constraints
- `APP_ENV` is exactly `production` or `preview`. Anything else refuses API requests.
- Live access needs `PRODUCTION_APPLICATION_ACCESS_ENABLED=true` and `PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA` equal to `RAILWAY_GIT_COMMIT_SHA`.
- Never set `VERCEL*` variables, or `RAILWAY_GIT_COMMIT_SHA`, by hand.
- No live payments, no open membership, no new features, database stays on Neon.
- All work on branch `railway-move`. No merge to `main` before cutover.
- `vercel.json` stays; it is the single source of rewrites (existing tests read it).

## Review Focus
- Test-site password must not use the `Authorization` header, which the app uses for Bearer tokens. (Task 4)
- `APP_ENV` with capitals, spaces or `development` refuses. (Task 1)
- A path such as `/../lib/x.js` or `/api/../server/index` serves nothing. (Task 3)
- A handler that throws returns 500 and the server keeps running. (Task 3)
- The payment rehearsal route receives the untouched body bytes. (Task 3)

---

### Task 1: Environment helper and release lock

**Files:** Create `lib/app-environment.js`, `tests/node/app-environment.test.mjs`. Modify `lib/production-access-policy.js`.

**Interfaces:** Produces `appEnvironment(env = process.env): 'production' | 'preview' | null`.

- [ ] Write failing tests:
```js
for (const v of [undefined, '', 'Production', 'preview ', 'development'])
  assert.equal(appEnvironment({ APP_ENV: v }), null);
const live = { APP_ENV: 'production', PRODUCTION_APPLICATION_ACCESS_ENABLED: 'true' };
const sha = 'a'.repeat(40);
assert.equal(requireProductionApplicationAccess(live).ok, false);
assert.equal(requireProductionApplicationAccess({ ...live,
  PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA: sha, RAILWAY_GIT_COMMIT_SHA: 'b'.repeat(40) }).ok, false);
assert.equal(requireProductionApplicationAccess({ ...live,
  PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA: sha, RAILWAY_GIT_COMMIT_SHA: sha }).ok, true);
assert.equal(requireProductionApplicationAccess({ PRODUCTION_APPLICATION_ACCESS_ENABLED: 'true' }).ok, false);
```
- [ ] Run `node --test tests/node/app-environment.test.mjs`. Expected: FAIL.
- [ ] Implement the helper. In the policy: keep the enabled-flag check, `preview` passes, `null` refuses with 503 `APP_ENV_INVALID`, `production` compares the two commits with the existing error names.
- [ ] Rerun. Expected: PASS. Commit.

### Task 2: Replace every `VERCEL_ENV` check

**Files:** Modify every file from `grep -rlE "VERCEL_ENV|vercelEnv" api lib tests packages`.

**Interfaces:** Consumes `appEnvironment`.

- [ ] Add a failing test `no VERCEL_ENV remains in api or lib` that reads both folders and asserts no match.
- [ ] Add failing tests: with `APP_ENV=production`, `commit-sandbox` and `pay-sandbox` return 403; with `APP_ENV` unset, `requireApplicationAuth` refuses.
- [ ] Replace checks. `runtimeEnvironment()` returns `appEnvironment(env) ?? 'local'`. `isPreviewLikeEnvironment` is `preview` only. `db-health` build-info reports `APP_ENV` and `RAILWAY_GIT_COMMIT_SHA`.
- [ ] Update existing tests from `VERCEL_ENV` to `APP_ENV`. A test expecting `development` to pass now expects refusal.
- [ ] Run `pnpm test && pnpm test:kernel`. Expected: PASS. Commit.

### Task 3: Server

**Files:** Create `server/app.mjs`, `server/index.mjs`, `tests/node/server.test.mjs`. Modify `package.json`, `pnpm-lock.yaml`.

**Interfaces:** Produces `createApp({ env, apiDir, publicDir, rewrites }): http.Server`; `index.mjs` listens on `env.PORT`.

- [ ] Write failing tests: `/join` serves `join.html`; `/api/build-info` reaches `db-health` with `probe=build-info`; unknown API name is 404; both traversal paths are 404; a throwing handler gives 500 and the next request succeeds; `APP_ENV` unset gives 503 `APP_ENV_INVALID` on `/api/*`; a handler exporting `config.api.bodyParser=false` reads the exact bytes sent.
- [ ] Run `node --test tests/node/server.test.mjs`. Expected: FAIL.
- [ ] Implement. Give handlers `req.query`, parsed `req.body` (JSON and form, 1 MB limit, 400 on bad JSON), `res.status()` and `res.json()`. Allow only API names that match a file in `api/`.
- [ ] Add `@neondatabase/serverless@1.1.0` to `dependencies` and script `"start": "node server/index.mjs"`.
- [ ] Run tests. Expected: PASS. Commit.

### Task 4: Test-site password and secret saving

**Files:** Create `server/site-gate.mjs`, `tests/node/site-gate.test.mjs`. Modify `server/app.mjs`, `api/system-service-settings.js`.

**Interfaces:** Produces `siteGate(req, res, env): boolean` (true means continue).

- [ ] Write failing tests: in `preview` without the cookie, pages and API are refused; with `SITE_PASSWORD` unset, `preview` refuses everything; a request with the cookie and `Authorization: Bearer x` reaches the handler with that header unchanged; `/api/membership-renewal-cron` skips the gate; `production` has no gate; settings `SAVE` returns 409 `SECRETS_MANAGED_IN_RAILWAY`.
- [ ] Implement: password form, then a signed `HttpOnly; Secure; SameSite=Lax` cookie named `wfc_site_gate`.
- [ ] Run `pnpm test:kernel`. Expected: PASS. Commit.

### Task 5: Daily job and Railway configuration

**Files:** Create `scripts/run-renewal-cron.mjs`, `railway.json`, `tests/node/run-renewal-cron.test.mjs`, `docs/sw1/RAILWAY-runbook.md`.

**Interfaces:** Produces `runRenewal({ env, fetchImpl }): Promise<number>` (exit code).

- [ ] Write failing tests: without `RENEWAL_CRON_ENABLED=true`, no request and exit 0; enabled, one GET to `${APP_URL}/api/membership-renewal-cron` with `Bearer ${CRON_SECRET}`; a non-2xx reply exits 1.
- [ ] Implement, then run the test. Expected: PASS.
- [ ] `railway.json`: build `pnpm install --frozen-lockfile && pnpm build`, start `pnpm start`. Runbook: a second service on schedule `0 6 * * *`; variables per environment; separate Neon branch for test; rollback steps from the spec. Commit.

### Task 6: Test site on Railway

- [ ] Get Will's OK, push `railway-move`, create the Railway project and `preview` environment with test-only keys and a separate Neon branch.
- [ ] Check every page and API route answers as expected. Expected: no unexplained 404 or 500.
- [ ] Set the new address in Google/OIDC sign-in settings.
- [ ] Phone walk-through with a real handset: join, code, test payment, order, pickup code.

### Task 7: Release approval for Railway

**Files:** Modify `scripts/check-production-authorization-workflows.mjs`, its test, the runbook.

- [ ] Add a failing test: a workflow that runs `railway variables` to set `PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA` is rejected.
- [ ] Extend the checker. Keep the Vercel workflows while Vercel serves `main`.
- [ ] Runbook: Will sets the approved commit by hand and records it in a new governance file for Railway.
- [ ] Run `pnpm conformance`. Expected: PASS. Commit.

### Task 8: Closed live environment (cutover excluded)

- [ ] Get Will's OK. Create the `production` environment with `PRODUCTION_APPLICATION_ACCESS_ENABLED` unset and `RENEWAL_CRON_ENABLED` unset.
- [ ] Verify member API calls refuse and build-info shows `production`. Cutover and merge need a separate approval.
