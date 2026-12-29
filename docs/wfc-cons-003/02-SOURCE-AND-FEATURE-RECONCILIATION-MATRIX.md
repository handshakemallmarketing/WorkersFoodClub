# Source and Feature Reconciliation Matrix

Method: file-level and patch comparison against `main`; refreshed after #185 and #187 merged (`main` `3c261fe`). Evidence level DO unless noted.

| Activity | Purpose | Owner | Unique vs `main` | Overlap | Review / cert | Integration order |
|---|---|---|---|---|---|---|
| `railway-move` (`b2dd995`) | Original Railway move, backup jobs, WIP Worker port | prior Claude session | **None.** `backup/*`, runbook, spec and plan are byte-identical on `main`; `worker-app/` superseded by #184 | #181, #183, #184 | n/a | Retire; keep branch as historical evidence (do not delete) |
| #183 / #184 (merged) | Railway reconciliation; Worker v42 consolidated | merged | n/a | n/a | merged | done |
| #185 `feat/backoffice-foundation` `6dbaa5d` | Read-only people, things, relationships, audit, search | owner repository | Backoffice | Base of #186 | **Merged** `fa03a7d`. CI green; independent exact-head approval; hosted evidence by inclusion in `e8fe6ce` (D-01) | done |
| #186 `feat/integrated-public-experience` `19e0f4d` | Single homepage, sign-in chooser, shared nav, safe redirects | UV | Public experience | Based on #185; overlaps member session client | CI green; review UV | 2nd, retarget to `main` after #185 |
| #187 `docs/cai-001a-audit` | Acquisition requirements, capability audit, exposure assessment | owner repository | Docs only | Overlaps workstream C | **Merged** `3c261fe`; CI green | done |
| `feat/cai-001b-survey-recovery` | Recover survey source into GitHub | owner repository | Worker source, tests, schema baseline | Overlaps deployed survey Worker v5 | CI green; independent review pending | code PR next |
| `fix/survey-preference-bounds` | Survey fix | UV | UV | UV | UV | Inspect |
| 230+ other branches (`business-logic-v2/*`, `sw1-*`, `a0/*`, `backup/*`, `claude/*`) | Historical | various | Not yet classified | | | Classify in a later pass |

Open items: classify the remaining branches by merged/unmerged and last activity; confirm owners.
