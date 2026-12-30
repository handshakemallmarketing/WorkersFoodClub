# Legacy Vercel (disconnected; not an active blocker)

The owner disconnected Vercel and directed that it is not reconnected. This file is the one place the residue is recorded, so nothing else has to mention it.

**What changed in the repository because of this**
- The routing table moved to `config/routes.json`; the scheduled-job definitions moved to `config/jobs.json`; `vercel.json` was deleted. The server reads `config/routes.json`.
- The dead Vercel secret writer in `lib/external-service-runtime.js` was removed. Provider credentials are entered by hand on Railway; a test asserts the application holds no hosting-provider secret writer.
- Release controls have Railway equivalents (`RELEASE_CONTROL_RAILWAY.md`). The old Vercel-targeted workflows are inert and stay in the history until a separate reviewed deletion.

**What is unknown, recorded for the archive only (no action is required for this release)**
- Two write-only `DATABASE_URL` records exist in the old project (production and preview). They were set by hand (no integration is installed), last updated 2026-09-18, 32 seconds apart. What they reference was never established: no connection was attempted, and nothing is inferred from the database driver. If the owner ever wants the old project closed out, whoever created those values can say what they point to; nothing in the Railway release depends on it.
- Whether the old project's cron entries ever ran against real data: the last 24 hours of runtime logs showed only health and offer reads. The project has been paused and now disconnected.

**Not changed in this work:** Vercel settings, variables, domains, deployments and the project itself. The only Vercel calls made were read-only metadata reads, before this direction.
