# Proposed replacement monitoring prompt (not installed; for approval)

Do not create, disable or modify any scheduled automation until the owner approves this text.

> Check WorkersFoodClub read-only and report only changes since the last check.
> 1. Backoffice draft PR: head SHA, review state, whether the exact head has passing `conformance` (and `falsify` where it applies), new comments.
> 2. Supervised UAT: any new evidence files under docs/consolidation, and whether any claim rests on CI alone.
> 3. Production gates in OPERATIONAL_GAPS.md and CERTIFICATION.md: list each as open, closed with evidence, or changed.
> 4. Drift: Railway test deployment SHA and source branch versus TEST_TRANSITION.md; Cloudflare worker `workersfoodclub` latest version versus 42 (`7535c8dd`); Vercel production deployment and whether crons run there; main branch protection state.
> 5. Security: new advisories, auth or permission changes in the diff, any exposed secret.
> Do not merge, deploy, change Railway/Cloudflare/Vercel/DNS, send email, or alter automations. Never present a green build as certification.
