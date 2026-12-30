# G129 · Pausing a guided landing

The [landing deck](../../../../src/ui/landing.ts) now describes the
projected coast as **Impact risk without thrust** while Descend and
hover is engaged or Climb to orbit is steering. Both require enough
room and power to brake.
Pause still clears the control sample. The gauge reads 0.0% until the
controller commands power again. The [HUD braking check](../../../../src/ui/landingRisk.ts)
accounts for fuel, lift, time to turn and room to stop. The deck keeps
the original alerts for an unsafe fall, empty tank or Cut. A planned
burn or an unrelated coast does not establish a safe descent.

## Visual comparison

| Paused hover at `27b3721a` | Same pause with G129 | Paused after Cut with G129 |
| --- | --- | --- |
| ![Amber Thrust off beside Autopilot](before.png) | ![Conditional impact forecast beside Autopilot](hover.png) | ![Amber Thrust off beside Manual](cut.png) |

At hover the guidance tray measures 500 m to the centre of the ship.
The panel measures 492 m to the pads. The three views use Chromium,
390 × 844 emulated touch, WebGL2 on Boat, Low at 0.5 scale.

On the original build, the deck said **Thrust off** at 4,744 m,
2,018 m and 492 m while paused. With G129, the forecast stayed
conditional on all three pauses in Chromium and WebKit. In the
[WebKit descent](descent.png) the ship was falling at 126.2 m/s.
Throttle returned to 64.4% on resume. At [resumed hover](resumed.png)
the engines returned to 14.8%. After Cut the deck showed Manual,
Engines off and the amber warning.

## Reproduction

In a temporary Playwright run, load the [lunar approach](../../../../tests/fixtures/archive/lunar-approach.txt)
through guest recovery with the ship at x = 1,752,400 m, velocity
(−160, 90, 0) m/s and 18,000 kg of fuel. Use Maps → Autopilot →
Descend and hover at 500 m. Open Flights → Landing controls. Pause
and resume during braking and hover. Tap Cut thrust and pause again.
The [test clock](../../../../tests/lunar/clock.ts) controls frame times
while the game flies the ship.

For the climb, start the shared Moon approach at seed 1, 15° N,
112° E. Cut thrust, close the deck, engage Climb to orbit and
reopen the deck. The climb can turn with zero thrust. An early
probe incorrectly expected immediate power during that turn. Pausing
later during a powered climb at a pad gap of 76.9 m showed the same
conditional warning. Both browsers showed over 99% throttle on resume.

## Verification

On Boat `bx_y7e6d4mb` the project build including typecheck, scoped
ESLint and Prettier passed. Vite retained its chunk size warning.
All 91 tests passed in landingJourney, panelDescent, descentWarnings,
landingRisk and guide. All 63 panel cases passed in Chromium, WebKit
and Firefox. The [new regression](../../../../tests/landing-deck/panel.pw.ts)
failed on the original forecast and covers insufficient room to brake,
empty fuel, an unrelated coast and handover as well as healthy guidance.

All eight production-bundle checks passed in Chromium and WebKit.
These covered the two temporary journeys above and the existing
[shared hover and Cut](../../../../tests/e2e/landing-flight.spec.ts)
and [lunar braking window](../../../../tests/e2e/panel-descent.spec.ts)
tests. This was software rendering with emulated touch. The change
does not alter controller output or flight physics. The lead owns OP73's
first finding and combined review. Boat returned 404 after deletion.
