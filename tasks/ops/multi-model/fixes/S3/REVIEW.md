# S3 · Last corrections, `16a8e978..6fc8d5c3`

**Approve with small corrections.** I found no danger hidden and no saved
progress put at risk. One new browser test can't pass, and correction 5 doesn't
survive a pause in play.

## Corrections

1. **The new guest landing test always times out.**
   `tests/e2e/landing-flight.spec.ts:65`. `getByRole` never matches the link while it
   is hidden, so `evaluate` waits out the 240 s. Failed 3 of 3 in Chromium. Use
   `panel.locator('.ldEarth').evaluate(…)`. With that it passes in Chromium and
   WebKit, and fails on a build without the click handler (landing not stored).
2. **"Leaving Earth · Cut engine" is lost after a pause.** `src/ui/index.ts:202`.
   Pausing sets thrust to zero. The first frame after resuming clears the memory, so
   thrusting again while escaping shows nothing. The unit test misses this because
   it restores thrust before that frame. Opening and closing Landing controls under
   thrust loses it too. Both reproduced on the real flight code. Tried:
   `if (!flight.paused && !deckOpen && delivered > 0) leavingId = …`. Both cases then
   warn, and the warning and guide tests pass. It also warns when a pilot cuts and
   then thrusts outward again, which is still true.

## Checked

- **8.** Four Autopilot trips (Earth–Moon from 200 and 400 km, Moon–Earth,
  Earth–Mars). Only the final coast to the Moon was silenced, from 347,000 km
  up. Disengaging there brings the warning back at once. Orbits that already meet
  air or ground are refused, with the warning showing.
- **5.** Ends on cut, on turning retrograde and on choosing Mars or the Sun. Stays
  for Earth, the Moon or no target. A deliberate departure with no target
  is therefore warned throughout.
- **9.** One write as each burn lets go, none while burning. A Moon trip made 19
  writes in 507 s. The added check costs under 0.001 ms a frame.
- **10.** Stalled storage leaves after 5 s. A replaced flight never navigates.
  Ctrl-click is left alone. A double click repeats the same navigation, harmlessly.
- **2.** Correct after a real crash at 320, 390 and 844 wide.
- **4.** Readable over bright Moon ground at 320 and 390, like the readouts beside it.
- Undoing 1, 2, 5, 6, 8 and 9 fails their tests.

## Read only

3, 7 and 11.

## Not tested

Full suites, accounts, real devices, trips to moons of other planets.
