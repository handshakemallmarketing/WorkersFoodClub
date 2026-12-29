# Source and Feature Reconciliation Matrix

Method: file-level and patch comparison against `main` `cc03c66`. Evidence level DO unless noted.

| Activity | Purpose | Owner | Unique vs `main` | Overlap | Review / cert | Integration order |
|---|---|---|---|---|---|---|
| `railway-move` (`b2dd995`) | Original Railway move, backup jobs, WIP Worker port | prior Claude session | **None.** `backup/*`, runbook, spec and plan are byte-identical on `main`; `worker-app/` superseded by #184 | #181, #183, #184 | n/a | Retire; keep branch as historical evidence (do not delete) |
| #183 / #184 (merged) | Railway reconciliation; Worker v42 consolidated | merged | n/a | n/a | merged | done |
| #185 `feat/backoffice-foundation` `6dbaa5d` | Read-only people, things, relationships, audit, search | UV (needs owner confirmation) | Backoffice | Base of #186 | CI green on conformance; hosted evidence not exact-head (D-01); independent review UV | 1st |
| #186 `feat/integrated-public-experience` `19e0f4d` | Single homepage, sign-in chooser, shared nav, safe redirects | UV | Public experience | Based on #185; overlaps member session client | CI green; review UV | 2nd, retarget to `main` after #185 |
| #187 `docs/cai-001a-audit` `4094209` | Acquisition requirements and capability audit | UV | Docs only | Overlaps workstream C | CI green | Any time (docs) |
| `feat/cai-001b-survey-recovery` `bf66e83` | Recover survey source into GitHub | UV; active today | 14 files, 5 commits | Overlaps deployed survey Worker v5 | UV | Before C work |
| `fix/survey-preference-bounds` | Survey fix | UV | UV | UV | UV | Inspect |
| 230+ other branches (`business-logic-v2/*`, `sw1-*`, `a0/*`, `backup/*`, `claude/*`) | Historical | various | Not yet classified | | | Classify in a later pass |

Open items: classify the remaining branches by merged/unmerged and last activity; confirm owners.
