# Privacy wording: today versus after cutover

The privacy page must describe the service as it runs, never a plan. Two wordings exist for the "Services we use" paragraph; `PRIVACY_STATE` picks one when the application starts.

| | Today (default; `PRIVACY_STATE` unset) | Proposed after cutover (`PRIVACY_STATE=cutover`) |
|---|---|---|
| Hosting and database | Cloudflare hosts the code and stores the database and item photos | Railway hosts the code and stores the data and item photos |
| Domain, protection | Cloudflare | Cloudflare (DNS and traffic protection) |
| Email, spam check | Cloudflare sends email; Turnstile on sign-up and forgot-password | Same, as now |
| Outside Ghana | Cloudflare may process data outside Ghana | Railway and Cloudflare may process data outside Ghana |

Rules
- Only the exact value `cutover` switches the page. Anything else, or unset, shows today's wording. Tested in `tests/node/privacy-state.test.mjs`.
- The public site at workersfoodclub.com is still the Cloudflare Worker, so its page is unaffected by this branch.
- The Railway test service shows today's wording unless the variable is set. It is not set anywhere.
- Neither wording has had operator or legal review. Facts to confirm before cutover: who sends email after cutover (the current Worker sends it through Cloudflare; the Railway app's mail mode is a separate decision), where Railway stores data (region), what R2 or other storage holds photos, and the retention periods quoted on the page.
- The "Last updated" date on the page changes on the day the cutover wording goes live, not before.

Cutover gate (also in `CUTOVER.md`): set `PRIVACY_STATE=cutover` on the Railway service in the same approved change that points the domain at it, after the review above, and verify `/privacy` on the live domain.
