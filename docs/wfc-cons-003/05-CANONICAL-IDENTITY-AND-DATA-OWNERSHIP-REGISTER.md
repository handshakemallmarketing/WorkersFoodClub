# Canonical Identity and Data Ownership Register (draft)

Principles: preserve member numbers and history; never merge identities on email, phone or unverified survey answers alone; administrative authority is independent of membership.

| Entity | System of record (proposed) | Link rule | Status |
|---|---|---|---|
| Canonical customer identity | PostgreSQL | verified crosswalk only | UV, verify against #185 code |
| Membership and member numbers | PostgreSQL (migrated from club D1) | member number is immutable | UV |
| Employees and operators | PostgreSQL employee-access tables | separate from membership | exists on `main` (`employee-access.mjs`); review UV |
| Legacy club accounts | club D1 (until cutover) | crosswalk with review queue (`crosswalk-review.mjs` on `main`) | UV |
| Survey participants | survey D1 | never auto-merged into members | UV |
| Guest buying-intent records | PostgreSQL (from #179/#182) | guest cookie only; no identity until verified | UV |
| Referral relationships | UV | attributable, auditable | UV |
| Orders and payments | PostgreSQL | out of scope until owner authorizes | not started |
| Product and inventory | PostgreSQL | | not started |
| Consent / communication prefs | per system; unify later | | UV |

Required capabilities to implement or verify: verified crosswalks, duplicate detection, quarantine and manual reconciliation, referential integrity, role-based access, idempotent migration, audit history, conflict resolution. Status of each: UV.

## Target authority and preservation rules (2026-12-30)

This is the approved integration direction, not a claim all migrations or implementations are complete. Authoritative enterprise Railway/PostgreSQL: verified member/household relationship and Member Number; canonical catalog spec/offer; lot/custody and allocated quantities; non-binding basket vs committed order vs qualified demand; payment obligations/immutable evidence, settlement, fulfillment/acceptance and audit. Employee authority and scope are separate from membership; no backoffice access merely because an account is linked. Cloudflare legacy account and survey D1 records are preserved as compatibility/intake pending verified unique crosswalk, provenance, consent, conflict quarantine, reconciliation and restore. R2 is media not catalog authority. No identity merge based on unverified phone/email/name alone, no competing write paths. One authority is the design requirement; independently prove E3–E6, reject cross-member and stale/duplicate events and verify isolated mapping/rollback. See [enterprise recovery baseline](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md). No data migration, live financial activity or new policy authorized.


## #222 / E1 — source-only identity and purpose-permission foundation (31 December 2026)

**Superseded on 2027-01-02:** the durable increment below was source-merged through #241 and accepted by the coordinator as the E1 source foundation. This paragraph records the first increment as it stood.

**PARTIAL implementation, not accepted.** Exact inspected main `7fcfbd5d1292b2e0c013af0cf94fa1d0c9bb358e`. Migration manifest ends at 042; no migration written or applied in this first increment. This increment implements the pure decision contract in `lib/prospect-identity-policy.js` and synthetic tests, not durable storage or an API. It is intentionally not wired to a route, survey import, membership provisioning, communications or financial effect. Review/complete the same branch under #222 before acceptance; do not start #223 yet.

Existing authorities (read source, do not duplicate):
- `application_participant`, `application_identity_binding`, `application_membership`, authority grant and audit primitives (006–008 and subsequent migrations) are the person/entitlement authority. Existing membership application and verified enrollment (033) handle actual new Member Numbers only on their own governed journey; never invoke enrollment as a side effect of research.
- `guest_intent_lead.lead_id` and `guest_intent_challenge.challenge_id` in 040 are existing canonical PostgreSQL source identifiers for guest offer-intent verification, not participant IDs. `offer_intent_response.economic_classification` is constrained NON_COMMITMENT. Typed contact/name are not proof. The challenge table lacks a recorded used_at, and the current verification handler uses separate statements for consuming the challenge, marking the lead and marking responses. A verified timestamp without unique matching USED evidence is insufficient; do not treat historical source rows as newly confirmed relationships. Verify atomicity and concurrency with isolated PostgreSQL before completing #222; do not change the live verification path in this draft.
- Existing household beneficiary invitation/activation (020 and subsequent migrations) links to the existing primary membership; use the actual participant and primary membership evidence rather than minting a household authority. `worker-app/crosswalk-review.mjs` is existing employee-governed compatibility review for legacy club accounts. It does not authorize an automatic guest/survey household merge or any new membership.
- `workers/survey/src/worker.js` records D1 purpose events with source response ID, wording version/text, channel choices, timestamp and campaign; c3 purpose labels `survey_admin`, `airtime`, `followup`, `marketing`. c2 history survives. Opt-out records both contact suppression and withdrawal of followup/marketing. Historic c2 grants are not silently expanded into c3; neither participation nor airtime permits outreach. Source D1 is intake evidence, not household identity or member preferences; the member communications tables (005) concern existing members and must not be used to manufacture a prospect/member relationship.
- All named data/system owners and remaining capability requirement mappings remain explicitly unresolved. Source design is consistent with the existing CAI design proposal, but is not a ratification of all its table/role proposals.

### Exact interfaces of the first increment

| Function | Trusted input / output | Fail-closed invariant |
|---|---|---|
| `prospectSourceKey(system, ref)` | Source system `guest_intent` or `survey_d1`, opaque source row ID; deterministic JSON tuple | Different systems/refs remain distinct. No name/phone-derived ID, no participant/member/household creation. Validated source ref is not a proof of identity. |
| `classifyGuestVerification(lead, challenges)` | Immutable source snapshot: 040 lead_id/verified_at and matching challenge_id/lead_id/state/created_at/expires_at. Adapter serializes ISO timestamps. Returns unverified/review required or source-bound verified contact evidence. | Matching USED challenge interval must unambiguously cover the timestamp; inconsistent duplicate/replay/ambiguity fails closed. No data writes. Does not assert that a historical contact has current ownership. |
| `classifyProspectRelationship({sourceKey, verification, confirmedLinks, readerAuthorized})` | Future canonical reader supplies evidence with source key, existing participant ID, primary membership ID, explicit reviewed link/evidence, verification evidence ID. Output classification and existing IDs only if unique and reader-authorized; all outcomes NON_COMMITMENT. | Unverified, wrong source/evidence, conflicted household/duplicate link or absent authority produce no relationship. Never actually confirms a link or confers membership. |
| `classifyPurposePermission({sourceKey, purpose, channel, events, suppressed, verification, readerAuthorized})` | Future adapter supplies verified source-bound contact, explicit suppression read, source-attributed immutable event ID and deterministic sequence, purpose, boolean grant, wording version/text, channels, source. Only c3 followup/marketing with exact source wording can classify as permission evidence for the specified channel. | Missing/suppressed/unauthorized/unverified source or malformed/conflicting events deny; replay stable, withdrawal and current version respected. No send or contact disclosure. Survey grants cannot transfer to a guest without separately verified, reviewed E2 crosswalk. |

These are pure functions on **trusted server snapshots**, not authentication or database enforcement. The boolean `readerAuthorized` is a seam for an adapter that must establish actor authority; never pass request-body flags, raw consent objects or user-supplied verification as trusted snapshots. Permission true is not communication activation. Source-key validation assumes opaque IDs from a reviewed reader, not customer input or direct PII. The identity/permission module is unmounted; no new public API or role was introduced.

### Completion plan for the existing #222 branch (before E2)

1. Reconcile current schema and ratified decisions with the proposed `acq_prospect`, `acq_contact_point`, `acq_identity_link`, `acq_consent_event`, suppression/lifecycle tables in [CAI design](../acquisition/DESIGN.md); avoid parallel person or household authorities. Store only opaque source references and cite the existing canonical PostgreSQL guest, participant/primary membership and audit evidence; no new Member Number, entitlement or payment/commitment association. For an unverified record retain source provenance only; one stable prospect key must survive repeated ingestion and no duplicate confirmed identity. Decide actual retention and lawful purpose policy, including historical c2, c3, opt-out suppression and contact-conflict reconciliation.
2. Coordinate migration slot after actual 042 head and manifest checks. Implement append-only, transactional unique source ref/contact/confirmation/evidence mapping, sequence/idempotency, and narrow read authorization via existing employee/member authorities. Require actual reviewed crosswalk and canonical household evidence (no guessed household), authorized audit/state transitions; concurrency and conflicting household must fail closed at the database boundary. Do not invent a role or treat the pure evaluator as the writer, nor store raw contact in audit/PR output. Define exact canonical PostgreSQL schema/API contract and test the durable adapter without live D1. No direct survey-to-member, survey-to-order or consent inference.
3. Use existing isolated PostgreSQL harness and worker characterization tests; reproduce and repair any source-verification races within approved scope, test distinct/replayed/ambiguous sources, session revocation/wrong actor, source rebind, competing links, withdrawal, purpose/wording changes, suppression, no membership/commitment/economic mutation and audit consistency. Exact-head engineering/business CI and independent review are mandatory, not a reason to treat the draft as completed. Only after E1 and affected #204 residual decisions may #223 E2 proceed.

Evidence: six focused deterministic tests passed locally on Node 24.24.0 (pure module and exact retrieved c3 worker source, no network/database/production). Tests cover same/other source, verified/unverified and conflicting challenge, unique/ambiguous/replayed link, denied read classifier, purpose/channel/version/wording isolation, unknown suppression, withdrawal/replay and c3 wording source drift. This proves the policy seam only; actual database, API and authority checks not run or implemented. Parent #205 and #222 stay open; no new live data, import, provider, or activation authorized.

### #222 / E1 second increment — durable schema, adapter and employee API (migration 043)

Built on main `f499ed1a95d554934bf37c7ecbba47ba8b9e377c`. Source and isolated synthetic PostgreSQL only; not applied to any database. Source-merged through #241 at `4ac7c5aa71a171f0606063982bcc303611fcef5e` and accepted as the E1 source foundation (hosted, live and policy evidence are not part of that acceptance). Evidence: `tests/node/prospect-identity-durable.test.mjs` (21 cases) and `tests/node/prospect-identity-policy.test.mjs` (7 cases).

**What it adds.** Six tables and two derived read objects, all additive (`packages/durability/sql/043_prospect_identity_consent.sql`). It reads no existing row and writes to no existing table.

| Object | Role | Invariants enforced in the database |
|---|---|---|
| `acq_prospect` | One row per source tuple | Id is `prospect:` + SHA-256 of `system|ref`, checked by a constraint, so it is never derived from a name or phone. `(source_system, source_ref)` is unique. Source system is `guest_intent` or `survey_d1`. A `guest_intent` reference must name an existing `guest_intent_lead`. Classification is fixed to `NON_COMMITMENT`. No participant or membership column. Never updated or deleted. |
| `acq_prospect_verification` | Contact verification evidence | One per prospect. Accepted only for `guest_intent`, and only when exactly one USED challenge of that lead covers the lead's verified time and is the named evidence. A `survey_d1` prospect is refused (`SURVEY_VERIFICATION_UNAVAILABLE`) until E2 supplies evidence. |
| `acq_identity_link` | Reviewed link to an EXISTING participant and ACTIVE membership | Needs this prospect's verification, a review evidence id, and a membership that is active and owned by the named participant. At most one live link per prospect (partial unique index plus a guard). A link is revoked, never edited or deleted; a prospect whose link was revoked can take a new reviewed link, and both rows stay. |
| `acq_consent_event` | Append-only purpose consent | Purposes `followup` and `marketing`; channels `whatsapp`, `sms`, `call`; wording version `c2` or `c3` with the exact text stored. Sequence is contiguous per prospect and purpose and checked by a trigger, so direct SQL cannot skip or repeat one. Only source `survey` can grant; `optout_page` and `backoffice_withdrawal` can only withdraw. Unique idempotency key per prospect; the same key with other content is refused. |
| `acq_suppression` | Blocks all contact for a prospect | One row per prospect, never updated or deleted. No function lifts it (see gaps). |
| `acq_audit_event` | Audit written by triggers | One event per insert or revocation, whoever issued the SQL; carries ids and codes, never a name, phone or wording. A replay writes nothing. |
| `acq_prospect_state` (view) | `RECORDED`, `VERIFIED`, `LINKED`, `WITHDRAWN` | Derived from the evidence, never stored, so it cannot drift. |
| `acq_snapshot(prospect_id)` | One-statement consistent snapshot | Selects no contact data; feeds the policy module. |

**Write interfaces.** Each is one atomic, idempotent function that takes a per-prospect advisory lock: `acq_ensure_prospect`, `acq_record_verification`, `acq_record_consent`, `acq_link_prospect`, `acq_revoke_link`, `acq_suppress`, `acq_withdraw` (one purpose or `all`; `all` also suppresses). The adapter `lib/prospect-identity-db.js` maps them (`ensureProspect`, `recordVerification`, `recordConsent`, `linkProspect`, `revokeLink`, `suppress`, `withdraw`) and adds `evaluateProspect`, which loads the snapshot, re-checks the guest contact against the source as it is now, and calls `lib/prospect-identity-policy.js`. The rules for what counts as permission live only in that module.

**Server-side authority.** `api/prospect-identity.js` (GET, POST) requires `operator:support.manage` through `requireApplicationAuth`, the same boundary as `api/backoffice.js`. An employee with no membership can use it; a member session, a guest and a catalog-only operator cannot. GET returns state, relationship classification and, when purpose and channel are given, the permission boolean. POST supports only `withdraw`, with a required request id. There is no endpoint that grants consent, verifies a contact or links a household. The guest offer-intent flow is unchanged, so no live path creates a prospect as a side effect.

**Deterministic invariants for E2 (#223).**
1. An identical source tuple always yields the same prospect id; replays create nothing.
2. Consent order is the database sequence, never a client timestamp. Latest event per purpose wins, except that a suppression or an unverified contact blocks everything.
3. A `c2` grant stays as history and never answers a `c3` question. Unknown wording, source, purpose or channel fails closed.
4. Nothing in E1 creates or changes `application_participant`, `application_membership`, authority grants, identity bindings, commitments, orders or payment evidence. The test suite counts those tables before and after each relevant step.
5. Read-time verification: if the source challenge is revoked or the lead is purged (the daily guest purge deletes old leads), permission and relationship answer no while the consent history stays. The same applies to households: a link counts only while its membership is still ACTIVE and owned by the linked participant, checked on every read; a suspended or ended membership makes the relationship and the `LINKED` state fall back without touching the link row.
6. E2 must supply, for a `survey_d1` prospect, a verification kind and evidence rule; until then such a prospect can record consent but never reaches `CONTACT_VERIFIED`, so it never yields permission or a relationship.

**Remaining gaps (not built, not decided).**
- Survey D1 to PostgreSQL ingest, survey contact verification and the reviewed crosswalk: E2 (#223).
- Who may confirm or revoke an identity link: no owner is named, so only the database function and adapter exist; no endpoint.
- Lifting a suppression or re-consent after withdrawal: no policy decision; a later grant is recorded but cannot lift a suppression.
- Guest lead purge does not cascade to `acq_*`: prospect and consent rows outlive the lead by design (withdrawal history must survive). Retention for them is undecided.
- Contact details (phone, email) are not stored in `acq_*`; where a future sender reads them from is undecided.
- The prospect source for backoffice-created prospects and the `acq_contact_point` table in the CAI design are not built.
- No hosted or production evidence. Migration 043 has not been applied to any database; backup and isolated-restore evidence are prerequisites before real prospect data lands.

### #223 / E2 — survey-to-canonical crosswalk, synthetic only (2 January 2027)

Built on main `7cb3712246211a9206b558e0392752b877e50c93`. Source and isolated synthetic PostgreSQL only. No migration, no route, no registry entry, no D1 access. Evidence: `tests/node/survey-crosswalk.test.mjs` (18 pure cases) and `tests/node/survey-crosswalk-durable.test.mjs` (26 PostgreSQL cases).

**What it adds.** Two modules and no schema change. `lib/survey-crosswalk.js` is a pure planner: it takes an export shaped like the survey D1 tables (`responses`, `consents`, `suppression`) and returns ordered operations for the E1 adapter, a quarantine list, skipped rows and a next action per response. `lib/survey-crosswalk-db.js` applies a plan through `lib/prospect-identity-db.js` and nothing else. Each response is applied in one transaction that first takes the per-prospect advisory lock the E1 functions use, so the history check and the writes cannot interleave with another export; the caller supplies the transaction executor (`pgTransaction` wraps a node-postgres pool) and the applier refuses without one. It is a library, not an import path: it refuses any plan that the planner did not issue for a batch whose id starts with `synthetic-` and that carries `synthetic: true`. Changing that gate is a reviewed source change, and needs the owner's separate authorization for real data.

**Mapping rules.**

| Survey D1 | Canonical (migration 043) | Rule |
|---|---|---|
| `responses.id` | `acq_prospect` with source `survey_d1`, ref `response-<id>` | One prospect per response. Never keyed by phone or name. Replays return the same row. |
| `consents` purpose `followup`, `marketing` | `acq_consent_event` | Wording version (`c2`, `c3`) and text carried exactly; `c2` is never relabelled `c3`. Key `sv:consent-<consent id>`, so a replay writes nothing. Rows are applied in consent id order. |
| `consents` purpose `survey_admin`, `airtime` | none | Counted as skipped. They can never become outreach permission. |
| `consents` source `optout_page`, not granted | `acq_consent_event`, source `optout_page` | Withdrawal kept as recorded. |
| `consents` source `admin`, not granted | `acq_withdraw` | Recorded through the existing staff-withdrawal path. The D1 `c1` text is not stored. |
| `suppression` source `optout_page` | `acq_suppression`, reason `OPT_OUT` | Reaches every response with that phone, held back or not. |
| `suppression` any other source | `acq_suppression`, reason `STAFF` | Restricts only. An unrecognised source is reported in `notes`; its meaning is not assumed to be narrower. |

**Held back (quarantine), never repaired.** A response is quarantined whole, and nothing is planned for it (a suppression still is): malformed or duplicate response id, an ambiguous identity (two responses share one phone), a changed contact against the earlier snapshot, an unknown purpose, source, wording version or channel, a grant with no channel, a withdrawal source that grants, a consent id that appears under two responses (both are held back), a timestamp that goes backwards within a purpose, and an orphan consent row. At apply time the stored history must be an exact prefix of the plan; a row that changed since import gives `SOURCE_ROW_CHANGED`, any other mismatch `CANONICAL_HISTORY_DIVERGED`, and no consent is written for that response. A suppression in the plan is still applied, because it only restricts; a response that is held back in a later export keeps its stored consent history and also still receives the suppression. A response the planner did not hold back is always compared, including when a later export carries no contact history for it (a truncated export): stored history that the export does not contain gives `CANONICAL_HISTORY_DIVERGED`. An issued plan is deeply frozen (operations, channel arrays, quarantine, skipped, notes, next actions, summary), shares nothing with the rows it was built from, and a copy, clone, inherited object or proxy of it is not issued, so the applier refuses it. When the stored history cannot be reconciled with the export, stored rows stay exactly as they are; the one exception is the source's own last word for a purpose when that word is a withdrawal and the stored last word is a grant: that source row is appended as it is (same key and content) and reported as `restricted`. If that row's key is already stored under any purpose of the prospect (keys are scoped per prospect, not per purpose) it cannot be appended; that case stays with review, and no stored grant becomes contact permission meanwhile because survey respondents cannot be verified. No policy is added: the appended row is the source row.

**Next actions (classification only, never a send).** `NONE_SUPPRESSED`, `AWAIT_CONTACT_VERIFICATION`, `REVIEW_AMBIGUOUS_IDENTITY`, `REVERIFY_CHANGED_CONTACT`, `REVIEW_QUARANTINE`.

**Invariants the tests pin.**
1. A survey respondent is never verified, linked or given contact permission, even with a c3 grant on every channel. E1 already refuses survey verification; E2 adds no evidence path.
2. Phone numbers and names are read in memory to group responses and never reach the plan, PostgreSQL, idempotency keys, actors or the audit log.
3. The crosswalk changes no participant, membership, authority grant, identity binding, commitment or payment evidence row.
4. A verified and linked guest prospect is unchanged by an import, and a survey response cannot inherit its link or verification.
5. Concurrent importers of one export converge on one history with contiguous sequences.
6. No route, registry entry or API file exists for the crosswalk.

**Rollback.** History is append-only by design, so a wrongly applied batch cannot be deleted. Every change is audited under the actor `survey-crosswalk:<batch id>` and every key starts `sv:`, so a batch can be found and neutralised prospect by prospect with the existing withdrawal and suppression functions. In a synthetic test database, rollback is dropping that database. A run on real data is not authorized; when it is, it must first run against an isolated restore and be reconciled there before anything points at a canonical database. That procedure and its owner are undecided.

**Limits, not decided, not built.**
- A changed contact is detected only between the two snapshots given to one planner run. Remembering a contact fingerprint across runs needs a stored field, so a migration. No slot is claimed; it needs coordinator allocation.
- Quarantine does not alter history already stored. Survey prospects cannot be verified, so stored history never yields permission; when a survey verification rule exists, it must enforce a changed contact itself.
- Survey contact verification, the evidence rule for `survey_d1`, the household definition (DEC-CAI-02), lifecycle definitions (DEC-CAI-04), controller and retention (DEC-CAI-06), suppression lifting and who confirms a link remain open. The crosswalk fails closed on each.
- D1 concurrency, the current deployed schema and any real row are unverified: the planner was tested against the repository's baseline schema file and synthetic rows only. D1 `suppression` is keyed by phone, so the planner matches phones by exact string equality, as the Worker's own opt-out query does.
- Hosted behaviour, deployment and any real import are out of scope and not evidenced.
