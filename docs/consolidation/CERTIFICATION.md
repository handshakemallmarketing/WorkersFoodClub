# WFC-184 certification record

> **Status update after the merge (squash commit `cc03c66f`).** PR #184 was merged on the owner's explicit approval at head `bcb8b4cb`, "for integration and supervised UAT, accepting the documented provisional rollback evidence". That approval is an **owner-approved exception** to gate G14. It is not evidence that an independent review took place, and no independent human review is recorded. G17 remains **PROVISIONAL**: the rollback was exercised on the test environment, but the hosted functional check of the rolled-back candidate has not been run. Production deployment, DNS cutover, real authentication activation, live transactions and customer communications were not authorized by that approval.

**Certification state: HOSTED VERIFIED — AWAITING INDEPENDENT (HUMAN) APPROVAL.** Not "CERTIFIED — READY FOR MERGE": gate G14 (an independent reviewer's approval on the PR) is not met, and G17 is provisional (see below). PR #184 is not merged.

## Integrated application milestone (PR #185 and PR #186): verdict

**NOT CERTIFIED — DEFECTS OPEN.** The independent reviewer (`basetrustlayer`) approved PR #185 at `9a4f2d1e` and requested changes on PR #186 at `ea1aa199` with three reproduced P2 findings (account-switch cookie race, vacuous required-variable preflight, understated containment description). Fixes are in `26fb324ad928a998f86429774905dbaf3a041835`; the findings stay open until the reviewer confirms them, and passing tests do not close them. The hosted verification of `c0b28891` (request 6) does not cover the changed session code: a new hosted run for `26fb324ad928a998f86429774905dbaf3a041835` is prepared (`HOSTED_EVIDENCE.md`, request 7) and not approved. Owner-only items are unchanged.
