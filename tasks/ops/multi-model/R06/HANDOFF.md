# R06 · Switching flights, reload and shared preferences

## Corrections on the merged game

Fast-forwarded to `082e7ef1`. The Boat image on `bx_jpcufygp` had the
same Git trees for `src`, `tools` and `tests` under `8519767`. No save
format, stored key, checkpoint eligibility or account identity changes.

### Reproduction on the merge

- Both settings unit cases kept A's failed volume, field of view and Scan
  assignment over B's newer ones. This happened with the storage event
  delivered and with it still pending.
- Turning and selecting a heading hold after a Moon coast removed the
  reminder from Flights in Chromium. The low coast unit case offered
  manual landing advice during Coast to braking.
- With the device write receipt held back, the Chromium switch test lost
  the confirmation and stayed busy. Guest sign-in, Switch to guest and
  Sign out each returned to the original confirmation without identifying
  the rewards. The last two used an expired session.

### What changed

1. Apply just the fields and assignments changed on the device since
   the failed edit over the flight's own settings. Then apply the current
   pilot input. This covers both storage notifications and a fresh read
   before saving. Unrelated edits and unique key assignments survive.
2. The reminder tracks fuel spent with translational thrust. Attitude
   control alone keeps it. A different target, burn plan, primary body
   or Autopilot program still clears it.
3. The integration lead owns the narrow-screen route. The display list
   below covers the existing text, including assistive descriptions.
4. The coast to braking now uses the same advice as the descent and
   powered hover. The checkpoint checks still permit a clear coast.
5. Flights and account confirmations wait up to five seconds for the
   local writer. A timeout names the loss, focuses Cancel and requires
   another deliberate confirmation. Another check detects a late receipt.
   Cancel and Escape retire the decision, leaving the original pilot's
   writer alone. Opening Flights also bounds the wait for the writer.

Compare [New flight before](pending-flight-before.png) and
[after](pending-flight-after.png), and [guest sign-in before](pending-account-before.png)
and [after](pending-account-after.png). The tests delayed the IndexedDB
completion event. The device had written the record but the game had
no receipt. A stalled write might also fail to reach storage.
The second confirmation covers account exits and Flights switches.
Earth Return has its own retry-or-cancel loop at
`tools/flight/orbit-transfer/index.ts:234–251`. If the receipt never
arrives, that separate transfer still asks the pilot to retry.

### Places that display the Autopilot route

The text comes from `src/flight/flightProgress.ts:104`. Keep the raw
wording for consent comparisons. The display sites are as follows.

| Surface                                                     | File and line                                                                                       |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Flights switch warning and alert dialog description         | `src/ui/flightMenu.ts:569–571`                                                                      |
| Flights autosave status                                     | `src/ui/flightMenu.ts:988–994`                                                                      |
| Flights notice, including the restored-copy branch          | `src/ui/flightMenu.ts:1068–1071,1085–1088`                                                          |
| Account & saves review text and both button descriptions    | `src/ui/flightCloud.ts:345–349,362`                                                                 |
| Earth Return opening, risk refresh and delayed-save message | `tools/flight/orbit-transfer/index.ts:208,229,242–249`. The dialog points to this text at line 153. |

### Merged verification

Type checking, lint, Prettier and the production bundle passed. Vitest
passed all 966 cases across 68 files in the core, flight, UI, cloud,
surface and orbit groups, including the resume, checkpoint, landing,
station and survey journeys. Playwright ran the 15 files from the
previous pass plus `browser-transfer`, `flight-menu-backup` and
`flight-menu-preserved`. The browser groups shared the project's two
workers with a single WebKit worker.

Chromium passed 193 distinct cases including one rerun. The first
`flight-resume` run at line 1449 expected three uploads and saw four.
The trace showed the lost receipt and a retry for the same Moon
revision, followed by Mars revision 2 and a distinct Mars revision 3
with 1.6 seconds more flight time. Each Mars upload had a new request
key and a new parent. The unchanged test passed three of three repeats.
WebKit passed 181 cases. The suite skipped 11 WebKit cases in
`flight-resume` and one in `browser-transfer`. All 12 passed in
Chromium. No assertion or time limit changed.

Both engines tested Sign out and Switch to guest with an expired
session and a delayed survey receipt. Each warned before changing
pilots. A different active user blocked Sign out. Cancelling both
exits after expiry and disengaging in orbit saved the survey and sample
to the original pilot only. I found no further defect on R05's path.
These checks used the local test pilot and simulated Clerk sessions.
No live accounts or native Apple devices were used.

Three supplementary Chromium checks ran on Boat outside these counts.

- After reload, a turn kept the Moon reminder and a main-engine burn
  cleared it.
- After the session expired, the pilot switched to guest play, earned
  a survey and dust during a burn and cancelled guest sign-in. Returning
  to the ship and disengaging in clear orbit saved both to the guest
  archive. The earlier pilot save kept its digest.
- After a blocked volume, FOV, palette and Scan swap, another tab changed
  the first two and swapped Scan with Change view. Changing subtitles
  in the first tab retained the newer choices, the palette and 34 unique
  assignments. The initial check timed out on the Key bindings panel.
  I corrected the probe to reopen Preferences before changing subtitles.

## Follow-up after independent review

I checked the clean branch at `07acde60` before editing. Boat `bx_rr8nhb22`
had a squashed copy (`b3b4d24`) with identical Git trees for `src`, `tests`
and `tools`. Only synthetic profiles and local test accounts were used.

### Reproduction on `07acde60`

- [Powered hover](hover-before.png) advised Disengage. The [25 m landing
  hover](settle-before.png) advised waiting for touchdown.
- [Guest sign-in](account-before.png), Switch to guest, Sign out, Restore
  from cloud and active-slot imports omitted the unsaved survey and dust.
  Load after import showed a second confirmation for the ended flight.
  A blocked save also went unmentioned at guest sign-in.
- After retargeting Mars, Flights still suggested Fly to Moon. Blocking
  the palette write, restoring storage and changing subtitles reset the
  palette. Seven distinct Chromium regressions and all 12 focused unit
  cases failed on this build. I repeated the expanded pilot test against
  the archived source to confirm the failure for Restore from cloud.

### Corrections

The [flight-state table](SAVE-ADVICE.md) covers every Autopilot program,
the landing controls, manual flight, stations, surface exploration and
the different exits. The switch and reward status now share the same
advice. No checkpoint safety checks changed.

- [Powered hover](hover-after.png) keeps thrust under guidance and directs
  the pilot to Climb to orbit. [Low hover](settle-after.png) gives the
  Rate and Settle controls over clear ground.
- [Account exits](account-after.png) and active-slot replacements read the
  live risk when opened, on confirmation and after waiting up to five
  seconds for a local write. A change requires fresh consent with Cancel
  focused. Completed replacements retire the old flight's warning.
- A new target, burn plan, fuel use, primary body or program clears the
  Flights reminder. Other menu messages take priority.
- An unsuccessful preference write keeps the earlier device values as
  the basis for subsequent merges. Local edits, including key swaps,
  survive other tabs' updates and the next successful save.

### Follow-up verification

Type checking, lint, Prettier and the production bundle passed. All 589
unit tests passed in 26 files. The unit and browser groups ran in parallel.

Both Chromium and WebKit flew the two [Moon approaches](SAVE-ADVICE.md)
from the warning through a verified save. Both tested the guest and
signed-in account exits and cloud restore during a burn, honoured Cancel,
imported a save targeting the Moon over the active Earth slot and loaded
it without a second warning. Both also tested restoring storage at guest
sign-in. The retry saved the survey and returned focus to Cancel for a
fresh decision.

Playwright ran the 12 files listed below and `flight-cloud`,
`autopilot-station` and `survey-save`. Counting distinct cases across
the focused run, the wider suite and the corrected rerun, Chromium
passed all 120. WebKit passed 109 and skipped 11 Chromium-only WebGPU
and account fixture cases. The two runs shared one pilot test per
browser, which the wider suite extended to cover Restore from cloud.

The first Chromium orbital test waited for a burn while Earth Return
had left the orbit paused. I corrected the test to press Resume after
Cancel. The isolated Chromium rerun and the WebKit run both followed
Change altitude through the burn, found the survey and sample saved
before the pilot took over, then checked both after Load.

The permanent reload test changes target to Mars. Two additional
Chromium checks on Boat reloaded Fly to Moon, verified the reminder,
then either added a 10 m/s prograde burn 120 seconds ahead or held
thrust until the displayed mass changed. Both checks found the stale
reminder on the original build. Both passed on the repair. They are
separate from the suite counts.

### Follow-up limits

The successful landings used clear lunar ground and sufficient fuel.
A ship that cannot brake, an unusable archive or a superseded slot
cannot be guaranteed a new save. The table identifies which cases were
flown. Account tests used this branch's local pilot fixture.
The merged verification above covers R05's expired-session path.

## Initial repair at `07acde60`

Used Boat `bx_xxc2d3qq` and `bx_sfunf86p` with the installed game at
`891ea1cc`. All browser profiles and account fixtures were synthetic.
The Pi checkout includes the later review cards.

### What failed on the original build

- **M01.1** · In Chromium, the [Sandbox confirmation](switch-before.png)
  mentioned the separate saves after scanning Earth and collecting orbital
  dust during Autopilot alignment. The check for a loss warning failed.
- **M01.2** · Reloading a Moon coast in Chromium showed
  [Flight recovered](reload-before.png), followed by Target Earth. The
  Autopilot and destination check failed.
- **M01.4** · Two Chromium tabs swapped independent pairs of keys. The
  older tab also changed subtitles. The stored palette reverted to standard,
  reduced motion reverted to off, and Scan and Collect reverted to F and C.
  The Atlas control case already kept the survey and dust after a jump.

### What changed

- New flight, Practice landing, Load and Earlier checkpoint read the live
  save risk on opening and confirmation. A changed warning returns focus to
  Cancel. The existing writer runs before the switch and a different result
  requires a fresh review. [The warning](switch-after.png) explains how to
  keep the rewards. Earth Return uses the same live check for fresh starts
  and prepared transfers. It waits up to five seconds for the writer and
  keeps cancellation available. No change to the checkpoint safety checks.
  Atlas and Sandbox service carry the journal forward.
- A [desktop](reload-after.png) or [phone](reload-phone.png) reload tells the
  pilot that Autopilot is off and names the interrupted program for ten
  seconds of visible play. The loop counts from the first visible flight
  frame with zero elapsed time and stops while hidden. After the HUD
  notice expires, **Flights → New & saved flights** keeps the reminder
  until the next engagement or scene change. The hint uses the current
  tab's history entry, scoped by pilot, mode and seed. The game consumes
  it once on reload and never executes it.
- Settings edits merge into the latest valid device preferences. Key swaps
  affect only the corresponding assignments and keep keys unique. Other
  open flights receive storage changes without writing them back.

### Verification

Type checking, lint, Prettier and both production bundles passed. All 317
unit tests in 17 files passed, including the new checks for interrupted
programs, unsaved rewards during blocked saves, key swaps and stale tabs.

Playwright covered `flight-menu`, `flight-menus`, `flight-recovery`,
`flight-resume`, `save-safety`, `countdown-save`, `mode-start`, `autopilot`,
`autopilot-jump`, `flight-options`, `m4-flight` and `earth-return-lesson`.

- Chromium passed all 110 distinct cases across the first run and follow-ups.
  The first phone check sampled the notice 10.6 seconds after launch because
  it waited another five seconds after capturing and resizing the desktop.
  It now checks five seconds from flight readiness, then checks the reminder
  after expiry. All 24 cases in the follow-up for Autopilot, menus and a
  stalled Earth Return save passed. One signed-in offline resume check timed
  out under load. Its trace showed the expected notice, and the unchanged
  test passed in isolation.
- WebKit passed 99 cases and skipped 11 Chromium-only cases for WebGPU
  and isolated account fixtures. The first sandbox also started WebKit
  cases while Chromium finished.
  Its earlier build lacked the new reminder in Flights and failed that
  check. I stopped that duplicate run once Chromium finished and used the
  second sandbox to test all 12 files in WebKit on the final build.

## Limits

A new tab opened through Continue playing cannot recover the interrupted
program from a closed tab. Browsers without usable history or navigation
timing also fall back to the ordinary recovery message. No new storage key,
flight record field or public link parameter was added. Storage events and
a fresh read protect against stale tabs, but localStorage cannot make two
simultaneous read-modify-write operations atomic. WebKit on Boat does not
establish behaviour on native Apple devices.
