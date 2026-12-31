# M09 · Player accounts on two devices

30 December 2026 · Codex GPT-6.3 Astra xhigh · `891ea1cc` · Boat `bx_u8bnr5ts`.
I used the built game, separate Playwright browser contexts, synthetic pilots
and the loopback save API with the in-memory catalogue and object store.
I compared the controls and messages with IndexedDB, the version list and
the actual saved records. Mars, Moon and Sun below are selected targets.

## Confirmed

### 1. A transfer retry warns about losing one cloud version and removes two (misleading)

1. On B, sign in and fly Sandbox. Select Mars, pause and wait for sync.
   Repeat with Sun. On A, use the same pilot and the guest Sandbox backup,
   slot and linked interruption from the [transfer fixture](../../../../tests/e2e/browser-transfer.spec.ts#L292)
   (v4 landed on the Moon, v5 exploring it, v6 docked at Meridian).
2. In Account, choose **Transfer browser flights → Replace account flights**.
   The first review correctly warns about replacing the entire history.
   Let the current flight upload, then return 503 on the first
   `PUT /api/saves/sandbox/earlier`. The cloud now holds Meridian, Sun, Mars.
3. Choose **Done → Transfer browser flights**. Cancel, check history,
   then repeat and confirm. On B open **Account & saves → Earlier cloud saves**.

**Expected** — The retry should identify both cloud versions at risk.

**Observed** — The [new confirmation](retryTwo.jpg) says “Adding earlier
flights will remove the oldest cloud version for this slot.” Cancel leaves
all three intact. Confirming sends two earlier-version PUTs. The Meridian
ID stays current, and [both earlier entries](historyB.jpg) are now Moon
flights. Reads by the original Sun and Mars IDs both return no record.
B still has Sun locally. The defect is the understated warning at the
point of consent, even though the general three-version limit is stated.

**Frequency** — 2/2 two-device retries (Chromium and Linux WebKit).
Also 1/1 in Chromium starting directly with a matching head and two older
versions in the catalogue, without a service failure.

**Cause** — [The warning](../../../../src/cloud/transferDialog.ts#L130)
always uses the singular for `earlierOnly`. [Planning](../../../../src/cloud/browserFlights.ts#L354)
can add two items at positions 1 and 2, and [each insertion](../../../../src/cloud/browserFlights.ts#L445)
retains three versions.

### 2. An upload already in progress reverses a confirmed restore on Continue playing (broken)

1. Sign in, fly Exploration · Earth, select Mars, pause and wait for
   **Cloud up to date**. Select Moon and pause again. Delay this save's
   PUT before publication while allowing reads.
2. Open **Flights → New & saved flights → Account & saves**. The device
   says **Upload pending**. Choose **Restore from cloud → Replace local save**
   for the [earlier Mars time](raceConfirm.jpg).
3. Once the game reports the restore saved, release the Moon upload.
   Choose **Back to flights → Load restored flight**. Verify Mars, make
   no edits, go to the homepage and choose **Continue playing**.

**Expected** — Keep the explicitly restored flight or ask which to resume
if the outstanding upload can still change it.

**Observed** — The restore writes Mars at device revision 4 with Moon as
backup. The delayed PUT makes Moon current on the server. The panel
[reports a cloud save available](raceReleased.jpg) beside the successful
restore. Load restored flight really opens Mars. Continue playing then
downloads Moon without a choice and writes revision 5 with Mars as backup.
No other pilot, tab or device wrote. Both flights remain recoverable.

**Frequency** — 3/3 full homepage journeys (Chromium twice, Linux WebKit
once), including a delay inside the fixture bucket's `put`. In a separate
Chromium run refreshing the explicitly loaded flight offered only the
cloud copy and Start over. As a control, letting Moon finish first and
restoring Mars from earlier versions kept Mars through Continue (1/1).

**Cause** — [Restore is offered during a pending write](../../../../src/ui/flightCloud.ts#L446).
[The replacement transaction](../../../../src/game/archive.ts#L1270)
[clears the pending and uploading markers](../../../../src/game/archiveSync.ts#L60)
without cancelling the PUT or queuing the selected current cloud version.
The [late receipt](../../../../src/game/archiveSync.ts#L166) finds no pending
write. On refresh the player [sees an available cloud save](../../../../src/cloud/player.ts#L182)
and [ordinary entry removes the local choice](../../../../src/flight/continueFlight.ts#L217).

### 3. Sign out leaves the expired pilot selected on a shared browser (broken)

1. Let the fixture session expire mid-flight so the provider has no user
   or session. Change target to Mars, pause and wait for **Sync paused ·
   Sign in again**. The Mars save is queued locally.
2. Open **Account & saves → Sign out** and confirm **Sign out**.
   Go to the homepage and choose **Continue playing**.

**Expected** — Let the pilot clear this browser's selection while retaining
the archive, or direct them to the action that does so without signing in.
Keep the guard against signing out a different active user.

**Observed** — The [confirmed action](outFail.jpg) asks the pilot to sign
in again and leaves the flight open. The homepage still offers Account
and Continue playing. The chooser warns that sync is paused but **Continue
Exploration · Earth** opens the former pilot's Mars copy without signing
in. **Switch to guest** clears the selection and retains the pending save.
The cloud stayed at Earth. No upload to another pilot occurred.

**Frequency** — 2/2 mid-flight expiries (Chromium and Linux WebKit).
Also 1/1 after expiry during a held upload in Chromium. Normal sign-out
with an active session cleared the selection.

**Cause** — [The panel](../../../../src/ui/flightCloud.ts#L598) still offers
Sign out for a remembered pilot. [The identity check](../../../../src/cloud/clerk.ts#L90)
rejects an absent user before clearing the selection. The [error message](../../../../src/ui/flightCloud.ts#L266)
only suggests signing in. The [guest path](../../../../src/cloud/player.ts#L363)
can already clear the current selection.

### 4. An expired restore still says Cloud up to date and shows the old history (misleading)

1. Sync two Earth versions. Open **Account & saves → Earlier cloud saves
   → Restore this version**. Expire the session after the list loads.
2. Choose **Replace local save**. Have the fixture reject the download
   with HTTP 401. Return to Flights.

**Expected** — Show **Sync paused · Sign in again** and drop the cached
cloud choices, as the same rejection does on a list or upload.

**Observed** — [The panel](restore401.jpg) says “Your session changed”
under “Cloud up to date”. The pilot email and earlier versions are still
there. Back to flights removes the warning and leaves “Cloud up to date”.
The rejected restore changed neither copy. A subsequent ordinary sync
detects expiry.

**Frequency** — 2/2 HTTP 401 downloads (Chromium and Linux WebKit).
Also 1/1 in Chromium when the provider had already cleared the session
before download.

**Cause** — [The download](../../../../src/cloud/player.ts#L418) propagates
`SessionChanged` to [the dialog](../../../../src/ui/flightCloud.ts#L265),
which prints the error. Only [the sync handler](../../../../src/cloud/player.ts#L259)
calls [signedOut](../../../../src/cloud/player.ts#L122) on this error.

### 5. Retry sync leaves a contradictory status after automatic recovery (misleading)

1. With an Earth save synced, make the fixture bucket refuse writes.
   Select Mars, pause and let the save API return 503. Open **Account &
   saves**, choose **Retry sync** while writes still fail and leave it open.
2. Restore bucket writes and wait for the automatic retry and receipt.

**Expected** — Both messages agree with the confirmed upload.

**Observed** — The server and device now have the same Mars digest and
the pending entry has cleared. The header says **Cloud up to date**, but
[the highlighted message](autoRetry.jpg) still says “Sync paused · Will
retry online”. The [reverse](offlineAfter.jpg) happened after confirming
**Create cloud copy** for a missing save and going offline with the panel
open. Its highlighted message stayed “Cloud up to date”.

**Frequency** — 2/2 recoveries (Chromium and Linux WebKit), plus 1/1
reverse transition in Chromium.

**Cause** — [Retry sync](../../../../src/ui/flightCloud.ts#L688) and
[Create cloud copy](../../../../src/ui/flightCloud.ts#L494) copy the status
into a separate message. [Later updates](../../../../src/ui/flightCloud.ts#L737)
refresh the header and cards while leaving that copy unchanged.

## Suspected

None outstanding. I found no cross-account upload or silent overwrite
between two independently edited offline flights.

## Preferences

None raised.

## Coverage and limits

- 50 distinct existing browser tests passed in Chromium across first
  flight, browser transfer, flight cloud, flight sync and save safety.
  The Chromium-only interruption test skipped under an unnamed project
  and passed under the named Chromium project. The findings above used
  additional probes against the built game.
- A fresh visitor saw Sign in, Get started and Play as guest. Plain
  `/play` and guest entry offered the briefing. A returning guest saw
  Continue playing and the browser-only note. Registration transferred
  the real Mars flight, preserving the guest copy and date. A selected
  pilot saw Account, Continue playing and conditional sync wording.
  The second device downloaded the same flight. Mixed transfers copied
  Earth and left unchecked Sandbox untouched. I also checked cancellation,
  concurrent edits, interrupted transfers, lost receipts and older formats.
- I flew both devices offline twice. A reconnected first with Moon,
  B with Sun. Cancelling both choices preserved both copies. Keeping
  B's device save published Sun with Moon behind it. In reverse order B
  published Moon first. A chose the cloud flight and kept its offline
  Mars as a backup. Signing out returned A to guest Mars. A second pilot
  on A started independently and uploaded Sun under its own identity.
- A slow initial list offered **Use device saves**. A 401 during an
  upload preserved the device queue and reauthentication synced the latest
  edit. A 429 delayed the next upload for 60 seconds. An empty catalogue
  required explicit recreation of the queued copy. Cancelling left it empty.
  Retiring the fixture account while B was offline blocked B's reconnect
  with 401, retained local copies and left a new pilot independent.
- Deletion used the fixture's retirement operation and simulated provider
  notification. I did not exercise live identity, real account deletion,
  webhook delivery, PostgreSQL, a hosted object store or native Safari.
  The full-service case used a failing object write. No real accounts,
  production site or provider were contacted.
