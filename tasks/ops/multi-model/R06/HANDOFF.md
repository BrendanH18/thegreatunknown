# R06 · Switching flights, reload and shared preferences

Used Boat `bx_xxc2d3qq` and `bx_sfunf86p` with the installed game at
`891ea1cc`. All browser profiles and account fixtures were synthetic.
The Pi checkout includes the later review cards.

## What failed on the original build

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

## What changed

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

## Verification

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
