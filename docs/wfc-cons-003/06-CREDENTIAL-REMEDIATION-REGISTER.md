# Credential Remediation Register

No credential values and no credential reach appear in this public file.

Several credentials appeared in chat tool output during setup work and are treated as **compromised until replaced and revoked**. Their identities, the systems each can reach and the replacement plan are held privately by the owner, not in this repository, because a public list of live, unrotated credentials with their reach helps an attacker.

Status as recorded: no rotation or revocation has been authorized, and none has been carried out. This is the largest unresolved security risk in the register. Re-requesting rotation is a decision for the owner (see 12, A-01).

Earlier versions of this file, still visible in the pull request history, listed more detail. Treat that detail as already public and rotate on that basis.

Other risks to verify later: in-memory rate limiting (single instance only), session revocation and account switching, cross-tab auth state, privilege escalation, preview and production isolation, SMS and email abuse, production identity-provider configuration. Simulated authentication must not be reported as identity-provider certification.
