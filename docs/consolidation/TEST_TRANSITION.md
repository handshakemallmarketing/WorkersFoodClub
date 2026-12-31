# Railway test service: transition from the consolidation branch to main

Not executed. Retargeting and deployment need separate approval, and must not happen during active UAT.

Current (verified read-only): project `985c07e4-05ae-4f4d-80cb-3f5d58f2ff97`, test environment `ba7d32c1-670f-44a1-89f6-42a1b0eb6c7a`, service `web` `bfbb43cb-c634-4145-b1a6-22a12e9af2c8`; source branch `integration/workersfoodclub-consolidation`; deployment `4feef567-0b6c-4917-a14d-fdaf4c7ba27c` SUCCESS at `bcb8b4cbdf5738a0dfef2cefe0d8da58c92706ea`; no staged changes. `main` is `cc03c66f` (squash of the same tree, plus nothing deployed).

Desired: source branch `main`, deployed SHA equal to the then-current main head.

Expected behaviour: connecting a new source is staged, accepting it triggers one build of the branch head (observed earlier: head, not a pinned commit). Variables, domain, volume and the gate stay as they are; verify the variable list is unchanged before and after.

Preconditions: UAT sign-off by the owner; no open UAT session; main head contains the backoffice PR if it is to be tested.

Verification: deployed SHA equals main head; gate answers 401 without password; run the existing hosted certifier (`scripts/certify-hosted.mjs`) with a temporary runner; cleanup `remaining: 0`.

Rollback: Railway keeps removed deployments rollback-capable (`22746c3b`, `85990e7b`, `cef2d361`); alternatively reconnect the source to `integration/workersfoodclub-consolidation` and redeploy `bcb8b4cb`. Database migrations already applied are additive; a rollback of code does not undo them.

## Enterprise recovery staging transition condition (2026-12-30)

Earlier deployment metadata is historical; verify actual current environment privately. After reviewed dependencies and exact-head tests, freeze one combined candidate with #218/#219/#220 and canonical acquisition/catalog/stock/checkout/settlement slices. Prepare a separately authorized isolated Railway test transition against synthetic data, record exact runtime/config/migration identities, execute E2–E8 in [enterprise recovery baseline](WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md), restore/rollback and record evidence. Do not deploy on an old preview pin, reassign service during active UAT, touch Live, or claim a fixture browser check equals hosted proof.
