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
