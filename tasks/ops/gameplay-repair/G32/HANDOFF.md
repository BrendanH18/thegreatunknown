# G32 · Keep landing thrust through heading commands

On the original build at `a0358438`, I opened
`/play?seed=1&body=moon&lat=15&lon=112` in Chromium on Boat.
From 25.0 m and 16.2% throttle, the left trigger, left stick click
and D-pad right each switched Rate to Manual at 0.0%. The left trigger
run reached 13.0 m and 6.25 m/s down. Manual → Set hover throttle also
lost thrust to the left trigger after steering had preserved it.

The dispatcher now refuses heading changes during Pause, landing assist
and manual throttle trim, even with the deck closed. Steering, direct
thrust and Cut keep their existing behaviour. Manual flight with no trim
can still change holds. The deck shows the brief flight note separately
from mission directions, and gives warnings priority. The optional hint
passes through `showLanding` in `play.ts`. No save or input mapping changed.

## Replay

* [Desktop controls](rate-controls.png) at 1280 × 800. Press Z in the
  shared hover. Try the left trigger, both stick clicks and both horizontal
  D-pad directions. Check Rate, fuel use, pad gap and speeds. Close the
  deck and try Stop rotation with Rate still active.
* [Manual trim](phone-trim.png) at 390 × 844. Tap Manual and Set hover
  throttle, then press the left trigger. [Pause](phone-paused.png) with
  Start and press D-pad right. Resume and use Cut to check the warning.
* In Earth orbit, select Damp, pause and press D-pad right. Resume in Damp.
  Press right again to select Prograde. Open [Settings → Gamepad](gamepad-settings.png).

The captures use Chromium on Boat at low detail and 0.5 render scale.
The tests substitute a standard pad at the browser Gamepad API and use
touch emulation. Physical controllers and native phone hardware remain
untested.

## Checks

Boat `bx_mqtkx9u2` passed the production build, type checks, scoped
ESLint and Prettier. All 107 tests passed across flight actions,
input pads, autopilot and landing journeys. These include a paused armed
burn followed by an intentional takeover and direct pilot thrust after trim.

The three new tests in `tests/e2e/landing-holds.spec.ts` passed on Chromium,
Chrome and WebKit (9/9). Rate stayed at 25.0 m with 0.00 m/s vertical
speed and drift as fuel decreased. Manual trim held through pause.
WebKit reported a visible fraction of 0.996 for the desktop note, so
the final test allows 1% rounding at the edge of the scrolling area.

Five existing Chromium cases also passed for touch hold selection, pad
edges, focus recovery, Cut with held thrust, and a paused hover through
rotation and Flights.
