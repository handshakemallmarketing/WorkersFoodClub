# Engineering Ownership Register

Observed 2026-12-29 ~20:00 UTC from branch-tip commit trailers and Railway deployment records. Two Claude sessions have contributed; all commits and PRs are made under the one `handshakemallmarketing` account, so the session identifier in the commit trailer is the only way to tell them apart.

| Session | Short id | Scope |
|---|---|---|
| S-APP | `…EmPrc83PxG` | Application, certification and the acquisition work: PRs #179-#190, hosted certification service, survey source recovery |
| S-INFRA | `…SAcSq696NHe6Du97` | Railway and Cloudflare operations: database and backup jobs, Live database and backup services, first set of registers (#188) |

Rule for both: before touching a branch, read its current head and the session id in its last commit; do not force-push, rewrite or duplicate another session's work. Record any new workstream here first.

| Workstream | Owner | Branches / PRs | Current candidate | Dependencies | Status |
|---|---|---|---|---|---|
| Integrated public experience | S-APP | #186 `feat/integrated-public-experience` | head `19e0f4d`; runtime identical to hosted candidate `e8fe6ce` | #185 (merged) | CI green at exact head; independent re-review requested 2026-12-29 19:28; draft |
| Payment evidence immutability | S-APP | #189 (replaces #163) | `9097eb6` | migration 041 | CI green; #163 superseded, close after #189 |
| Post-merge register update | S-APP | #190 | `56c6ff9` | registers 01, 12 | CI running at time of writing |
| Survey source recovery | S-APP | `feat/cai-001b-survey-recovery` (no PR yet) | `bf66e83` | #187 (merged docs) | source and tests unmerged; deployed Worker v5 still the recovered baseline |
| Railway test web and certification service | S-APP deploys, owner approves | `web`, `web-pr185` | `web` `bcb8b4c`, `web-pr185` `e90b4c4` | | both behind current main |
| Backup jobs and watchdogs (test) | S-INFRA | on `main` (`backup/`) | commits `09b212a`, `21f96ae` | Cloudflare and Railway credentials | nightly runs observed; watchdog run on 2026-12-29 not observed (see 07) |
| Live database and Live backup services | S-INFRA | Live environment | database empty; backup schedules parked | first data | open |
| Credential remediation | owner decision | private | n/a | | private plan; no rotation authorized |
| Disaster-recovery restore exercises | owner decision | n/a | n/a | | not authorized |
| Cloudflare club Worker | unchanged since 2026-12-26 | n/a | v42 | | no sessions editing it |
| Unrelated Cloudflare resources on the account | not WorkersFoodClub | n/a | n/a | | excluded from operations |
