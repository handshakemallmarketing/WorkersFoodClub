# Source and Feature Reconciliation Matrix

## WFC-CONS-005A snapshot (2026-12-30)

Main at inspection: `21c081f9b1cdb31cd7add57001259f44207e74c9`. The
following open heads are candidates, not part of this main baseline:

| PR | Head | Reconciliation boundary |
|---|---|---|
| #189 | `017d170c097a974732b1b1495568b85833f3dac1` | Payment evidence remediation replaces part of #163; not merged. |
| #194 | `ec9c51e25a6e30b7b75bc98c9aecc51f614377bb` | Draft stacked on #189; credit rule requires owner ratification. |
| #191 | `c04a955fe3638d1390d2771b6b54d58a55f9ed94` | Draft ownership and disaster-recovery observations, not an ownership assignment here. |
| #199 | `f412642372402aa3db5071888d0addc302e96a02` | Draft master-register and certification reconciliation; avoid duplicating its edits. |
| #163 | `d0cf4754491886f8aa8c14900f043eb481717789` | Superseded draft; residual obligations still require explicit disposition. |

The working file-level register is `feature-disposition-register.json`. It is
**incomplete**, not an operational-readiness or retirement decision. Run
`npm run features:report` for tracked executable/configuration surfaces lacking
entries and API handlers with no literal `/api/<filename>` reference in
`public` HTML or JavaScript. The latter is a coarse review queue: dynamic
references, aliases, workers, schedulers and external consumers are not
resolved by this heuristic. No candidate is a deletion decision.
`npm run features:check` fails until every discovered surface has a structured,
evidenced entry and every candidate has an evidenced review. This independent
gate is not yet part of conformance because the baseline is known incomplete.
The inventory is limited to the path and file types in the checker; documents,
external integrations, policies, environment ownership and runtime activity
still need individual review. `Unresolved` denotes unknown ownership, not an
assignment. Requirement status, code presence, local tests and historical
observations must not be confused with ratification or exact-head hosted proof.
No live operation is authorized.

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
