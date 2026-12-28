# G131 · Pausing a local lunar coast

OP75 issue 2 reproduced on `020735ab`. Approach, To orbit and Rate
all showed **Impact risk · Thrust off** in amber at 0.0% throttle.
The same ship resumed thrust in all three modes without pilot input.

The [paused forecast](../../../../src/ui/landing.ts) now says
**Impact risk without thrust** for those coasts when the existing
[braking check](../../../../src/ui/landingRisk.ts) passes. The throttle
still reads 0.0%. Approach and Rate must be upright enough to fire and
clear of the pilot's low fuel warning. A Rate target below −0.7 m/s
inside 40 m retains the warning. To orbit can point along the horizon
for insertion. Cut returns to Manual and Level leaves throttle under
pilot control. External guidance keeps its previous rules.

## Chromium production build

| Approach before | Approach with G131 | Rate with G131 |
| --- | --- | --- |
| ![Amber warning at 1,834 m](before.png) | ![Conditional forecast at the same height and speed](approach.png) | ![Rate coasting at 3,834 m](rate.png) |
| **To orbit** | **After Cut** | **Level** |
| ![Coasting to apoapsis at 34.4 km](ascent.png) | ![Manual and engines off](cut.png) | ![Level with manual throttle at zero](level.png) |

Rate restored 13.4% throttle at 9.93 m/s down. Approach still showed
the conditional forecast at 1,614 m and 84.6 m/s down, then reached
8.14 m at 14.2% throttle. To orbit coasted at 16.9 km and 34.4 km
before reaching orbit at a pad gap of 40.3 km. Cut and Level kept
**Impact risk · Thrust off** in amber.

## Reproduction

On Boat `bx_678nfud6`, build before running the browser. Use the
[lunar record](../../../../tests/fixtures/archive/lunar-approach.txt)
through [guest recovery](../../../../tests/e2e/resumeGuest.ts) with
ship x = 1,752,400 m, velocity (−425, 4.6, 0) m/s and 18,000 kg fuel.
An initial attempt to load directly at 4.5 km failed the open-space
check. Starting at 15 km lets the pilot fly down to the local range.

The temporary Playwright journey used the [lunar clock](../../../../tests/lunar/clock.ts),
390 × 844 emulated touch and Low at 0.5 scale. Counts below are clock
ticks. Pause and resume at each zero-throttle check.

1. Advance 48 ticks. Open Flights → Landing controls. Select Rate and
   Pace 4× for 870 ticks. Return to 1× and set Vertical to −10 m/s.
   Pause after 80 ticks. Advance 360 more to see thrust return.
2. Tap Cut, then Level, checking each after 16 ticks. Select Auto →
   Approach. After 16 ticks set Pace 16×. Pause after another 160 ticks.
   Pause again 10 ticks later, then resume through the low hover.
3. Select To orbit. After 32 ticks set Pace 16×. Pause at **Ascent ·
   coasting to apoapsis**, then again 590 ticks later. Resume through
   orbit insertion. The original build ran without the second Approach
   and To orbit pauses.

## Verification

The [panel regression](../../../../tests/landing-deck/panel.pw.ts)
covers a 1,618 m pad gap at 97 m/s down, a sideways ascent at 34 km,
Rate at −10 m/s, empty and low tanks, tilt, insufficient stopping
distance, an impact alert, fast Rate near the pads, Manual and Level.
The original forecast failed the Approach case.

The project build including typecheck, scoped Prettier and ESLint
passed. Vite retained its chunk size warning. All 128 Vitest cases in
the landing journey, panel descent, descent warnings, landing risk,
guide, orbital approach and heavy descent selections passed. All 66
panel cases passed across Chromium, WebKit and Firefox.

All six production checks passed on Chromium and WebKit. Each ran
the temporary journey above, the [shared hover and Cut](../../../../tests/e2e/landing-flight.spec.ts)
and the [lunar braking window](../../../../tests/e2e/panel-descent.spec.ts).
The browser runs used software rendering and emulated touch. Boat
returned 404 for the assigned fork after deletion.

This changes only the paused forecast. The braking check estimates room
to turn and stop in vacuum. It does not simulate future fuel use.
The controls, pilot, physics and live warnings are unchanged.
