# Backoffice stale responses: finding, fix and repeatable evidence

**Finding (independent review of #185).**  guarded only the capabilities request against an older answer. List, detail, search, relationship and audit reads were not guarded, so an answer for a person who had signed out, an identity the browser had left, or a request since replaced could be written into the page. The reviewer's deferred-response reproduction showed it.

## Contract after the fix

* Two generations.  changes on every  event (sign-out or identity change).  changes whenever the page asks for something new (a section, a search, a selection, a short-query message) and whenever it withdraws what it shows.
* On sign-out or identity change  runs synchronously first: pending work is aborted and made inert, the view, the search box and the section state are cleared, and only then is the new identity's authority requested.
* Every request is made through one : it aborts the previous request () and checks both generations in the success handler and in the error handler. A stale error cannot replace newer content with an error message either.  does the same for the capabilities read.
* The person and thing detail reads, their audit reads, the list reads, the audit section and search all use that path, so no read can write to the page after its generation has passed.

## Repeatable evidence

Suite:  (real Chromium, the real server and a migrated scratch PostgreSQL database; synthetic data only). Each scenario obtains the REAL server answer and holds it in the browser network layer until the test releases it, so the order is fixed, not timed. Release waits on the page's own fetch settling and two animation frames; there are no sleeps. Scenarios: sign-out through the page's own controls with a people list held; person read held across sign-out; audit read held across sign-out; search held across sign-out (and the box is cleared); account switch from people authority to catalog-only authority with a people list held; capabilities held across sign-out; an older search answered after a newer one; an older selection answered after a newer selection; an older search answered after a short-query message. After each stale answer the test asserts that no protected content (rows, headings, tables, text) is on the page.

Run (needs PostgreSQL reachable through , installed dependencies and the generated  from 
> food-club-ghana@0.1.0-alpha.1 build /tmp/claude-0/s/293353252148/scratchpad/wt185
> tsc -p tsconfig.build.json):

    pnpm build
    node tests/e2e/backoffice-stale-responses.mjs      # the fixed page
    git show 692a0c9:public/backoffice.js > public/backoffice.js && node tests/e2e/backoffice-stale-responses.mjs   # the page before the fix; restore the file afterwards

Output with the page before the fix (), exit status 1:

```
not ok -  1. real page sign-out (the page's own controls) while a people list is held: the people list that arrived after sign-out is not shown
not ok -  2. person detail and its audit timeline held across sign-out: person: the stale person answer shows nothing
not ok -  3. a held search across sign-out: stale search
not ok -  4. account switch: people authority -> catalog-only authority, people list held: the previous account's people list
ok - capabilities answered for an identity that has since signed out reveal nothing
not ok -  6. an older search cannot overwrite a newer one: Expected values to be strictly equal:
not ok -  7. an older selection cannot overwrite a newer selection or navigation: Expected values to be strictly equal:
not ok -  8. a short query's message is not overwritten by an older search: locator.waitFor: Timeout 30000ms exceeded.
FAILED: 7 of 8 scenarios failed
```

Output with the fix, exit status 0:

```
ok - sign-out through the page: a people list answered after sign-out never appears
ok - sign-out while the person read is pending: no person content afterwards
ok - sign-out while the audit read is pending: no person content afterwards
ok - sign-out while a search is pending: its results never appear, the box is cleared
ok - account switch: the previous account's people list is discarded; the new account sees only its own sections
ok - capabilities answered for an identity that has since signed out reveal nothing
ok - an older search answered late does not overwrite the newer results
ok - an older selection answered late does not overwrite the newer selection
ok - the short-query message is not replaced by an older search's results

backoffice-stale-responses: all 9 checks passed
```

The capabilities scenario passes on both: that was the one guard that already existed. The other seven fail on the old page.

**About the reviewer's pasted reproduction.** Its event-listener invocation was mangled in transit, so it is not reproduced here as evidence. The executable record is the suite above, which another reviewer can run unchanged.
