# Source inventory (verified observations vs. historical record)

## Verified on 2026-12-27

| Item | Observation | How |
|---|---|---|
| GitHub `handshakemallmarketing/WorkersFoodClub` `main` | `b1b252af6acae213a7b2e33beac5564662ced000`, 2026-12-26 18:13 -0500, "Merge railway-move into main and carry the offer-intent features onto it (#183)". Only remote branch: `main`. 1,566 commits. | full clone |
| Open pull requests at capture | #163 `fix/payment-evidence-hardening-037`. Not touched. | `gh api` |
| Member-number commits | `d3497bc`, `a0755f9`, `f530830`, `6790753`, `f5508b8` all exist in this repository (2026-09-19 to 2026-09-22). | `git log` |
| Cloudflare Worker `workersfoodclub` | Active deployment `dd372ac1-33ef-49b9-8391-215a098e4357`, 100% on version **42** `7535c8dd-051e-4ac6-a5c1-c0facc63c36d`, created 2026-12-26T23:14:42Z, source `api`. | Cloudflare API |
| Deployed script | 99,349 characters, SHA-256 (trimmed) `f67683ae2136f47c2791cff5e20f37d3745558dd8e5c0f66d11c68a7c053ee96`. Equals `workersfoodclub/worker.js` at `handshakemallmarketing/sasha-social` commit `6bbe9d9`. | content read-back + hash |
| Routes | `workersfoodclub.com` and `www.workersfoodclub.com` -> Worker `workersfoodclub` (production). Zone `9a8d73e3b5c381ae90405fe6b7d213c6`. | Cloudflare API |
| Bindings | `DB` D1 `937fee0b-14cd-4fac-8788-4541327bdb9d`; `EMAIL` send_email; `IMAGES` R2 `workersfoodclub-items`; `RL_SIGNUP`, `RL_FORGOT`, `RL_LOGIN` rate limits; `TURNSTILE_SECRET` secret (value not readable, not stored). | Cloudflare API |
| D1 schema | 9 tables, 3 indexes: `d1-schema.sql` beside the snapshot. Rows: items 15, users 1, sessions 2, votes 1, others 0. | `sqlite_master` |
| Railway project `workersfoodclub` | `985c07e4-05ae-4f4d-80cb-3f5d58f2ff97`; environments `test` (`ba7d32c1-...`) and `Live` (`ab38df72-...`). | Railway MCP |
| Railway `test` | `web` (Railpack; build `pnpm install --frozen-lockfile && pnpm build`; start `pnpm start`; pre-deploy `node scripts/migrate.mjs`; source repo default branch), `Postgres` 18 + 5 GB volume, bucket `db-backups`, crons `db-backup` `0 3 * * *`, `backup-watch` `20 15 * * *`, `d1-backup` `30 3 * * *`, `d1-backup-watch` `40 15 * * *`. Public URL answers 401 "private test site" (password gate, non-production). | Railway MCP + HTTP |
| Railway `Live` | `live-postgres` 18 + 5 GB volume, bucket `live-db-backups`, crons `live-db-backup` `0 3 29 2 *` and `live-backup-watch` `20 15 29 2 *` (**29 February: parked, effectively never**). No web service, no d1 backup services. | Railway MCP |

## Worker source location

The Worker's source was developed in a different repository (`sasha-social`, folder `workersfoodclub/`) and deployed by Cloudflare API upload, not by `wrangler deploy`. There is no other copy. That repository's history was not merged (unrelated histories); the snapshot carries the commit id instead. Provenance: `worker-app/source/cloudflare/PROVENANCE.md`.

## Historical record, not re-verified

- "Worker version 42 deployed Dec 26, 2026" matches the observation above.
- The earlier `worker-app/README.md` statement that GitHub's port was outdated (version 35, 55 KB vs 73 KB) is confirmed and superseded: version 42 is 99 KB.
- Anything about Cloudflare state after the capture time above must be re-read before cutover (CUTOVER.md step 1).
