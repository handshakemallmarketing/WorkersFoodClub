# Credential Remediation Register

No credential values appear in this file. Exposed credentials are treated as **compromised until replaced and revoked**.

**Owner decision 2026-12-29: rotation and revocation NOT authorized. No credential has been rotated or revoked. This register is the plan only.**

| ID | Credential | Exposure | Reach | Proposed replacement | Status |
|---|---|---|---|---|---|
| C-01 | Cloudflare token for the D1 export job | value appeared in a chat tool output (2026-12-26) | **account-wide D1 Write: can modify both the club and the survey databases** | one token per database, least privilege (the export API rejected a database-scoped token once; re-test) | OPEN, compromised, rotation declined |
| C-02 | Cloudflare email-sending token (test alerts) | appeared in chat output | send email as `backups@workersfoodclub.com` | replace | OPEN, rotation declined |
| C-03 | Cloudflare email-sending token (Live alerts) | appeared in chat output | same | replace | OPEN, rotation declined |
| C-04 | Railway test-site password | appeared in chat | test web access | rotate; set only by the owner in Railway | OPEN, rotation declined |
| C-05 | Cron authentication secret | appeared in chat | scheduled endpoints on test | rotate | OPEN, rotation declined |

Containment available without rotation: none beyond limiting where the tokens are stored (Railway variables of the backup services only).

Other risks to verify later: in-memory rate limiting (single instance only), session revocation and account switching, cross-tab auth state, privilege escalation, preview/production isolation, SMS and email abuse, production identity-provider configuration. Simulated authentication must not be reported as identity-provider certification.
