# G19 · Resume after a clock correction

On `286adcf3` in Chromium, I saved Sandbox targeting the Moon with the
clock two days ahead. I corrected the clock, started Earth Exploration
and saved a Mars target. **Continue playing** silently reopened Sandbox
with the Moon selected.

The updated chooser asks which flight to open if multiple saves compete
and any save is more than one minute ahead of the current device clock.
It lists the latest reliable date first, marks each affected row
**Future date** and keeps the recorded date visible. The clock warning
does not trigger a cloud retry. A lone unambiguous flight still resumes
automatically. Requested launches still check only the requested slot.

No timestamp, archive, history or cloud protocol changed. A clock error
can keep prompting on ordinary visits until the time catches up or the
pilot plays and saves the affected flight again. The comparison cannot
detect an inaccurate date in the past.

## Checks on Boat `bx_hs28t3t7`

* Production build including TypeScript, changed-file ESLint and Prettier
  passed. Vite warned about large chunks.
* All 47 Vitest cases passed across flight resume, flight checkpoints and
  cloud player. The new cases cover the minute boundary, multiple future
  dates, clock catch-up, and cloud and interruption copies.
* Chromium and Linux WebKit passed the clock correction journey. The
  [desktop choice](chromium-clock-choice.png) opened Earth with Enter.
  After a reload, the [390 × 844 choice](webkit-clock-choice-phone.png)
  opened Sandbox. Both targets, digests, revisions and date stamps
  matched the originals in IndexedDB.
* Fourteen more browser cases passed. Both engines covered an undated
  save, two-tab restart and recovery conflicts, archiving an interruption,
  expired sign-in and an explicit Earth choice with Sandbox saved.
  The cloud-only phone start and upload interval cases passed in
  Chromium and skip WebKit by design. The four source and test files
  matched the Boat checkout by Git object ID.

Replay the new case after building with

```sh
RESUME_CAPTURE=/tmp/g19-shots pnpm exec playwright test tests/e2e/flight-resume.spec.ts \
  --project=chromium --project=webkit --grep 'corrected device clock'
```

The clock change used Playwright's browser clock. No native Apple device,
live Clerk session or production archive was used. The assigned Boat
was deleted and a subsequent lookup returned 404.
