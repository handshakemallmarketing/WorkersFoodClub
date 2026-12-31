# Survey Worker (`foodclub-survey`)

Recovered copy of the Cloudflare Worker behind `survey.workersfoodclub.com`. It gathers household demand intelligence for the member-centered food purchasing and supply-orchestration enterprise. Online ordering is a channel, not the business identity. It is the incoming-intelligence edge of the acquisition design in `docs/acquisition/DESIGN.md`. The Worker and its D1 database were observed live in December 2026; their current state has not been reverified. This directory is a source-control record and a test fixture. **Nothing here deploys the Worker.**

## Contents

| Path | Purpose |
|---|---|
| `src/worker.js` | Recovered deployed script (esbuild output, not minified), with repository-only corrections. Original deployment evidence remains in `PROVENANCE.json`. Consent c3 is for future responses; existing c2 records are not rewritten. |
| `src/index.html` | Public survey page. The recovered baseline was byte-identical to the deployed asset; the current copy is a repository-only candidate. |
| `src/admin.html` | Admin page shell at `/admin`. It holds no data; every call needs the admin token. The repository copy differs from the historically recovered asset. |
| `schema/0001_baseline.sql` | D1 table and index definitions, read from `sqlite_master`. No rows. |
| `wrangler.jsonc` | Incomplete on purpose (no database id, route or vars). |
| `PROVENANCE.json` | Hashes, how they were checked, and what could not be recovered. |
| `../../tests/node/cai-survey-worker-characterization.test.mjs` | Tests that run this source against a local SQLite database. |

## Bindings and settings in the live Worker

| Name | Kind | Meaning |
|---|---|---|
| `DB` | D1 | Database `foodclub-survey`. |
| `ADMIN_TOKEN` | secret | One shared bearer token for `/api/admin/*`. Held in Cloudflare only. |
| `PARTICIPATION_GHS` | plain text | Airtime amount per approved response, in cedis. |
| `REFERRAL_GHS` | plain text | Referral amount per referred approved response. |
| `MAX_REFERRALS` | plain text | Referral rewards one referrer can earn. |
| `BUDGET_GHS` | plain text | Cap on committed reward liability; approval is refused beyond it. |
| `HOLD_HOURS` | plain text | Delay between submission and payout eligibility. |
| `OUTREACH_MIN_DAYS` | plain text | Minimum days between outreach contacts to one number. |
| `CONVERSION` | plain text | Conversion factor used by the legacy v1 segment table. |

The values are operational and financial settings. They are not committed here. Their current values were read on 2026-12-29 and are recorded in `docs/acquisition/CAI-001B-EXPOSURE.md`.

## Deliberately excluded

- All rows from D1, including invite codes, responses, phone numbers and names.
- The admin token and any other secret.
- Account, zone and database identifiers beyond the names above.
- The original pre-bundle modules. They were not recoverable from the deployed script.

## Secret and licence review

The three files were scanned for credentials, tokens, private keys, phone numbers, email addresses, long hex strings and absolute URLs. None were found. The Worker imports only its two HTML files and has no third-party modules, so there is no third-party licence to record. The generated bundle carries a `sourceMappingURL` comment for a map that does not exist.

## Running the tests

```
node --test tests/node/cai-survey-worker-characterization.test.mjs
```

The tests use `node:sqlite` with a small D1 shim, synthetic invite codes and phone numbers (`0200000001` and similar), and a fake admin token. They need no network and no Cloudflare credentials.

## Deploying

Not set up. A deployment path needs a Cloudflare API token held as a GitHub environment secret, a decision on who may approve a deployment, and a way to preserve the live settings above. The first deployment from this directory also replaces the live script, so it needs the owner's written approval for an exact commit. Until then, treat the live Worker as read-only.
