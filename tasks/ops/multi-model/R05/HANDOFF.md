# R05 · Account and resume repairs

Built against the game at `891ea1cc` in Boat `bx_rnud3hyz`. All browser
profiles, identity responses and storage services were isolated test
fixtures. The server, save format, database keys and export format are unchanged.

## Repairs and evidence

- **M09.1** · The transfer review lists the exact versions displaced by the
  outstanding inserts, with their positions and available previews and dates.
  Each upload into an occupied history checks the entire ordered list against
  what the pilot reviewed, including any inserts completed by this batch.
  [Before](../M09/retryTwo.jpg) and [after](chromium-retry-two.png).
  The test interrupts a transfer after its first write, cancels the retry,
  then changes an earlier version behind the same head. The stale review
  makes no writes. A fresh retry keeps the head and adds both missing flights.
- **M09.2** · Restoring a pending upload's parent retains the existing
  in-flight receipt candidate. The pilot can load the restore immediately.
  If the server confirms that the new cloud head came from that earlier
  request, sync queues the verified restore against it. An atomic
  revision and base check protects concurrent device edits. The delayed
  flight remains in the local backup and cloud history. The browser test
  loses the server response, opens another tab and reloads it.
  [Before](../M09/raceReleased.jpg) and [after a late receipt](late-receipt.jpg).
- **M09.3** · When the provider has no session, Sign out clears the still
  selected pilot and returns home. It leaves the account archive in place.
  The test also switches the active provider user and verifies that the
  sign-out request leaves that user and the original selection alone.
  [Before](../M09/outFail.jpg) and [after](expired-signout.jpg).
- **M09.4** · An expired restore uses sync's existing signed-out state and
  clears the cloud history, email and attention labels. A list response that
  was already in flight cannot bring them back.
  [Before](../M09/restore401.jpg) and [after](expired-restore.jpg).
- **M09.5** · Retry sync, Keep device save and Create cloud copy follow
  later status changes in the open panel. New actions replace this message
  normally. Success and error messages for other actions stay independent.
  Compare the [original recovery message](../M09/autoRetry.jpg) with
  [the corrected one](retry-recovered.jpg), then the [original outage
  message](../M09/offlineAfter.jpg) with [the correction](retry-offline.jpg).
- **M01.3** · Portable files carry no play date. The existing digest-bound
  local commit ID identifies a newly committed undated import. Continue
  favours a known latest flight over that file. Older unmarked saves,
  ties and conflicts still get a choice. Load remains available and a
  cloud transfer retains the unknown date. [Before](../M01/imported-date.png)
  and [after](chromium-imported-date.png).

## Verification

The six new Chromium browser cases failed on the original build. They
observed a singular warning for two removals, Moon after restoring Mars,
a selected expired account after Sign out, cloud status after a rejected
download, a paused message after recovery and a new date on an old file.

- All three TypeScript targets passed. ESLint and Prettier passed for the
  15 changed TypeScript files. The production bundle built successfully.
- 259 archive, cloud and resume tests passed in 13 files. The one skipped
  case requires PostgreSQL. All 50 cases in `cloud.test.ts`,
  `cloudRetired.test.ts` and `archiveTransfer.test.ts` passed under the CI
  command with a disposable PostgreSQL 16 cluster, including that case.
- 124 further tests in seven files passed for checkpoints, crash recovery,
  mission proofs, ship logs, station payloads, landing and surface surveys.
- Playwright ran `flight-cloud`, `flight-sync`, `browser-transfer`, `first-flight`,
  `flight-resume`, `save-safety` and `autosave-race`. All 133 Chromium cases
  passed. WebKit passed 121 cases and skipped the 12 Chromium-only tests
  already marked in the suite. A final rerun of the six regressions in
  each browser passed all 12 cases. No failures.
- A separate Chromium journey released the held Moon upload normally after
  restoring Mars. It checked both cloud versions, the backup digest and
  Continue playing. Refusing writes in the fixture object store then
  restoring service verified timer-driven recovery for Sun. A later outage,
  a 401 downloading an earlier save and provider expiry left the expected
  status, guest homepage and unchanged device copy.

## Limits

- Earlier inserts retain the server's atomic full-history check. A regular
  head write still has the existing server-side head precondition. A change
  solely to earlier versions between the final client read and a regular
  head write is outside that precondition.
- Undated cloud records and older unmarked device slots cannot prove whether
  a flight came from a file. Ambiguous launches still offer a choice.
- No live accounts, production services, hosted object store, native Safari
  or real mobile devices were used.

## V05 follow-up on `13118140`

Boat `bx_276xvsdz` used the same isolated identity and storage fixtures.

- **V05.1** · With identical Moon files on two devices, the original
  Chromium trace showed A's revision 2 failing with 503, B uploading the
  same digest on the same parent, then A publishing revision 3 Mars over
  it. A reported “Cloud up to date”. The regression starts both browsers
  from Mars and imports the same undated file so that an incidental coast
  save cannot change one device's revision before export.

  A matching marker now triggers a check of the original request ID.
  The client downloads the matching version and repeats the request with
  its original parent precondition. The server returns an existing receipt
  for that request or rejects the stale parent. Only a receipt for the
  observed version allows the restore or a newer queued edit to advance.
  A rejected request leaves the cloud version available, or asks the pilot
  to choose if this device also has changes. No clock comparison is involved.
  The regression checks the full cloud history and reopens Moon on B.

- **V05.2** · The original ledger test lost the first request ID when the
  second upload started. The existing per-slot marker now remembers the two
  most recent distinct attempts on the same parent. Retrying one keeps the
  other. The previous marker shape remains readable. No archive bytes, keys,
  server changes or save migrations are needed. With two unresolved uploads
  in the reviewer's probe, Continue reopened the restored Ceres flight in
  both engines. The cloud retained Ceres, Moon and the original Ceres.

- **V05.3** · After Retry sync, the original panel exposed two live copies
  of “Cloud up to date”. The header alone announces sync changes while the
  message mirrors it. An unrelated action restores the message's status role.
  The test checks both visible texts, the live regions after recovery and
  another outage, then the announcement for an invalid file.

### Follow-up verification

- Each regression failed on `13118140`. The two-device game test now
  verifies equal digests before rechecking A. The first test draft flew
  Moon on A and exported it. A coast save sometimes changed the revision
  and invalidated the setup, so the final test imports one file on both.
  The separate V05 probes still exercise export on A and import on B.
- All 38 cases in the reviewer's late-upload probes passed across Chromium
  and WebKit, including a pilot switch, two tabs, a lost receipt, a failed
  retry and another device publishing during reconciliation.
- TypeScript, ESLint, Prettier and the production bundle passed. The unit
  run passed 259 tests in 13 files and skipped one database-only test.
  All 50 tests across the cloud, retirement and archive transfer files
  passed with a disposable PostgreSQL 16 cluster, including that test.
- Playwright passed 145 Chromium and 133 WebKit cases. WebKit skipped the
  12 cases marked Chromium-only. The run covered `first-flight`,
  `flight-cloud`, `flight-sync`, `browser-transfer`, `transfer-identity`,
  `flight-resume`, `flight-menu-backup`, `save-safety`, `autosave-race`
  and three signed-in `mode-start` cases. No failures.

### Follow-up limits

Receipt verification adds a download and a conditional upload when an
unresolved request matches a different cloud version. An unavailable
service can delay reconciliation. Three or more distinct attempts without
a receipt can still displace the oldest marker. Accessibility checks used
the browser's exposed roles and text. No physical screen reader was used.

## Recheck fixes on `9680c694`

Boat `bx_h32wfrvb` used isolated test profiles and storage. Its source,
tests, assets and build configuration matched the local parent commit.

- **R2** · The Chromium regression gave the Earth upload a lost reply
  and returned 503 when sync tried to verify the file. The original build
  left Earth's cloud history empty and stopped before the Sandbox upload.
  Sync now flags Earth, processes the remaining flights and publishes the
  list before reporting the failure and scheduling a retry. The regression
  checks both a newer edit and a restored flight. An unresolved restore
  stays on the device. Session expiry and rate limits still stop requests.
- **R3** · Before the change, three focus events made three downloads and
  three replay attempts for the same refused request. The server's 409 now
  retires that exact request ID in one transaction. A second attempt or
  a newer write from another tab keeps its marker. The regression requires
  one download and one replay across all three passes.
- **R4** · Before the change, a failed Retry sync announced only “Checking
  saves…”. The header now announces the first result of a manual retry
  even when the text is unchanged. The test observes mutations in the live
  regions and checks for exactly one “Sync paused · Will retry online”.
- **R1** · An earlier-version restore used to discard the pending receipt
  after a first restore cleared the queue. The regression saw zero attempts
  to check Moon. Restores now retain the marker while the parent is unchanged.
- **R5** · The test still checks that both loads open Mars, that Mars is
  current in the cloud and that the local backup matches Moon. It now checks
  the exact Moon digest across earlier cloud versions. An extra Mars
  autosave from the second tab can move Moon to third place.

### Recheck verification

- The four new or extended checks for R1–R4 failed on `9680c694` in
  Chromium. All eight focused runs passed after the fix across both engines.
- R5 passed ten consecutive runs in Chromium and ten consecutive runs
  in WebKit. During an earlier WebKit batch, one game run and one separate
  probe lost their browser contexts while running at the same time.
  The game was navigating and the probe was opening a page. I reran both
  complete WebKit batches separately.
- Each browser passed the reviewer's 19 upload sequences and three
  additional probes. Continue opened Ceres after restoring Ceres, Mars
  and Ceres while Moon was delayed. Twenty checks and a reload made just
  one replay of a rejected request. When a late 409 arrived after another
  tab sent Venus, the new marker survived and the restored Moon stayed
  current after Venus landed.
- The production bundle, all three TypeScript targets, ESLint and Prettier
  passed. Across 22 unit files, 437 tests passed and one database-only
  test was skipped. All 50 cloud, retirement and transfer cases passed on
  a disposable PostgreSQL 16 cluster, including that case.
- The full browser run passed 147 Chromium cases and 135 WebKit cases
  across `first-flight`, `flight-cloud`, `flight-sync`, `browser-transfer`,
  `transfer-identity`, `flight-resume`, `flight-menu-backup`, `save-safety`,
  `autosave-race` and the three signed-in `mode-start` cases. WebKit skipped
  the 12 Chromium-only cases. There were no failures in this run.

### Remaining limits

Three distinct unacknowledged uploads on one parent can still displace
the oldest of the two retained markers. A file the service cannot read
still triggers the normal retry delay. Tests used isolated services
and browser live-region changes. Live accounts, native Safari and physical
screen readers were outside this run.
