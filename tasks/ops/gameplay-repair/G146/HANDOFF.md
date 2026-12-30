# G146 · Offline resume during a cloud retry

On `f522d795`, starting a retry changed the pilot's status from
`offline` to `checking`. When the cockpit opened during the request,
the flight log said **Saved flight resumed** even though the last
cloud check had failed and Mars was still awaiting upload.

[Player sync](../../../../src/cloud/player.ts) now keeps the offline
status until the retry returns a result. The initial check still says
`checking`. The existing success, conflict, sign-in and error outcomes
still take effect. Retry timing, upload rules, save formats and the
flight log's existing resume and recovery conditions are unchanged.

## Reproduction on Boat `bx_ee54smsu`

The [clock test](../../../../src/cloud/player.test.ts) uses one-second
list requests. Fail the first, advance through the five-second delay
and sample halfway through the second. The original code reported
`checking`. The fix keeps `offline` through the second failure and a
third check triggered by an online event. Success reports `synced`.
There is no fourth request when the cancelled retry would have fired.

A temporary Chromium check used the production build and isolated
test pilot. Start offline with no slot, choose New flight, select Mars
and pause. Verify the pending device save, leave and return to plain
`/play`. Abort the first list, dispatch an online event during graphics
adapter selection and hold the next list until the cockpit opens.
Confirm that the second request is still pending and has not timed out.

The original build showed **Saved flight resumed**. The fixed build
showed the [offline notice and Mars target](retry-held.png). Releasing
the list uploaded Mars, cleared the pending digest and showed **Cloud
up to date** in Flights. Reloading showed **Saved flight resumed**.
The new flight had no offline resume message.

## Checks and limits

- Cloud and player tests passed 37 cases. The PostgreSQL-only account
  deletion case skipped without `TGU_TEST_DATABASE_URL`.
- Chromium passed the offline first flight, interrupted ordinary and
  replacement saves, slow check on a new phone and signed-in outage
  with second-device resume. The [resume checks](../../../../tests/e2e/flight-resume.spec.ts)
  now require a visible offline notice and reject offline warnings on
  a new flight during a slow check and on the connected second device.
  Both changed browser cases passed again after the final rebuild.
- Production build, scoped ESLint, Prettier and Git whitespace checks
  passed. Vite reported the large chunk warning. Git blob IDs matched
  for both source files, the browser test and the capture. Boat returned
  404 after deletion at 18:23 UTC on 28 December.

These checks used local fixtures and software graphics. Live accounts,
other browsers and the independent combined review remain outside this
assignment.
