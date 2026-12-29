# Exact-Commit Certification Package

A candidate is one 40-character SHA with CI, hosted run and independent review evidence for that exact SHA. Evidence for a different SHA is carried forward only with a written justification that the code is materially the same.

**Candidate: `e8fe6ce3237a1444e250e88d4c534a5576d468ed`** (hosted request 10, hosted verified).

| Evidence | #185 `6dbaa5d` (merged as `fa03a7d`) | #186 `19e0f4d` |
|---|---|---|
| CI | conformance and enrollment-contract success; the retired `Vercel` status failed and is not a required check | success |
| Hosted run on this exact SHA | none standalone; covered by inclusion in `e8fe6ce` (code byte-identical, no migration difference, see 01 D-01) | none on this SHA; differs from `e8fe6ce` in `docs/consolidation/*.md` only |
| Independent review of this head | approved at this head by a second reviewer | changes requested earlier; re-review in progress |

Conditions that would require another hosted run: a change to code, migrations or runtime configuration relative to `e8fe6ce`, or a change in the certification conditions.
