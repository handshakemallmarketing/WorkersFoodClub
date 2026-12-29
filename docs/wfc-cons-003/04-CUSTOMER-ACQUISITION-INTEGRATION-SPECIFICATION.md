# Customer Acquisition Integration Specification (draft)

Status: skeleton. No survey source or database content has been read by this workstream yet.

## Lifecycle
1 prospect discovery → 2 invitation/referral attribution → 3 pre-order buying-intent survey → 4 segmentation → 5 purchasing-pattern analysis → 6 product demand → 7 inventory planning → 8 targeted outreach → 9 onboarding → 10 first order → 11 repeat orders → 12 retention/referral measurement.

## Distinct states (must never be conflated)
survey participation · expressed purchase interest · verified customer identity · membership · order commitment · qualified demand · completed purchase. Each has its own record, owner and evidence rule.

## To do (read-only first)
- Hash and record the deployed `foodclub-survey` Worker source (v5) and its D1 schema; diff against `feat/cai-001b-survey-recovery` and the provenance claims in that branch.
- Read #187 for the approved economic rules (incentives, referrals, airtime, eligibility, expenditure). Preserve them; do not change them.
- Specify consent, privacy notice, retention, referral-fraud, duplicate-participation and attribution audit requirements.
- Specify the backoffice view of survey intelligence (preferences, demand, acquisition cost, conversion) with explicit authorization, validation, audit and tests for any mutation.
