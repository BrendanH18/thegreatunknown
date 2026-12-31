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
  If the next cloud head matches that earlier upload's digest, base and
  older revision, sync queues the verified restore against it. An atomic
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
