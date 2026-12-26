# Automatic flight saves · 26 December 2026

## Player experience

A guest keeps one current flight per mode in this browser. An account
gets the same device protection and an automatic cloud upload. Offline
progress retries in the open game and on the next visit. Ordinary entry
resumes the most recent unambiguous flight. Starting a new flight over a
saved mode preserves the old version on the first edit. Just opening
a shared location leaves the existing flight alone.

The [flight menu](menu/HANDOFF.md) shows progress without a Save action.
The account screen keeps resolution choices for conflicts and damaged
copies. Import and export still move backups between different addresses.
The [transfer](transfer/HANDOFF.md) at registration, in settings and in
the game checks all modes, backups and the guest interruption copy.
It leaves guest data intact and asks before replacing account progress.
[Earlier versions](history/HANDOFF.md) stay behind the active flight.

## Integration evidence

- [Mobile flight menu](evidence/phone.png) and [signup briefing](evidence/signup.png)
- [Account settings](evidence/settings.png) with the test profile
- [Five transferred flights](evidence/chromium-transferred.png) and
  [Continue playing](evidence/chromium-continue.png) on a phone viewport
- [Reviewing a replacement](evidence/chromium-replace.png)

The integration used base `678e2be5`, a frozen pnpm install and three
finite Boat leases. The browser tests served the production build with
isolated test identities, a loopback save API and disposable data. The
server tests exercised a local object store and PostgreSQL 16. No real
player data was used.

- The production build, all three TypeScript targets, lint, formatting
  and packaged notices passed. Vite reported the existing chunk warning.
- The full suite with Earth tables and the lunar and correction sweeps
  passed 2,578 tests. The PostgreSQL-only case ran in a separate
  41-test pass against a disposable database.
- All 48 transfer cases passed across Chromium, Chrome and WebKit.
  The signup journey flies as a guest, transfers that actual autosave,
  resumes the chosen target, then checks that further progress reaches
  only the selected account. Other cases exercise old formats, cancelled
  transfers, lost receipts, interrupted account work and a changed pilot.
  All 16 Chromium cases also passed against a fresh PostgreSQL 16
  catalogue and a disposable object store.
- The menu and resume suites passed 62 cases across the same browsers.
  Five Chromium-specific checks were skipped on each of the other two.
  All 48 menu and landing practice checks passed again after the
  restore wording changed. The Moon lesson passed in Chromium and WebKit.
  All 12 first-flight checks for dismissing the lesson, reloading with
  the same fuel and cancelling a load passed in those browsers across
  desktop, phone portrait and phone landscape sizes.
- Recovery, sync and save safety checks passed 55 cases across those
  browsers. Two copies of the Chromium-only fixture were skipped. One
  regression test queues two writes before closing the store. It reproduced
  a closed database error in Chromium and WebKit before the fix. Another
  captures a new interruption while its predecessor is being cleared.
  A separate Chromium test checks that a Sandbox cloud warning does not
  accelerate Sol uploads and a pause still sends the latest change.
- In all three browsers a guest transferred two flights, played across
  two devices, resolved a conflict and restored an earlier version.
  An intermediate Chrome run paired the new client with a pre-change
  server and could only upload the current flight. The combined build
  passed the complete journey. All 12 cloud and save safety checks
  passed on the three browsers with the revised restore guidance.
- A clean directory containing only the release inventory, production
  dependencies and server sources served healthy guest pages. The
  authenticated API was unavailable on the guest-only service as expected.
- On Chromium 38 menu, crash, mode launch and shared location checks,
  12 [gameplay journeys](journeys/HANDOFF.md) and six planner checks passed.
  The journeys include a surface walk, mission progress, refits, service,
  travel, crash recovery and continuing on another device. Another 27
  Chromium cases passed for accessibility, installation, flight controls,
  preserved copies, Autopilot, Observatory links and the orbit planner.
  Six additional journeys in Chrome and WebKit restored an excursion,
  an active mission and a station refit on a second screen. In Chrome
  the test interrupted the first surface and station downloads. The
  original autosaves remained intact and both retries succeeded.
- The orbit planner probe now activates the flight controls and checks
  for **Draft burn**. It reproduced a partially obscured time field at
  568 × 320 when Moon advice returned. Observing the advice row kept
  the field visible on all five sizes in Chromium and WebKit. All
  eight planner editor checks also passed on the production build.

## Repeating the save checks

In a [Boat sandbox](../../../ops/BOAT.md) with the project browsers and
PostgreSQL 16, use the same checkout for the browser build and the
test server. The database command creates and drops its own cluster.

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm exec playwright test tests/e2e/{flight-resume,flight-sync,autosave-race,save-safety,flight-cloud,browser-transfer}.spec.ts \
  --project=chromium --project=chrome --project=webkit --workers=1
pg_virtualenv -v 16 bash -eu -c '
  export TGU_TEST_DATABASE_URL="postgresql://127.0.0.1:$PGPORT/$PGDATABASE"
  pnpm exec vitest run tests/cloud.test.ts tests/cloudRetired.test.ts tests/archiveTransfer.test.ts
  pnpm exec playwright test tests/e2e/browser-transfer.spec.ts --project=chromium --workers=1
'
```

## Pull request checks

Before the retry fix, a clean browser resumed Sol after its delayed upload
even though Sandbox was played last. The two-device regression passed in
Chrome, Chromium and WebKit after keeping the device date separately.
Eight API cases checked valid, unknown, missing, malformed and future dates,
including a repeated request and a fresh history read. The new retry case
and the other 16 transfer cases passed against PostgreSQL 16.

A five-second upload overlapped by a routine edit used to send another
request immediately. The next upload now starts at 25 seconds with the
latest revision. Pauses and milestones still flush. An untouched approach
previously wrote twice in one minute when the preview flag was off. The
coast timer now leaves that hover alone. All 85 focused unit checks passed
with PostgreSQL enabled. The isolated timing pass used `bx_s9td3xd9`.

The lead used `bx_a5h6d8tz` and `bx_wvx6ztq9` for the combined checks.
All 24 launch, recovery and policy checks passed across the three browsers.
The warm renderer loss and planner recovery test also passed in Chromium.
The stale-tab test pauses each flight to establish which tab has the newer
revision. The two-device test checks the acknowledged digest and compares
the restored record with the chosen version in the retained history. Both
journeys passed in Chrome, WebKit and Chromium, with PostgreSQL 16 for
the Chromium run.

After AS-R7, 98 focused checks passed with PostgreSQL enabled. They
include restoring an undated backup and receiving an upload after a
server clock adjustment. The two regression cases failed before the
queue and receipt corrections.

The full suite on `22ffb31d` passed 2,586 tests across 269 files. The
PostgreSQL case ran in the focused pass above. A separate Chromium
check restored an undated backup, opened the same account in a clean
browser and verified that the pilot could choose between the dated
and undated flights. The second browser recovered the original flight
without inventing a save date.

Railway Dev served `22ffb31d` and passed the release probe. A browser
with three guest flights from `71ace040` resumed the latest target from
the homepage and kept all three originals. In a fresh browser a scan
and a target change survived a reload and a new tab at phone width.
Neither guest journey requested an account or contacted the save API.

## Reviews

Gemini Neon High approved the transfer and cloud history work and then
the gameplay and date fixes. Claude Opus 5.5 High approved the integrated
candidate. The [review log](../../../reviews/LOG.md#as-r5--recovery-and-upload-recheck)
records the findings and fixes. The final copy directs players to
**Import & restore** or **Account & saves** to recover a replaced flight.

## Limits

The game keeps the last restorable state while the ship is in danger or
a manoeuvre is incomplete. Browser storage needs to be available. A hard
process termination can interrupt the final write. The cloud retains
three versions per mode. Guest flights from another origin still require
file transfer. Deploy the matched browser and server build together for
earlier-version insertion. The local integration checks used test
identities and emulated phone sizes. See the pull request for the
separate Railway Dev and Clerk account checks.
