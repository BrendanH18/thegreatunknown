# R06 · Switching flights, reload and shared preferences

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
Recheck Sign out with R05's expired-session path after integration.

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
