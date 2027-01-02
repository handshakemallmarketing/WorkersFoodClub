# WFC-CONS-006 G1 supplier/quote evidence — G1a characterization (#225)

Bounded increment under issue #225, coordinated on #200. Base main
`cae9b884a919911f501b74b225266879e91d8476` (#244 accepted and source-merged;
#241 and #242 already merged). This increment adds characterization tests and
this evidence only: no runtime gate, supplier/quote model, schema, config,
financial change, procurement policy, live data, merge, or deployment. It does
not close #225, certify G1, or make any integrated demand-driven claim;
#205/#206 remain open for demand-driven claims and #226 owns
purchase-order/receiving behavior.

## Binding boundary applied

Owner directive, 1 January 2027 (issue #225 body; coordinator release on
#200/#225): WorkersFoodClub is the merchant and sole member-facing commercial
counterparty; suppliers deal with WorkersFoodClub internally, not members.

- Member discovery, clearly nonbinding previews, and demand aggregation must
  not depend on supplier qualification, a current supplier quote, or verified
  procurement landed cost.
- Committable member sales need governed member-facing price/terms,
  capacity/availability evidence appropriate to the sales model, and existing
  financial/fulfillment protections. Already-held eligible stock may support
  a sale without a fresh RFQ, where that behavior is actually implemented.
- New supplier purchases are internal procurement: applicable supplier
  qualification, a comparable valid quote or approved sourcing terms,
  normalized quantities, defensible cost, approvals, and demand qualification
  where existing policy requires it.
- Supplier credentials, quotes, terms, private margins, and landed cost are
  never member-facing. No unsupported savings, availability, price, policy, or
  owner is invented.

The earlier read-only G1 inventory's proposed universal publication gate was
superseded by this boundary and is not implemented or tested as a gate here.

## Existing behavior characterized

`tests/node/api-supplier-quote-225.test.mjs` invokes existing real
handlers/modules with synthetic data and injected SQL only. No production
handler database, credential, supplier, or member transaction is touched.

| Case | Real surface | Characterized result |
| --- | --- | --- |
| Nonbinding preview without supplier/quote | `api/member-offers.js` GET with injected rows | `COMING_SOON` offer is visible with null price/currency and its interest count; an `OPEN` offer carries its governed member price |
| Supplier privacy at the member boundary | `api/member-offers.js` row mapping | A truly supplier-free preview row proves absence; supplier/quote/landed-cost/margin fields injected on a second row (snake_case, sentinel values) are dropped, with normalized key spellings and sentinel values asserted absent from the response, and no supplier/quote/purchase-order table is read |
| Member write/missing-database negatives | `api/member-offers.js` | `POST` is `405` with `Allow: GET`; missing database configuration is `503 DATABASE_URL_MISSING` |
| Demand interest without supplier/quote | `api/offer-intent.js` guest POST, injected SQL | Interest in a `COMING_SOON` preview is recorded as non-commitment evidence with the generic reply; no supplier/quote/purchase-order/landed-cost authority is consulted |
| Closed-offer negative | `api/offer-intent.js` | A `CLOSED` offer returns `409 OFFER_NOT_OPEN` and stores no lead or intent |
| Operator catalog method boundary | `api/catalog-offers.js` | An unsupported method is refused `405` before catalog work. Authenticated operator publication itself is not exercised here because that handler has no injected-SQL seam; existing catalog tests cover its field rules |
| Procurement permission vocabulary | `lib/workforce-domains.js` | `procurement:suppliers.manage`, `procurement:rfq.manage`, `procurement:po.manage`, and `procurement:po.approve` are named capabilities, distinct from `operator:catalog.manage`. This proves vocabulary only, not a runtime behind it |
| Governed member offer, no supplier field | `packages/catalog` `InMemoryCatalog` | A member offer publishes from a versioned specification, retained price evidence, and a policy version, with no supplier/quote/landed-cost field; it is executable only inside its validity window; duplicate offer IDs are refused |
| Comparable specification evidence | `packages/catalog` | Unknown price evidence, missing evidence, missing policy version, evidence for a different specification, and evidence recorded against a superseded specification version are each refused with distinct errors; specification versions must advance |
| Unit comparability | `packages/kernel` quantity helpers | Same-unit quantities add exactly; `bag` versus `kg` raises `UNIT_MISMATCH`. No pack/unit conversion authority is invented |
| Governed savings benchmark | `packages/economics` `InMemoryEconomicsLedger` | A benchmark valuation must be comparable in specification, quantity amount **and unit**, place, and service level; must be `EXECUTABLE`, inside its validity window, and cite governed evidence. Each failure is refused distinctly |
| Exact savings, incomparable refused | `packages/economics` | Comparable benchmark/member outlay yields exact integer-minor savings and basis points; a member quantity in a different unit is refused as incomparable |
| Existing cost-basis ledger | `packages/economics` | Declared, evidenced cost components sum exactly in integer minor units; unevidenced, cross-currency, and empty component sets are refused rather than zero-filled. This is the existing in-memory ledger, not a quote-to-landed-cost calculation |

## What is not implemented (explicit future acceptance cases)

The following are recorded as missing at base main, not as passing tests and
not simulated with mock decisions. A source search of `api/`, `lib/`,
`packages/*/src`, and `config/` at base main found supplier/procurement terms
only as permission vocabulary in `lib/workforce-domains.js` (plus a scope
prefix check in `lib/application-principal-binding.js`); no supplier, RFQ,
quotation, or purchase-order runtime was found behind that vocabulary.

1. **Supplier qualification (internal procurement):** no supplier entity,
   qualification status/expiry, evidence, category/specification scope,
   capacity/terms, suspension, or qualifying actor authority. Future
   acceptance: an unqualified, expired, or suspended supplier blocks the
   internal sourcing/purchase-order transition, never member discovery.
2. **RFQ/quotation:** no RFQ, quote, minimum order quantity, quote expiry,
   lead time, delivery terms, currency/tax/freight breakdown,
   version/supersession, or acceptance lineage. Future acceptance: an
   expired, superseded, or incomparable quote blocks internal commitment;
   a member preview remains publishable without any quote.
3. **Normalization:** specifications carry name/base unit; offer unit is free
   text on the durable preview offer. There is no grade/attribute taxonomy,
   pack-size model, unit-conversion table, tolerance, or equivalence rule.
   Future acceptance: quantities are normalized to the specification base
   unit before any minimum-order/capacity comparison, unknown units are
   rejected rather than coerced, and conversion provenance is retained.
4. **Quote-to-landed cost:** cost-kind taxonomy and an in-memory cost-basis
   ledger exist, but there is no calculation from a supplier quote (price,
   freight, tax, handling, shrink/risk) to a persisted, comparable landed
   cost, and no comparative quote ranking. Future acceptance: explicitly
   not-applicable components are distinguished from missing evidence,
   integer/rational rounding is defined, and cost lineage cites the exact
   quote and specification versions.
5. **Internal approvals and demand qualification:** no sourcing approval
   transition exists to test. Future acceptance: missing approval, or
   applicable unqualified demand under existing policy (#205/#206), blocks
   the internal purchase, not member previews or interest.
6. **Stocked-sale path:** this increment does not claim an eligible-stock
   sale path, because no stocked-sale behavior was exercised end to end
   here. Future acceptance: already-held eligible stock supports a governed
   member sale under existing stock/terms/financial controls without a fresh
   RFQ, with supplier terms still private.
7. **Persistence and ownership:** catalog/economics packages characterized
   here are in-memory; the durable member offer is the preview offer.
   Accountable owners for supplier/quote/cost authority remain unresolved
   (consistent with #240) and are not invented here.

## Evidence limits

- Characterization of existing behavior only; green tests here do not prove
  production, hosted, commercial, or G1 readiness, and do not authorize
  activation, deployment, live data, or supplier activity.
- Injected-SQL handler tests prove handler mapping and query selection, not
  database schema, row-level security, or hosted behavior.
- In-memory package tests prove domain rules in those packages, not durable
  persistence or integration with the preview offer.
- Exact-head CI and independent review results for this candidate are
  reported on #225/#200 with the candidate SHA; this document is written
  before those results and does not claim them.
