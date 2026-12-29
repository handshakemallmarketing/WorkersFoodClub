# Customer Acquisition Integration Specification (draft)

Status: skeleton. The detailed work is in `docs/acquisition/` (merged with #187): audit, traceability, design, registers and the survey exposure assessment. This file only places acquisition inside the consolidation set.

## Lifecycle
1 prospect discovery → 2 invitation/referral attribution → 3 pre-order buying-intent survey → 4 segmentation → 5 purchasing-pattern analysis → 6 product demand → 7 inventory planning → 8 targeted outreach → 9 onboarding → 10 first order → 11 repeat orders → 12 retention/referral measurement.

## Distinct states (must never be conflated)
survey participation · expressed purchase interest · verified customer identity · membership · order commitment · qualified demand · completed purchase. Each has its own record, owner and evidence rule.

## To do (read-only first)
- Done on the recovery branch: the deployed source and D1 schema were read, and the HTML assets are verified byte for byte (see `docs/acquisition/CAI-001B-EXPOSURE.md`). Remaining: open the code PR and decide a deployment path.
- Economic rules: the owner directed only the GH₵10 airtime reward, subject to eligibility controls. The GH₵4 referral reward and any budget cap are not authorized (`docs/acquisition/REGISTERS.md`). Preserve this; do not change it.
- Specify consent, privacy notice, retention, referral-fraud, duplicate-participation and attribution audit requirements.
- Specify the backoffice view of survey intelligence (preferences, demand, acquisition cost, conversion) with explicit authorization, validation, audit and tests for any mutation.
