# V05 · Review of R05

Claude Opus 5.6 High, 30 December 2026, on `13118140` in Boat `bx_hvrdzgac`.
The sandbox commit has a different ID. I compared file hashes for `src`,
`tests`, `tools`, `public` and the build settings, and they are identical.

## Verdict: approve

All six findings are fixed. There is nothing I would hold the repair for.
Three minor problems follow. The first and third are new with this repair.
Every flight stays recoverable in the first two. The third only affects speech.

## The original cases

| Finding | Result | What I saw |
| --- | --- | --- |
| M09.1 Transfer warning | Fixed | 23 mixtures of two or three cloud versions, one to three incoming flights and a failed request. The number and names in the warning matched the versions removed every time, including on each retry. |
| M09.2 Late upload undoes a restore | Fixed | Mars restored, Moon released late, then the homepage and Continue playing. Mars opened there and on a second device. The cloud held Mars, Moon, Mars. In my two-device test page the old code opens Moon. |
| M09.3 Sign out after expiry | Fixed | The homepage offers Sign in and guest play. A guest start does not open the pilot's flight. The queued flight uploaded when the pilot returned. |
| M09.4 Expired restore | Fixed | The header, email, history and Flights menu all change to signed out. The device copy is unchanged. |
| M09.5 Stale sync message | Fixed | The message followed a recovery, an outage and a second recovery. |
| M01.3 Imported date | Fixed | The import says "Save date unavailable" and Continue opens Sandbox. The import loads, survives a reload, and wins once flown. |

I played these in Chromium through the real screens, except M09.1, which ran
on the account page only. WebKit coverage of the six comes from the
repair's own browser tests.

## Findings

### 1. An old upload marker can publish over a flight imported on another device (minor, new)

1. On A, sync Mars, then select Moon while uploads fail. Export Moon.
2. On A, choose **Restore from cloud** for Mars. Do nothing else there.
3. On B, still on the same Mars version, import the Moon file. It uploads.
4. Return to A and let it sync. Choose Continue playing on B.

**Expected:** Moon stays current. A reports a cloud save available.
**Actual:** A publishes Mars over Moon, and B then opens Mars without asking.
Moon remains the second cloud version and B's backup.
**Frequency:** 2 of 2, once each in Chromium and WebKit, using the real save
modules with a test page and cloud. It needs B's private revision counter to
be exactly one behind the exported file's. With a different counter A
behaved correctly (2 of 2). The old code left Moon in place (1 of 1).
**Source:** `src/game/archiveSync.ts:64` keeps the marker with no time limit.
`sent` at line 139 trusts a matching digest and parent.
**Suggestion:** ignore a marker once its upload can no longer be running, for
example some minutes past the two-minute transfer limit.

### 2. Only the latest upload attempt is remembered (minor, narrower form of M09.2)

1. Sync Mars. Select Moon and lose the connection while the server is still
   storing it.
2. Make another edit, or restore an earlier version, so a second upload
   starts and also gets no receipt.
3. Restore the current cloud save. The Moon upload then completes.

**Expected:** the restored flight, or a choice.
**Actual:** Continue playing opens Moon without asking. The restored flight
is the backup and an earlier cloud version.
**Frequency:** every time in that exact order (Chromium and WebKit), and once
in 45 random sequences. The old code does the same. It needs two unresolved
uploads and a very slow server, so I expect it to be very rare.
**Source:** `src/game/archiveSync.ts:133` overwrites the single marker.

### 3. Screen readers get each sync status twice (minor)

1. Lose the connection to the save service, open **Account & saves** and
   choose **Retry sync**. Leave the panel open.

**Expected:** each change is announced once.
**Actual:** the header and the message are both live status regions and now
change together. I recorded "Checking cloud saves…", "Cloud up to date" and
"Sync paused" in both, for every later change. I recorded the page changes,
not a real screen reader.
**Frequency:** every change in the one recorded run.
**Source:** `src/ui/flightCloud.ts:743`.

## Trying to break it

- **Restores.** 18 scripted orders on two devices, in both engines. They cover
  another device writing before, after and between; edits after the restore;
  two and three restores; earlier versions; a failed republish; reload;
  offline; two tabs; sign-out; and a pilot switch. Except in findings 1
  and 2, the pilot's choice stayed, a newer flight from the other device won,
  or the game asked. Nothing looped. Two tabs published once.
- **Random orders.** 45 further sequences, 31 in Chromium and 14 in WebKit.
  The only fault was finding 2. One other report was an error in my script.
- **`startCommit`.** Only a requested start compares it with the history entry.
  Ordinary entry uses it solely to recognise an import. I tried 13 mixtures
  of older slots, stale dates and imports. Every import could be loaded. The
  old version opens a new import slot as an undated flight and asks.
- **Loaded but not flown.** Load an import, leave within 30 seconds without a
  change, and Continue opens the dated flight. From the code, an older dated
  flight behaves the same way, so I don't count this as a fault.
- **Transfers.** One extra list request per upload, at most nine, against a
  limit of 90 requests a minute. A failure at any point left a correct retry.
- **Sign out.** A slow start, a blocked script, a failed load and another
  user, with or without a session, never cleared the selection wrongly.
  Clerk 6.50.6 can report no user during its own outage if its session cookie
  is also missing. Sign out would then clear only this browser's selection.
  I read this in the package and do not think a pilot will meet it.
- **Messages.** A followed status stops as soon as another action reports, so
  it did not replace an error or a confirmation.

## Tests

- **Browser specs, both engines.** The six named files: 212 passed, 12 skipped
  and 2 failed in the full run. The skips are the suite's own Chromium-only
  tests. Both failures were Chromium timeouts while I ran other probes on the
  same four cores: the new late-restore test and "closing during commit after
  Start over". Both passed when rerun without that load.
- **PostgreSQL.** The three files passed under the CI command, 50 of 50.
- **Unit tests.** 1,117 passed, 1 skipped and 3 timed out under the same load.
  The two files with timeouts passed in full when rerun (83 of 83).
- **Type checks and lint.** Type checks passed for all three targets. ESLint
  passed on the changed source areas.
- **Without the fix.** All six new browser tests and both new unit checks fail
  on the old source.

## Not covered

Live accounts, the hosted store, native Safari, real phones and a real screen
reader. The restore orders used the real save and resume modules in a bare
page, not the full flight view.

# Recheck of 9680c694

**Verdict: approve.** The replayed request never added or changed a cloud
version while its parent was stale, including against PostgreSQL. I found no
order that loses a flight. Finding 1 is fixed. Findings 2 and 3 are partly
fixed. Four minor problems remain in the game, none of them must-fix. R1 is
the narrow remainder of finding 2. R2 to R4 are new with this correction. R5
is a browser test that sometimes fails while the game is behaving correctly.

| First review | Result | What I saw |
| --- | --- | --- |
| 1. Import on another device overwritten | Fixed | Moon stays current with equal and different revisions, in both engines. A says a cloud save is available and B opens Moon. |
| 2. Only the latest attempt remembered | Partly fixed | Correct after a second edit, or an earlier version restored while Moon was still queued. One restore order still opens Moon (R1). |
| 3. Status announced twice | Partly fixed | Each change is announced once, by the header. A retry that fails again is now silent (R4). |

## Remaining findings

### R1. A second restore forgets the unresolved upload (minor, remainder of finding 2)

1. Sync Ceres over Mars. Select Moon and lose the reply while the server is
   still storing it.
2. Restore the Ceres cloud save.
3. Restore the earlier Mars version. Its upload fails.
4. Restore Ceres again. The Moon upload then completes. Choose Continue.

**Expected:** Ceres, or a choice.
**Actual:** Moon opens without asking. Ceres is the backup and the second
cloud version.
**Frequency:** every run of that order: Chromium, WebKit and PostgreSQL. It
needs three restores during one unresolved upload, so I expect it to be very
rare. Without step 4 the game asks, which is safe. Three failed edits before
the restore give the same result, which the handoff already states.
**Source:** `src/game/archiveSync.ts:64`. The `!observed.pending` test drops
the marker in step 3, because nothing was queued after step 2.
**Suggestion:** keep the marker whenever the parent is unchanged. The receipt
check now makes an old marker safe to keep. I have not tested that change.

### R2. One unreadable cloud file stops sync for every flight (minor, new)

1. Lose the reply to an Earth upload that did reach the cloud, then restore
   or keep flying.
2. Make the cloud return an error for that file each time it is downloaded.
3. Change a Sandbox flight as well. Wait, or reload.

**Expected:** Sandbox uploads. Earth is reported as needing attention.
**Actual:** each pass stops at the Earth download. Nothing uploads for any
flight, and the panel says "Sync paused". After a reload the cloud list is
empty, so neither **Keep device save** nor a restore is offered. Device saves
are kept and play continues.
**Frequency:** 3 of 3, in Chromium and WebKit, for as long as the file stays
unreadable. `13118140` uploaded both flights in the same test. It needs a
damaged or missing stored file, which should be rare. A temporary error
clears by itself.
**Source:** `src/cloud/player.ts:243` and `:251` call `confirmedUpload`
outside the per-flight error handling.
**Suggestion:** treat a failed check like a failed upload. Record it, carry
on with the other flights, and still publish the list.

### R3. A refused marker is checked again on every pass (minor, new)

1. Follow finding 1, so A holds a marker the server has refused.
2. Leave A's choice unresolved and keep flying, or return to the tab often.

**Expected:** one check settles it.
**Actual:** every pass downloads the file and sends it back. Twenty passes
made twenty downloads and twenty uploads that `13118140` did not.
**Frequency:** every pass, but only after the same file is imported on
another device. An idle tab sends nothing.
**Traffic in an hour:** a burn saves at most every 4 seconds, giving up to
900 passes, or 45 requests a minute against the limit of 90. Coasting saves
every 10 seconds, giving 360 passes. Each pass moves twice the file size,
about 3 MB an hour at most for the 1.6 KB test flight. I calculated the
hourly figures from the measured passes and the save intervals. I did not
measure a long real flight.
**Source:** `src/cloud/player.ts:201`. The 409 is ignored and the marker stays.
**Suggestion:** delete that attempt after a 409. Its parent is stale, so it
can no longer land.

### R4. A retry that fails again is not announced (minor, new)

1. Lose the connection and open **Account & saves**.
2. Choose **Retry sync** while still offline.

**Expected:** "Sync paused · Will retry online" is announced.
**Actual:** only "Checking saves…" is announced. The header text has not
changed, and the message has lost its status role by the time it updates.
Focus stays on the message, but a change of text there is not a live update.
**Frequency:** every time, both engines. `13118140` announced it. I recorded
page changes and roles, not a real screen reader.
**Source:** `src/ui/flightCloud.ts:207`, with the unchanged-text test in
`update()`.
**Suggestion:** when the result of Retry equals the header's current text,
report it as an ordinary message.

### R5. The main late-restore test sometimes fails (minor, test only)

1. Run "a confirmed cloud restore survives a late upload, another tab and a
   reload" in Chromium on a four-core sandbox.

**Expected:** it passes whenever the restore survives.
**Actual:** it expected Moon as the second cloud version and found Mars. The
network trace shows the correct result: Moon arrived, the replay returned its
receipt, and the restored Mars was published on top. The second tab then
autosaved more Mars progress before the check, which moved Moon to third.
**Frequency:** 2 of 6 Chromium runs, none of them beside my probes. It passed
in its one WebKit run. A slower machine makes it more likely.
**Source:** `tests/e2e/flight-cloud.spec.ts:172`.
**Suggestion:** check that Moon is anywhere in the history, or stop the
second tab saving first. Fix this before relying on the test in CI.

## The replayed request

- **Receipts.** A receipt is the stored version itself, so it lasts while
  that version is one of the three kept. After that the server sees an
  unknown request with a stale parent and answers 409. The client then
  offers the cloud save or asks. It never treats the version as its own.
- **Never arrived, trimmed, or behind a second copy.** All three left the
  cloud history unchanged, on the memory store and PostgreSQL.
- **Concurrent writers.** 15 rounds on PostgreSQL, each with the original,
  ten replays and four other writes at once. One version won each time.
  Later replays changed nothing. A closed account refused the request.
- **Parent current again.** Version IDs are random, so only a database
  restore between the list and the replay could do this. I forced it. The
  replay stored the same Moon file again, and the next pass put the restored
  Mars on top. No flight was lost.
- **Another device writing during the check.** Its flight stayed current
  and A was asked. A head trimmed before the download gave a short "Sync
  paused", then the correct choice.
- **Sign-out or another pilot between download and upload.** Nothing was
  sent and the panel showed signed out. On return the first pilot's
  restored flight was published correctly.
- **Two tabs with the late upload landing.** One Moon version, one restore.

## Failures during the extra requests

I failed the download and the replay with a dropped connection, 401, 404,
429 and 503, with a Sandbox flight queued. After each, both flights uploaded
and the restored flight stayed. 401 showed signed out at once. 429 waited a
minute and then recovered without help. Retries backed off and none looped.
A download that never answers does not trap the pilot: Continue offers
device saves after 4 seconds. The previous version opened at once.

## Markers from other versions

Markers from `13118140` and the live game are read correctly, and a missing
`previous` is harmless. Old code ignores `previous`. It asks the pilot to
choose in that case, and the new code then settles it. Old and new tabs open
together kept the newest flight on the device and also asked. A restore made
by the live game still has the original M09.2 fault, because that version
deletes the marker.

## Messages

Import errors, **Keep device save** and an expired session are announced, and
focus always stayed on a control or the message. After **Keep device save**,
focus now goes to **Back to flights** instead of the message.

## Tests

- **My two-device orders:** 19 of 19 in each engine.
- **Random sequences:** 77, 51 in Chromium and 26 in WebKit, with no faults.
- **New probes:** the 401 and 503 failures ran in both engines, the other
  failures in Chromium only. Two WebKit probes stopped when my own parallel
  runs exhausted the sandbox memory. Both passed four times in a row alone.
- **Unit files:** 406 passed, 1 skipped. **PostgreSQL files:** 50 of 50.
- **Type checks and ESLint** on the changed areas passed.
- **Browser specs, both engines:** `flight-cloud`, `flight-sync`,
  `browser-transfer`, `transfer-identity`, `flight-resume`, `save-safety`,
  `autosave-race` and `flight-menu-backup`, with no probes alongside. 231
  passed, 12 skipped by design and 1 failed. The failure is R5. Repeating
  that test five times gave four passes and the same failure once.

## Not covered

Live accounts, the hosted store, native Safari, real phones and a real screen
reader. My probes use the real save, resume and panel modules in a bare page.
The full game is covered by the browser specs.
