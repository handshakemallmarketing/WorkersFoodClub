import assert from 'node:assert/strict';
import test from 'node:test';
import memberOffers from '../../api/member-offers.js';
import offerIntent from '../../api/offer-intent.js';
import catalogOffers from '../../api/catalog-offers.js';
import { GENERIC_REPLY } from '../../lib/offer-intent-policy.js';
import {
  WORKFORCE_CAPABILITIES,
  capabilitiesForDomain,
  isKnownWorkforceCapability,
} from '../../lib/workforce-domains.js';
import { asId, addQuantity, money, quantity, sameUnit } from '../../dist/packages/kernel/src/index.js';
import { InMemoryCatalog } from '../../dist/packages/catalog/src/index.js';
import { InMemoryEconomicsLedger } from '../../dist/packages/economics/src/index.js';

// WFC-CONS-006 G1a (#225) characterization evidence.
//
// Owner boundary (2027-01-01): WorkersFoodClub is the merchant facing
// members; suppliers deal with WorkersFoodClub internally. Nonbinding member
// discovery/preview/demand therefore needs no supplier, quotation, or landed
// cost, while internal procurement is where supplier qualification, quotes,
// cost basis, and approvals belong.
//
// These tests invoke only existing real handlers/modules with synthetic data
// and injected SQL. They add no runtime gate and do not model suppliers or
// quotes. Missing internal sourcing/purchase-order behavior is recorded as
// unimplemented in docs/remediation/WFC-CONS-006-G1-SUPPLIER-QUOTE-EVIDENCE.md,
// not simulated here as a passing mock decision.

function response() {
  const out = { statusCode: null, body: null, headers: {} };
  return {
    out,
    setHeader(name, value) { out.headers[name] = value; },
    status(code) { out.statusCode = code; return this; },
    json(body) { out.body = body; return this; },
  };
}

// Normalized (lowercase, separators stripped) so snake_case, camelCase, and
// kebab-case spellings of the same private field are all rejected.
const SUPPLIER_SENSITIVE_KEYS = new Set([
  'supplier', 'supplierid', 'suppliername', 'quote', 'quoteid', 'quotation',
  'landedcost', 'landedcostminor', 'costbasis', 'margin', 'marginbps',
  'purchaseorder', 'rfq',
]);

const normalizeKey = (key) => key.toLowerCase().replace(/[_-]/g, '');

function assertNoSupplierSensitiveKeys(value, path = 'body') {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoSupplierSensitiveKeys(item, `${path}[${index}]`));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, nested] of Object.entries(value)) {
    assert.ok(!SUPPLIER_SENSITIVE_KEYS.has(normalizeKey(key)),
      `${path}.${key} must not be member-facing`);
    assertNoSupplierSensitiveKeys(nested, `${path}.${key}`);
  }
}

test('G1a member preview: COMING_SOON and OPEN offers are visible with no supplier or quote, and extra supplier fields never leak', async () => {
  const queries = [];
  const sql = async (strings) => {
    const text = strings.join('?');
    queries.push(text);
    if (text.includes('FROM preview_member_offer')) {
      return [
        {
          offer_id: 'offer:g1a-preview', name: 'Synthetic preview rice',
          description: 'Nonbinding preview only', unit_quantity: 25, unit: 'kg',
          price_minor: null, currency: null, fulfillment_method: 'PICKUP',
          status: 'COMING_SOON', sort_order: 1, min_order_quantity: null,
          max_order_quantity: null, campaign_capacity: null,
          updated_at: '2027-01-01T00:00:00Z',
          // Truly supplier-free row: no supplier, quote, landed-cost, or
          // margin field exists here at all, proving absence.
        },
        {
          offer_id: 'offer:g1a-open', name: 'Synthetic open rice',
          description: 'Governed member terms', unit_quantity: 25, unit: 'kg',
          price_minor: 50000, currency: 'GHS', fulfillment_method: 'PICKUP',
          status: 'OPEN', sort_order: 2, min_order_quantity: 1,
          max_order_quantity: 4, campaign_capacity: 40,
          updated_at: '2027-01-01T00:00:00Z',
          // Deliberately injected private fields with sentinel values: the
          // member handler must drop internal procurement data rather than
          // pass rows through, proving redaction.
          supplier_id: 'supplier:sentinel-g1a', quote_id: 'quote:sentinel-g1a',
          landed_cost_minor: 987654321, margin_bps: 8765,
        },
      ];
    }
    if (text.includes('FROM offer_intent_response')) {
      return [{ offer_id: 'offer:g1a-preview', n: 3 }];
    }
    throw new Error(`UNEXPECTED_QUERY: ${text}`);
  };

  const res = response();
  await memberOffers({ method: 'GET', headers: {} }, res, { sql });

  assert.equal(res.out.statusCode, 200);
  assert.equal(res.out.body.offers.length, 2);
  const [preview, open] = res.out.body.offers;
  assert.equal(preview.status, 'COMING_SOON');
  assert.equal(preview.priceMinor, null, 'a nonbinding preview may exist with no price');
  assert.equal(preview.currency, null);
  assert.equal(preview.interestCount, 3);
  assert.equal(open.status, 'OPEN');
  assert.equal(open.priceMinor, 50000);
  assert.equal(open.currency, 'GHS');
  assertNoSupplierSensitiveKeys(res.out.body);
  const serialized = JSON.stringify(res.out.body);
  for (const sentinel of ['supplier:sentinel-g1a', 'quote:sentinel-g1a', '987654321', '8765']) {
    assert.ok(!serialized.includes(sentinel), `sentinel ${sentinel} must not leak`);
  }
  assert.ok(queries.every((q) => !/supplier|quotation|purchase_order/i.test(q)),
    'member preview reads no supplier/quote/purchase-order table');
});

test('G1a member preview: writes are refused and a missing database fails closed', async () => {
  const write = response();
  await memberOffers({ method: 'POST', headers: {} }, write, { sql: async () => [] });
  assert.equal(write.out.statusCode, 405);
  assert.equal(write.out.headers.Allow, 'GET');

  const missing = response();
  await memberOffers({ method: 'GET', headers: {} }, missing, { env: {} });
  assert.equal(missing.out.statusCode, 503);
  assert.equal(missing.out.body.error, 'DATABASE_URL_MISSING');
});

function intentSql(offerStatus) {
  const calls = [];
  const sql = async (strings, ...values) => {
    const text = strings.join('?');
    calls.push({ text, values });
    if (text.includes('record_offer_intent_rate_limit')) return [{ allowed: true }];
    if (text.includes('FROM preview_member_offer')) {
      return offerStatus ? [{ status: offerStatus }] : [];
    }
    if (text.includes('INSERT INTO guest_intent_lead')) {
      return [{ lead_id: 'lead:g1a', verified_at: null }];
    }
    if (text.includes('INSERT INTO offer_intent_response')) return [{ response_id: 'intent:g1a' }];
    if (text.includes("SET state='REVOKED'")) return [];
    if (text.includes('INSERT INTO guest_intent_challenge')) return [{ challenge_id: 'challenge:g1a' }];
    throw new Error(`UNEXPECTED_QUERY: ${text}`);
  };
  sql.calls = calls;
  return sql;
}

const intentOptions = (sql) => ({
  env: { APP_ENV: 'preview' },
  sql,
  code: 123456,
  deliverChallenge: async () => {},
  now: Date.parse('2027-01-01T00:00:00Z'),
});

test('G1a demand interest: a guest may register nonbinding interest in a COMING_SOON preview with no supplier or quote consulted', async () => {
  const sql = intentSql('COMING_SOON');
  const res = response();
  await offerIntent(
    { method: 'POST', headers: {}, body: { offerId: 'offer:g1a-preview', name: 'Synthetic Guest', phone: '024 123 4567', quantity: 2 } },
    res,
    intentOptions(sql),
  );
  assert.equal(res.out.statusCode, 200);
  assert.deepEqual(res.out.body, GENERIC_REPLY);
  assert.ok(sql.calls.some((c) => c.text.includes('INSERT INTO offer_intent_response')),
    'interest is recorded as non-commitment evidence');
  assert.ok(sql.calls.every((c) => !/supplier|quotation|purchase_order|landed/i.test(c.text)),
    'demand collection consults no supplier/quote/purchase-order authority');
});

test('G1a demand interest: a CLOSED offer takes no interest and stores nothing', async () => {
  const sql = intentSql('CLOSED');
  const res = response();
  await offerIntent(
    { method: 'POST', headers: {}, body: { offerId: 'offer:g1a-closed', name: 'Synthetic Guest', phone: '024 123 4567', quantity: 1 } },
    res,
    intentOptions(sql),
  );
  assert.equal(res.out.statusCode, 409);
  assert.equal(res.out.body.error, 'OFFER_NOT_OPEN');
  assert.ok(!sql.calls.some((c) => /INSERT INTO (guest_intent_lead|offer_intent_response)/.test(c.text)));
});

test('G1a operator catalog boundary: unsupported methods are refused before any catalog work', async () => {
  const res = response();
  await catalogOffers({ method: 'PUT', headers: {}, body: {} }, res);
  assert.equal(res.out.statusCode, 405);
  assert.equal(res.out.body.error, 'METHOD_NOT_ALLOWED');
  assert.equal(res.out.headers.Allow, 'GET, POST, PATCH, DELETE');
});

test('G1a procurement vocabulary exists, and is distinct from catalog management', () => {
  // This proves only that the permission vocabulary is named today. It does
  // not prove a supplier/RFQ/purchase-order runtime exists behind it; the
  // evidence document records that runtime as missing.
  for (const capability of [
    'procurement:suppliers.manage',
    'procurement:rfq.manage',
    'procurement:po.manage',
    'procurement:po.approve',
  ]) {
    assert.equal(isKnownWorkforceCapability(capability), true, capability);
    assert.equal(WORKFORCE_CAPABILITIES[capability].domain, 'PROCUREMENT_INVENTORY');
  }
  assert.equal(WORKFORCE_CAPABILITIES['operator:catalog.manage'].function, 'catalog');
  assert.ok(capabilitiesForDomain('PROCUREMENT_INVENTORY').includes('operator:catalog.manage'));
  assert.equal(isKnownWorkforceCapability('procurement:supplier.quote.accept'), false,
    'no invented quote-acceptance capability is claimed');
});

const id = (value) => asId(value);

function catalogFixture() {
  const catalog = new InMemoryCatalog();
  const specificationId = id('spec:g1a-rice');
  catalog.publishSpecification({ id: specificationId, version: 1, name: 'Synthetic rice', baseUnit: 'kg' });
  catalog.publishListing({
    listingId: 'listing:g1a-rice', sku: 'G1A-RICE', specificationId,
    displayName: 'Synthetic rice', active: true,
  });
  catalog.recordPriceObservation({
    evidenceId: id('evidence:g1a-market'), specificationId,
    price: money(60000n, 'GHS'), basis: quantity(25, 'kg'),
    place: 'Synthetic retail', observedAt: '2027-01-01T08:00:00Z',
    transactionLevel: 'RETAIL', conditions: ['cash'],
  });
  return { catalog, specificationId };
}

const memberOffer = (specificationId, overrides = {}) => ({
  id: id('offer:g1a-catalog'),
  offerorId: id('participant:workersfoodclub'),
  specificationId,
  quantity: quantity(25, 'kg'),
  memberPrice: money(50000n, 'GHS'),
  priceBasis: quantity(25, 'kg'),
  pickupPlace: 'pickup:g1a',
  validFrom: '2027-01-02T08:00:00Z',
  validUntil: '2027-01-03T08:00:00Z',
  priceEvidenceIds: [id('evidence:g1a-market')],
  policyVersions: ['offer-policy:g1a-v1'],
  ...overrides,
});

test('G1a catalog: a governed member offer publishes from specification, price evidence, and policy, with no supplier or quote field', () => {
  const { catalog, specificationId } = catalogFixture();
  const offer = catalog.publishMemberOffer(memberOffer(specificationId));
  assert.equal(offer.memberPrice.minor, 50000n);
  assert.ok(!('supplierId' in offer) && !('quoteId' in offer) && !('landedCost' in offer));
  assert.equal(catalog.isOfferExecutable(offer.id, '2027-01-02T12:00:00Z'), true);
  assert.equal(catalog.isOfferExecutable(offer.id, '2027-01-04T12:00:00Z'), false,
    'truthful validity: an expired offer is not executable');
  assert.equal(catalog.getOfferSpecification(offer.id).version, 1);
  assert.throws(
    () => catalog.publishMemberOffer(memberOffer(specificationId)),
    /OFFER_ID_DUPLICATE/,
  );
});

test('G1a catalog comparability: price evidence must exist, match the specification, and match its current version', () => {
  const { catalog, specificationId } = catalogFixture();
  assert.throws(
    () => catalog.publishMemberOffer(memberOffer(specificationId, {
      id: id('offer:g1a-unknown-evidence'),
      priceEvidenceIds: [id('evidence:g1a-missing')],
    })),
    /OFFER_PRICE_EVIDENCE_UNKNOWN/,
  );
  assert.throws(
    () => catalog.publishMemberOffer(memberOffer(specificationId, {
      id: id('offer:g1a-no-evidence'), priceEvidenceIds: [],
    })),
    /OFFER_PRICE_EVIDENCE_REQUIRED/,
    'unsupported member pricing cannot publish without price evidence',
  );
  assert.throws(
    () => catalog.publishMemberOffer(memberOffer(specificationId, {
      id: id('offer:g1a-no-policy'), policyVersions: [],
    })),
    /OFFER_POLICY_VERSION_REQUIRED/,
  );

  const otherSpecificationId = id('spec:g1a-other');
  catalog.publishSpecification({ id: otherSpecificationId, version: 1, name: 'Other', baseUnit: 'kg' });
  assert.throws(
    () => catalog.publishMemberOffer(memberOffer(otherSpecificationId, {
      id: id('offer:g1a-spec-mismatch'),
    })),
    /OFFER_PRICE_EVIDENCE_SPEC_MISMATCH/,
    'evidence for a different specification is not comparable',
  );

  catalog.publishSpecification({ id: specificationId, version: 2, name: 'Synthetic rice v2', baseUnit: 'kg' });
  assert.throws(
    () => catalog.publishMemberOffer(memberOffer(specificationId, {
      id: id('offer:g1a-stale-version'),
    })),
    /OFFER_PRICE_EVIDENCE_SPEC_VERSION_MISMATCH/,
    'evidence recorded against a superseded specification version is not comparable',
  );
  assert.throws(
    () => catalog.publishSpecification({ id: specificationId, version: 2, name: 'Again', baseUnit: 'kg' }),
    /SPECIFICATION_VERSION_NOT_ADVANCED/,
  );
});

test('G1a units: quantities compare only within the same unit; no bag-to-kg conversion is invented', () => {
  assert.deepEqual(addQuantity(quantity(12.5, 'kg'), quantity(12.5, 'kg')), quantity(25, 'kg'));
  assert.throws(() => sameUnit(quantity(1, 'bag'), quantity(25, 'kg')), /UNIT_MISMATCH/);
  assert.throws(() => addQuantity(quantity(1, 'bag'), quantity(25, 'kg')), /UNIT_MISMATCH/);
  assert.throws(() => quantity(-1, 'kg'), /QUANTITY_INVALID/);
});

function economicsFixture() {
  const ledger = new InMemoryEconomicsLedger();
  const specificationId = id('spec:g1a-rice');
  const obligationId = id('obligation:g1a');
  const method = {
    id: 'benchmark:g1a', version: 1, purpose: 'MEMBER_SAVINGS', specificationId,
    quantity: quantity(25, 'kg'), place: 'Synthetic retail', serviceLevel: 'pickup',
    transactionLevel: 'RETAIL', validFrom: '2027-01-01T00:00:00Z',
    validUntil: '2027-01-10T00:00:00Z', normalizationRuleVersion: 'normalization:g1a-v1',
    availabilityRuleVersion: 'availability:g1a-v1',
    observationEvidenceIds: [id('evidence:g1a-market')],
    definedAt: '2027-01-01T00:00:00Z',
  };
  const valuation = {
    id: 'valuation:g1a', benchmarkId: method.id, benchmarkVersion: 1, obligationId,
    specificationId, quantity: quantity(25, 'kg'), place: method.place,
    serviceLevel: 'pickup', availability: 'EXECUTABLE',
    comparableValue: money(60000n, 'GHS'), evaluatedAt: '2027-01-02T00:00:00Z',
    evidenceIds: [id('evidence:g1a-market')],
  };
  return { ledger, method, valuation, specificationId, obligationId };
}

test('G1a savings evidence: only a comparable, executable, in-window, governed benchmark may value savings', () => {
  const { ledger, method, valuation } = economicsFixture();
  ledger.defineBenchmark(method);

  assert.throws(
    () => ledger.recordBenchmarkValuation({ ...valuation, id: 'valuation:g1a-bag', quantity: quantity(25, 'bag') }),
    /BENCHMARK_COMPARABILITY_MISMATCH/,
    'same amount in a different unit is not comparable',
  );
  assert.throws(
    () => ledger.recordBenchmarkValuation({ ...valuation, id: 'valuation:g1a-unavailable', availability: 'UNAVAILABLE' }),
    /BENCHMARK_NOT_EXECUTABLE/,
  );
  assert.throws(
    () => ledger.recordBenchmarkValuation({ ...valuation, id: 'valuation:g1a-late', evaluatedAt: '2027-01-11T00:00:00Z' }),
    /BENCHMARK_VALUATION_INVALID/,
    'an expired benchmark window supports no savings claim',
  );
  assert.throws(
    () => ledger.recordBenchmarkValuation({ ...valuation, id: 'valuation:g1a-ungoverned', evidenceIds: [id('evidence:g1a-outside')] }),
    /BENCHMARK_EVIDENCE_OUTSIDE_GOVERNED_SET/,
  );
  assert.throws(
    () => ledger.recordBenchmarkValuation({ ...valuation, id: 'valuation:g1a-no-evidence', evidenceIds: [] }),
    /BENCHMARK_VALUATION_EVIDENCE_REQUIRED/,
  );

  const recorded = ledger.recordBenchmarkValuation(valuation);
  assert.equal(recorded.comparableValue.minor, 60000n);
});

test('G1a savings: comparable member outlay yields exact integer savings; incomparable quantity is refused', () => {
  const { ledger, method, valuation, specificationId, obligationId } = economicsFixture();
  ledger.defineBenchmark(method);
  ledger.recordBenchmarkValuation(valuation);
  const memberEconomics = {
    id: 'member-economics:g1a', obligationId,
    participantId: id('participant:g1a-member'), specificationId,
    quantity: quantity(25, 'kg'), place: method.place, serviceLevel: 'pickup',
    goodsOutlay: money(50000n, 'GHS'), mandatoryCharges: money(1000n, 'GHS'),
    refundApplied: money(0n, 'GHS'),
    economicEvidenceIds: [id('evidence:g1a-payment')],
    realizedAt: '2027-01-02T12:00:00Z', substitutionEvidenceIds: [],
  };
  ledger.recordFulfilledMemberEconomics(memberEconomics);
  const savings = ledger.calculateSavings({
    id: 'savings:g1a', benchmarkValuationId: valuation.id,
    memberEconomicsId: memberEconomics.id, calculatedAt: '2027-01-02T13:00:00Z',
  });
  assert.equal(savings.comparableMemberOutlay.minor, 51000n);
  assert.equal(savings.absoluteSavings.minor, 9000n);
  assert.equal(savings.benchmarkRelativeBasisPoints, 1500n);

  ledger.recordFulfilledMemberEconomics({
    ...memberEconomics, id: 'member-economics:g1a-bag', quantity: quantity(25, 'bag'),
  });
  assert.throws(
    () => ledger.calculateSavings({
      id: 'savings:g1a-bag', benchmarkValuationId: valuation.id,
      memberEconomicsId: 'member-economics:g1a-bag', calculatedAt: '2027-01-02T13:00:00Z',
    }),
    /SAVINGS_COMPARABILITY_MISMATCH/,
  );
});

test('G1a existing cost basis: declared components sum exactly, and unevidenced or cross-currency components are refused', () => {
  // This characterizes the existing in-memory cost-basis ledger only. It is
  // not a quote-to-landed-cost calculation and creates no procurement right.
  const { ledger, obligationId } = economicsFixture();
  const basis = ledger.recordCostBasis({
    id: 'cost-basis:g1a', obligationId, purpose: 'PROCUREMENT_DECISION',
    currency: 'GHS', methodVersion: 'cost-method:g1a-v1',
    components: [
      { kind: 'ACQUISITION', amount: money(40000n, 'GHS'), evidenceIds: [id('evidence:g1a-acquisition')] },
      { kind: 'INBOUND_LOGISTICS', amount: money(3000n, 'GHS'), evidenceIds: [id('evidence:g1a-freight')] },
      { kind: 'TAX', amount: money(500n, 'GHS'), evidenceIds: [id('evidence:g1a-tax')] },
    ],
    support: [],
    calculatedAt: '2027-01-02T00:00:00Z',
  });
  assert.equal(basis.riskAdjustedCost.minor, 43500n);
  assert.equal(basis.riskAdjustedCost.currency, 'GHS');

  assert.throws(
    () => ledger.recordCostBasis({
      id: 'cost-basis:g1a-unevidenced', obligationId, purpose: 'PROCUREMENT_DECISION',
      currency: 'GHS', methodVersion: 'cost-method:g1a-v1',
      components: [{ kind: 'ACQUISITION', amount: money(1n, 'GHS'), evidenceIds: [] }],
      support: [], calculatedAt: '2027-01-02T00:00:00Z',
    }),
    /COST_COMPONENT_INVALID/,
    'a missing-evidence component is refused, never silently zero-filled into a basis',
  );
  assert.throws(
    () => ledger.recordCostBasis({
      id: 'cost-basis:g1a-currency', obligationId, purpose: 'PROCUREMENT_DECISION',
      currency: 'GHS', methodVersion: 'cost-method:g1a-v1',
      components: [{ kind: 'ACQUISITION', amount: money(1n, 'USD'), evidenceIds: [id('evidence:g1a-usd')] }],
      support: [], calculatedAt: '2027-01-02T00:00:00Z',
    }),
    /COST_COMPONENT_INVALID/,
  );
  assert.throws(
    () => ledger.recordCostBasis({
      id: 'cost-basis:g1a-empty', obligationId, purpose: 'PROCUREMENT_DECISION',
      currency: 'GHS', methodVersion: 'cost-method:g1a-v1',
      components: [], support: [], calculatedAt: '2027-01-02T00:00:00Z',
    }),
    /COST_BASIS_INVALID/,
  );
});
