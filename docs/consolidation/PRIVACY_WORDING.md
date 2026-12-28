# Privacy wording: each deployment describes its own processing

The "Services we use" paragraph is computed from the deployment's own configuration when the application starts. It never describes another deployment and never describes a plan as fact. Tests: `tests/node/privacy-state.test.mjs`.

| Fact | Said when |
|---|---|
| "The site and its database run on Railway, which hosts the code and stores our data and item photos." | `RAILWAY_ENVIRONMENT_ID` is set (Railway sets it). This is true of every Railway deployment, test or production, whether or not the domain has moved. |
| "…run on the server that operates this deployment." | Not on Railway (local or another host). No provider is named. |
| "Cloudflare Turnstile runs the spam check on the sign-up and forgot-password forms; it checks the browser and may process your network address." | `TURNSTILE_SITEKEY` is configured, or cutover. |
| "Cloudflare provides our domain name service and traffic protection and sends our emails." | Only when `PRIVACY_STATE=cutover` (exact value), set in the approved cutover change once the domain is behind Cloudflare and email goes through it. |
| "<Railway and/or Cloudflare> may process data outside Ghana." | Names exactly the providers mentioned above. |

So a Railway test deployment says its code and database run on Railway, mentions Turnstile only if it uses it, and makes no domain or email claim. Production today is the Cloudflare Worker, which has its own page; this code does not describe it.

Open before cutover: operator and legal review of the text; who sends email after cutover; the Railway region for stored data; photo storage; the retention periods quoted on the page. The "Last updated" date changes the day the cutover wording goes live.

Cutover gate (also in `CUTOVER.md`): set `PRIVACY_STATE=cutover` in the same approved change as the domain move, after that review, and verify `/privacy` on the live domain.
