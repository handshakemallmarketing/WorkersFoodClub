# OFFER-INTENT-001 — Guest and member offer interest ("I'd want this")

**Status:** PROPOSED — repository only; not live. Nothing here is VERIFIED against a hosted runtime.

## What it is
A no-payment signal on an offer. Members tap once. Guests give a name and a phone number first; the answer is saved as unverified and a one-time code is texted so the answer can move to the verified tier.

## Rules
- A tap is engagement evidence only (`economic_classification = 'NON_COMMITMENT'`, enforced by a CHECK). It never creates a commitment, obligation, pooled demand, settlement or membership.
- A guest has no Member Number. Verifying a phone for interest never creates a membership (see AUTH-MEMBERSHIP-001).
- The guest reply is identical for a member's phone, a new phone, a rate-limited call and a failed text.
- One answer per offer per phone and per offer per member; a repeat updates it.
- Knowing a phone number is not proof of owning it. Every guest save sends a fresh code, and an answer counts as verified only once the code sent for it is entered. Saving again changes the answer back to unverified, and a verified lead's name cannot be changed by an anonymous save.
- Rate limiting for these endpoints uses its own table (`offer_intent_rate_limit_event`) and stores hashes of the phone or IP, never the raw value; rows are deleted after a day.
- Names and phone numbers are readable only inside operator-side tables and are never logged, never in public counts and never in the operator summary.

## Retention (my proposal; owner may change)
- Unverified leads: deleted 30 days after last activity.
- Verified leads: deleted 12 months after last activity.
- Deleting a lead deletes its answers and codes; rate-limit rows are deleted after one day. `api/offer-intent-purge.js` runs daily (`vercel.json`) and, like the renewal cron, needs `CRON_SECRET` and production application access enabled: if either is missing the purge answers 503 and nothing is deleted, so check it before turning guest writes on.

## Switching it on
Writes are refused in production (`OFFER_INTENT_DISABLED_IN_PRODUCTION`) until `OFFER_INTENT_WRITES_ENABLED=true`. Apply migration `040_offer_intent.sql` first. Run one supervised guest save and one verification before relying on the numbers.

## Reading it
Operators with the fulfillment scope read `GET /api/offer-intent-summary`: views, taps (guest unverified, guest verified, member), commitments and demand-qualified commitments per offer. A verified guest whose phone now belongs to a membership is counted as a member.
