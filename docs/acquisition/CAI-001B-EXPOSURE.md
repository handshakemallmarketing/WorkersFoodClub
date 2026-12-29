# CAI-001B: survey Worker recovery, change attribution and exposure assessment

Evidence date: 2026-12-29 (UTC). Evidence classes: **API read** (Cloudflare API, read-only), **code read** (the deployed script), **local test** (`tests/node/cai-survey-worker-characterization.test.mjs`), **live read** (eight GET requests to `survey.workersfoodclub.com`, one of them to an admin route without credentials, after the owner allowed the host). No POST was sent to the survey. Nothing in the live Worker, its D1 database, its settings or DNS was changed.

## 1. Source recovery

In the separate code pull request, `workers/survey` holds the deployed script, both HTML assets, the D1 baseline schema (no rows), an incomplete wrangler config and `PROVENANCE.json`.

- The two HTML assets are verified byte for byte: Wrangler names each asset by the SHA-1 of its content inside the deployed bundle, and the extracted bytes reproduce both names.
- `worker.js` has no embedded hash. It comes from the same response as the assets. Its repository copy differs from the deployed text in two import lines.
- The original pre-bundle modules (the script names `src/research.js`, `src/planning.js` and `src/worker.js` in its comments) were not recoverable. A byte-identical rebuild is not claimed.
- A scan for credentials, tokens, private keys, phone numbers, email addresses and long hex strings found only a sample phone number in an input placeholder, which the live page already serves. The Worker has no third-party modules, so there is no third-party licence to record.
- The hash prefixes first printed in `CAI-001A-AUDIT.md` were wrong and are withdrawn.

## 2. Change attribution

The deployment history lists five versions, all with source `wrangler`, and the audit log has matching entries.

| UTC time | Event on `foodclub-survey` | Audit actor type |
|---|---|---|
| 04:05 to 04:08 | D1 database created; Worker uploaded as version 1; custom domain attached (04:07:52); workers.dev subdomain setting written (04:08:03) | account, then user |
| 11:35:17 to 11:35:22 | Versions 2 and 3; a secret written at 11:35:22 | account |
| 11:48 | Secret names, domain and subdomain settings listed | user |
| 15:55 to 15:59:06 | About 50 D1 queries; campaign rows created at 15:58:49 | user |
| 15:59:24 | Version 4 | account |
| 16:17:12 | The only response row (rejected); not an audit-log event | n/a |
| 16:17:42 | Version 5 | account |

The upload and deployment sequence at 08:25 belongs to a different Worker (`getakye-site`) and is not part of this history.

**Verified.** Every change to this Worker and its database came from credentials that belong to this Cloudflare account. The `user` entries match the identity this session's Cloudflare connection uses. The `account` entries are account-level credentials with no token name in the log; their pattern (list secrets, list deployments, read settings, create version, deploy) is what the `wrangler` deploy command does, and each deployment records `wrangler` as its source. No entry appears under a third party's identity.

**Not established.** Which person, assistant or script held those credentials at each step. The log records no client name, and its IP addresses were not examined. **Inference, labelled as such:** the order of events (database setup, deployment, one test submission 30 seconds before the final deployment) is consistent with one automated workflow. This session wrote nothing to Cloudflare; its calls were reads, including SELECT-only D1 queries.

The owner can settle the question by checking which assistant or script has had Cloudflare access today.

## 3. Live settings as read

Settings were read through the API. Secrets are not readable, and none were read.

| Setting | Kind | Relation to code default |
|---|---|---|
| `PARTICIPATION_GHS`, `REFERRAL_GHS`, `MAX_REFERRALS`, `BUDGET_GHS`, `HOLD_HOURS`, `OUTREACH_MIN_DAYS` | plain text | Each equals the default documented in `CAI-001A-AUDIT.md` |
| `CONVERSION` | plain text | Set explicitly to the old default of 0.2 |
| `ADMIN_TOKEN` | secret | Present; value not read |
| `DB` | D1 binding | Database `foodclub-survey` |

The actual numbers are not repeated in this public repository. The owner has them in the Worker settings and in the chat report.

The `workers.dev` subdomain and preview URLs are disabled for the Worker. The zone has no Worker route patterns (checked against the zone by name). The Worker is attached through a custom domain binding for `survey.workersfoodclub.com` only (the `foodclub-survey` service, production environment).

## 4. Data reconciliation

| Item | Audit (earlier today) | Read again | Match |
|---|---|---|---|
| Invite codes | 1,000 | 1,000 | yes |
| Responses | 1 (rejected) | 1 (rejected, `employee-pilot`, g1, no phone, no name) | yes |
| Consents, payouts, demand lines, orders, suppression, contact log, audit rows | 0 | 0 | yes |
| Products, offers, outreach drafts | 0 | 0 | yes |

Codes: all 1,000 are 9 characters in the accepted character set, each on its own roster id, with no workplace linked. Both campaigns have empty `locations` and `pickup_points` lists, so a respondent can only pass the area step by choosing "other".

## 5. Exposure of the live `employee-pilot` campaign

| Question | Finding | Evidence |
|---|---|---|
| Public accessibility | Confirmed live. `/` and `/admin` return 200 and their bodies are byte-identical to the recovered assets (SHA-256 match). `/api/config?c=employee-pilot` returns 200 with status `live`, reward on and no products, locations or pickup points. `/optout` returns 200, `GET /api/submit` returns 405, an unknown path returns 404, and an unknown campaign returns 404. `/api/admin/summary` without a token returns 401. | Live read |
| Invitation-code validation | Server-side: format check, lookup in `codes`, one use per code. An unknown code and a used code get different replies, so codes can be probed (DEF-CAI-09). Randomness of the 1,000 codes was not assessed. | Code read; local test |
| Reward eligibility | A payout row exists only after an authenticated admin approval, as `queued`, with an idempotency key and a hold. Submission alone creates none. | Local test |
| Gap in that control | A request that omits `survey_version` took the legacy path: no consent rows, none of the g1 checks, and a reward after approval (DEF-CAI-08). Fixed in the repository copy; **the live Worker still has it.** | Local test |
| Submission limits | Body at most 20,000 characters. No per-client throttling or bot challenge in the code, and no rate-limit headers on any response. The zone has no Worker routes; its firewall and rate-limit rules were not inspected. The pages send HSTS and `nosniff`, but no content-security-policy or frame restriction, so the admin shell can be framed. | Code read; live read |
| Duplicate detection | One response per code and per phone in this campaign (unique indexes). Short completions are flagged for review. | Code read; local test |
| Referral configuration | Entry flags unknown, self and over-cap codes and sends them to review. Referral payouts arise at approval, capped per referrer. | Code read; local test |
| Existing reward liabilities | None: 0 payout rows, 0 approved responses. | API read |
| Budget enforcement | Enforced in the approval statement, reserving the worst-case amount for that response and its referrals against a configured cap. The cap value is not an authorized figure (see decisions). | Code read; local test |
| Administrative access | One shared bearer token, compared in constant time. No lockout or throttling. Token strength unknown. No per-person identity; the `audit` table has no rows. | Code read; API read |
| Personal information | Public endpoints return no personal data. Stored in clear text: phone number (invited campaigns), network, and a name only when follow-up or marketing is accepted. Admin exports hold phone numbers. | Code read; local test |
| Opt-out | Unauthenticated. Gives the same reply for known and unknown numbers. Anyone can suppress any number. | Local test |
| Existing campaign authorization | No record in the repository or the registers. | Searched |

**Assessment.** Financial exposure today is nil: no payout rows and no approved responses. A reward can only appear after an administrator approves a response, and the budget cap limits the total. The open risks are the legacy-path gap (a response with no consent record can earn a reward), probing of invite codes, an admin token with no throttling, and an unknown authorization for the campaign. None of these has been used, so far as the data shows.

## 6. Containment procedure (prepared, not executed)

These are live changes. They need the owner's approval, and each is reversible.

1. **Pause the campaign.** Set `campaigns.status` to `draft` for `employee-pilot` in the live D1 database. New submissions get "This survey is not open yet" on both the g1 and the legacy path. Reverse by setting it back to `live`.
2. **Stop new liabilities.** Set the Worker's `BUDGET_GHS` setting to `0`. Any approval is then refused as over budget. Reverse by restoring the earlier value.
3. **Throttle at the edge.** Add a Cloudflare rate-limit rule for `/api/submit` and `/api/admin/*` on `survey.workersfoodclub.com`. Reverse by removing the rule.
4. **Close the legacy path in the live Worker.** Deploy the repository copy after review. This replaces the live script, so it needs approval for an exact commit.

Step 1 or step 2 alone removes the financial exposure. Because nothing has been submitted and no codes are known to have been handed out, the recommended default is to change nothing live until the owner says whether the codes are in circulation. After any change, read the campaign row and the counts again and record the result here.

## 7. Open items

- Inspect the zone's firewall and rate-limit rules.
- Owner: which assistant or script has used the Cloudflare account today, whether the codes were distributed, and whether the campaign was meant to be live.
- Add a content-security-policy and a frame restriction to the admin page when the Worker is next deployed.

## 8. State at the end of this assessment

A last read of the live resources showed five deployments (latest 16:17:42 UTC, unchanged), the same nine binding names, one response, no payouts, no consents and the `employee-pilot` campaign `live`. Nothing changed while this work ran.
