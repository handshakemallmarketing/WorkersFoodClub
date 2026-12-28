# Release control without Vercel

Status: **prepared, tested against a recorded transport, never executed.** Nothing here was run against Railway or production.

## What the Vercel-era workflows did, and the Railway equivalent

| Workflow (Vercel) | Vercel mechanism | Railway equivalent | State |
|---|---|---|---|
| `production-access-v2-containment` | write `PRODUCTION_APPLICATION_ACCESS_ENABLED=false` through the Vercel env API, rebuild and deploy, probe for 503 | `railway-production-access-containment.yml` → `scripts/railway-release-control.mjs contain` (durable OFF, optional exact-SHA redeploy, probe) | written, tested, not run |
| `production-access-v2-recovery-guard` | same OFF write plus rebuild after a failed recovery | same workflow (a run after a non-successful recovery is a manual dispatch; automatic `workflow_run` triggering is deliberately not wired) | written, tested, not run |
| `rc3-production-identity-config-preflight` | `vercel pull`, check variable names | `railway-identity-config-preflight.yml` → `require-names` (names only) | written, tested, not run |
| `production-access-v2-recovery`, `production-application-access-activation` | write ON and the authorized SHA, deploy, falsify, roll back | **deliberately not ported.** The repository policy (`railwayAuthorizationWriter` in `scripts/check-production-authorization-workflows.mjs`) says Railway approval is entered by hand: no workflow may write `PRODUCTION_APPLICATION_ACCESS_ENABLED` as on or the authorized SHA. That policy is unchanged. Enabling access on Railway stays a manual, owner-entered variable change; the Railway tool can verify it (names, exact running commit, boundary probes) but cannot set it | by design |
| `rc2-paystack-provider-rehearsal` | exercises a Vercel Preview URL | not ported; payments are sandbox only and no provider rehearsal is authorized | not authorized |

The old Vercel-targeted workflows are inert (Vercel is disconnected and must not be reconnected) and are left in the history as the record of the approval, expiry and rollback logic; retiring them is a separate, reviewed deletion once the owner confirms the Railway procedure for hand-entered approval.

## Properties kept
- **Exact target.** Project, environment, service and origin come from repository variables, never from workflow inputs. A retired host (`*.vercel.app`), an incomplete target, a non-HTTPS origin, or the Live environment used where it is forbidden stops the run before any write.
- **Exact candidate.** A 40-hex SHA only; a branch name is refused. After deploying, the commit of the running deployment is read back and must equal the SHA. (This is required because Railway deployed a branch tip instead of the pinned commit once in this project; see `HOSTED_EVIDENCE.md`.)
- **OFF first.** Containment writes durable OFF and proves it by readback before it deploys anything.
- **Fail closed.** Any API error, missing token, readback mismatch, unconfirmed deployment or unproven boundary ends the run with a failure.
- **No secrets in output.** Variable values are compared in memory and never printed; the preflight reports names only.
- **Executive approval and environment restriction.** The workflows run only by manual dispatch and only in the `production` GitHub environment, whose required reviewers are the approval gate. Expiry and the standing-authorization envelope belong to the activation and recovery workflows and are not ported yet.
- **Rollback and audit.** Every run writes its steps to the Actions log; rollback is another run with the previous known-good SHA.

## Needed from the owner before first use
Repository variables `RAILWAY_PROJECT_ID`, `RAILWAY_PRODUCTION_ENVIRONMENT_ID`, `RAILWAY_PRODUCTION_SERVICE_ID`, `PRODUCTION_BASE_URL`, `REQUIRED_IDENTITY_VARIABLE_NAMES` (the RC3 list: `OIDC_ISSUER,OIDC_AUDIENCE,OIDC_JWKS_URI,DATABASE_URL`); secret `RAILWAY_TOKEN` scoped to the production environment; and a supervised dry run (the workflow's first step performs reads only). The GraphQL calls follow Railway's public API but were exercised only against a recorded transport, so the first real run must be that read-only dry run.
