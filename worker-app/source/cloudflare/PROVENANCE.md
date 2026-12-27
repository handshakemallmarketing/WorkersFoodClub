# Provenance of the Cloudflare Worker snapshot

| Field | Value |
|---|---|
| Worker | `workersfoodclub` (account 562696ccb1e3b33b0ebbefeaa747795a), custom domains `workersfoodclub.com`, `www.workersfoodclub.com` |
| Deployed version | 42, `7535c8dd-051e-4ac6-a5c1-c0facc63c36d`, created 2026-12-26T23:14:42Z, source `api` (uploaded through the Cloudflare API; there was never a `wrangler deploy`) |
| Captured | 2026-12-27, read back from `GET /workers/scripts/workersfoodclub/content/v2` |
| `worker.js` | 99,349 characters, SHA-256 (of the text with surrounding whitespace trimmed) `f67683ae2136f47c2791cff5e20f37d3745558dd8e5c0f66d11c68a7c053ee96` |
| Original source | Developed in repository `handshakemallmarketing/sasha-social`, folder `workersfoodclub/`, branch `claude/tender-thompson-0jk0ku`, commit `6bbe9d9` ("Add security headers, HEAD support and audit log retention"). That folder's `worker.js` hashes identically to the deployed script. |
| Secrets | None in this folder. The Worker secret `TURNSTILE_SECRET` is not readable and is not stored anywhere in the repository. The Turnstile site key in `worker.js` is public by design. |
| Bindings | `DB` (D1 `937fee0b-14cd-4fac-8788-4541327bdb9d`), `EMAIL` (send_email), `IMAGES` (R2 `workersfoodclub-items`), `RL_SIGNUP` / `RL_FORGOT` / `RL_LOGIN` (rate limits), `TURNSTILE_SECRET` (secret) |

Files here: `worker.js` (exact deployed script), `wrangler.jsonc` and `README.cloudflare.md` (configuration and notes from the source folder), `schema.repo.sql` (schema as kept in that folder), `d1-schema.sql` (schema read from the live database on the capture date; the live schema is authoritative).

The history of the source folder is in `sasha-social` (see commit `6bbe9d9` and its ancestors on that branch). It was not merged into this repository's history: the two repositories are unrelated. `worker-app/tools/port-worker.mjs` verifies the hash above before it ports anything.

Re-capture before any cutover: read the active deployment again and compare its version id with 42. A different id means this snapshot is stale.
