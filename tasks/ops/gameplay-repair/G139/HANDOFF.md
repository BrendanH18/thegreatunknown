# G139 · Repeated taps during a delayed Approach

OP82 finding 1 reproduced on `7348aaff`. On a 375 × 553 phone, the
centre of Approach was about 10 CSS pixels from the centre of Manual
after the change of keys. The original 300 ms guard could expire before
the pilot even saw Manual.

The [landing deck](../../../../src/ui/landing.ts) now starts a 500 ms
window when the direct keys return after choosing Approach or To orbit.
This covers a repeat 400 ms after the swap at 100×. The same interval
applies when tapping ‹ Modes. Repeats refresh the window while keeping
the 12 CSS pixel radius centred on the original tap. Only pointer
clicks on Manual, Level or Rate in that spot are ignored. A pilot can
tap elsewhere on Manual immediately, press Enter, use Cut or take over
with the flight throttle. Reopening the deck clears the remembered spot.

## Checks on Boat `bx_6j3sdbt4`

- All nine new [panel cases](../../../../tests/landing-deck/panel.pw.ts)
  issued Manual on the base. With the fix, the clock advances through
  a 500 ms check. The test verifies Manual under the original point,
  taps there at 900 and 1,100 ms, then takes control with a distinct tap,
  Enter or a later tap in the same place. All 147 landing-deck cases
  passed in Chromium, Linux WebKit and Firefox.
- A temporary OP82 probe used the real journey and a stand-in DOM with
  a controlled clock. With Stop rotation, the keys changed at 517 ms
  and repeats at 700 or 900 ms cancelled descent on the base. At 100×
  they changed at 400 ms and a repeat at 800 ms cancelled it. All 15
  corrected cases passed across these timings, including another repeat,
  a zero-detail click at the same point, a separate Manual tap, Cut and
  flight throttle. The throttle case reached full thrust in Manual.
- A temporary variant of the [guest flight](../../../../tests/m6-onboarding/approach.pw.ts)
  resumed 107 km above the Moon with 14,000 kg. After Stop rotation at
  1× or 100× it held the scheduled flight clock during the fuel check,
  advanced to Approach and tapped twice more at the original coordinates.
  All four production replays in Chromium and Linux WebKit switched to
  Manual on the base. All four kept guidance with the fix. Tapping the
  left side of Manual then stopped guidance at zero thrust.
- Eight existing guest flight cases passed in those two engines,
  covering X, steering tray Cut, immediate repeat followed by intentional
  takeover and refusal before spending the return reserve.

All 116 Vitest cases in orbitalApproach, landingJourney and landingRefusal
passed. The production bundle, project typecheck, scoped ESLint, Prettier
and Git whitespace checks passed. The two tested files matched the Git
blobs in this checkout. Boat returned 404 after deletion.

The browser runs used emulated touch, scheduled frames and software rendering.
The timing checks use a controlled clock. A fast deliberate tap inside
the same 12 px circle is indistinguishable from a repeat. No native phone
or screen reader was tested.
