# Enterprise workspace recovery — slice 1, source characterization and local verification

Owner mandate 2026-12-30; M05 #200, #208, #210; business reference WFC-BP-002 chapters 1–2 and membership/operations requirements; ratified decisions and authority boundaries unchanged. Source baseline bfe8a032e366fd3fef645fc5fddce7d45aab8f8d. This slice does not certify the full enterprise, checkout or live operations.

## Historical evidence

- Pre-public consolidation parent 9a4f2d1e47e5fe6e5f497e89aaf112999088a551: public/index.html loads member-auth.js, entry-journey-guard.js, member-shell.js, offer-intent.js, notifications.js, member-links.js and ui-convergence.js. Navigation includes Overview, Browse Offers, My Orders, Notifications.
- fa6d105ca82084ccf70f021010d85b5a5a1c66c1 (2026-12-28 UTC) moves this workspace into /app and introduces the unified public homepage and header. Current main still loads these scripts plus the legacy account bridge and common navigation.
- The older 2026-09-19 cd9bc19bf6e57e2ad78a59efadd6ebcd1bafb419 page also loaded auth.js, app.js and workforce.js with operator, workforce and control views; later 26eb4ba, 9ed7d4f and 6c53a24 separate member and employee/authority responsibilities. Do NOT re-enable the old monolith wholesale. Restore legitimate capabilities using the dedicated existing pages and server scopes.
- SW1-03 traceability (docs/traceability/SW1-03-cart-preorder-checkout.json) and packages/pilot-checkout/src/index.ts establish non-binding single-line in-memory cart and authorized checkout domain behavior. The UI member-shell currently commits a single offer using api/commit-sandbox.js, whose preview identity and fixed membership are not canonical multi-member checkout. Do not represent it as a certified multi-line cart or live settlement. Reuse the domain invariants and existing durable primitives under #208, not a parallel store.
- Catalog publishing exists at /catalog-admin with api/catalog-admin.js; inventory and fulfillment primitives exist in packages/inventory, packages/pilot-inventory, packages/fulfillment and operator fulfillment routes. Complete #207's integrated quote-to-stock-to-fulfillment proof. Preserve R2 media and Cloudflare engagement; reconcile duplicate price/catalog writers rather than adding a second authority. Keep existing employee sign-in and scope boundaries. The existing live Worker still needs a separately certified cutover.

## Reproduced defects and bounded fixes

1. Guest offer conversion discarded the exact offer ID then restored an empty value on member sign-in, while the guest click handler remained bound. Preserve the opaque identifier and switch the CTA by current membership authorization; never synthesize a new offer.
2. Private order and notification projections were neither cleared on access loss nor protected from late prior-member or earlier-request results. Scope UI response application to local workspace generation plus request sequence; immediately clear private projections and leave protected views on revocation; suppress delayed UI mutations from old-member actions.
3. Missing contextual order navigation visibility and stale membership/household links hid or retained member functions incorrectly. Restore authorized member orders access, visible account/sign-out control, one canonical membership/household link set and remove when access ends. Honor hidden controls within the member workspace. Member bridge remains the only owner of legacy account session.
4. Pickup-code request lacked the existing canonical member bearer path in the front-end wrapper; add only the existing server-governed endpoint to same-origin member authorization and guest guard. No server scopes, payment routes, production restrictions, identity semantics, schemas or environment settings changed.

New behavioral Node tests: baseline 0/3 passed (all three reproduced); corrected focused suite 29/29 including pickup credential routing and existing entry/identity/member-link regressions. New browser fixture suite runs actual UI scripts with entirely synthetic HTTP fixtures; it is not server/database or provider certification. Local Chromium binary not runnable; exact-head CI required. Existing real-server/hosted member-session test now also asserts workspace navigation and disappearance on logout, preserving its original check-count contract. Full exact-head conformance and hosted suite are separate pending evidence.

## Continuation and cutover gate

- #218 copy correction; #219 business-plan acceptance incl. human exact-head approval and actual branch ruleset application.
- #216 / #203: canonical vs compatibility capability routes and default deny; #215 / #205: consent and identity linking, with quarantined ambiguities.
- #207: reuse canonical catalog/inventory/fulfillment and demonstrate data-authority continuity, supplier/quote and stock lifecycle; no real procurement.
- #208: integrate the existing non-binding checkout model into durable member-specific simulated checkout. Confirm multi-member lineage, request replay, no cross-member data, quantity/currency/cost binding, no stock or monetary side effects until authorized checkout; simulated settlement/acceptance and repeat purchase. Respect #189/#194 dependencies; do not duplicate migrations or bypass production guards.
- #210: old-view parity and dependency proof before removing compatibility or duplicated paths. Explicitly record exceptions.
- #212–#213: exact candidate on isolated Railway staging, real browser and PostgreSQL, both member and employee journeys, failure/recovery, negative cross-member/scope tests, synthetic settlement, reconciliation, backup/restore, and rollback evidence. Record exact commit/runtime, test steps/counts, skips, remaining decisions and independent review. A passing fixture-browser test alone is insufficient.

No custom domain change, production service deployment, live data access/migration, funds, actual inventory, messaging, or production auth enablement in this slice.
