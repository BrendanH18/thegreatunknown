# G137 · Pausing at touchdown and with little fuel

OP83 reproduced on `1e0c3ea5`. A Moon Sandbox landing at Settle −0.5
showed **Impact risk · Check thrust** at 1.00 m and 0.22 m even though
the ship landed intact. On Mercury the warning also flashed on liftoff
while the nominal pad gap was slightly negative. Conversely, Rate at
zero above the Moon with 100 kg at 3,500 m showed **Impact risk without
thrust**. The tank had about 80 m/s left and even an instantaneous stop
after falling to the surface would cost about 106 m/s.

The [braking estimate](../../../../src/ui/landingRisk.ts) now skips the
turn and stopping distance for a powered Rate arrival already within
the deck's speed, drift and tilt limits on clear ground with the gear
down. A powered liftoff must be rising. Fuel, authority and the pilot's
own warnings still count.

Rate budgets immediate braking, then the greater of holding the requested
descent speed over the remaining distance and falling and braking again.
Hover uses the latter. The 15 s reserve and drift allowance still apply.

In flight the deck shows **Low fuel · Impact risk** when even a coast
and instantaneous stop would need over 5 m/s more than the ship has.
This estimate credits sideways motion with its radial support at the
pads and omits the cost of steering, hover and a finite burn. It works
from 40 m to 5 km on airless worlds, leaving the final approach cues
in place. It excludes climbs, To orbit, external guidance and scheduled
burns. This is also the check for paused Level and Manual, where the
pilot sets the throttle.

The [paused deck](../../../../src/ui/landing.ts) keeps **Impact risk
without thrust** for a healthy controlled arrival. A projected shortfall
shows **Impact risk · Check thrust** with power and **Impact risk ·
Thrust off** at zero. These are cautions. Changing rate or switching
to Approach can save fuel. The estimate uses local gravity, current mass
and the site underneath the ship. It cannot predict future terrain,
fund indefinite hover or guarantee touchdown. No change to flight
controls, physics or the closed deck.

## Checks on Boat bx_8vvzj9qw

The four [panel regressions](../../../../tests/landing-deck/panel.pw.ts)
failed in Chromium before the fix. For flight checks, a temporary
Vitest probe used OP83's seed 1 Sandbox setup with the automatically
selected site and the [journey fixture](../../../../tests/fixtures/journey.ts).
Step at 60 Hz, pause, present the actual flight and landing display,
then resume. Check the forecast before gear settling hides it.

- Start at 25 m with 18,000 kg, select Settle −0.5, then launch from
  stable support. On the Moon, Mercury, Europa and Ganymede check every
  tick in the last 1.51 m and back up through that height, including
  the first powered tick. All four landed intact and climbed past 25 m.
- For the fuel checks, offset the start along local up, add vertical
  speed, set fuel and refresh the level 3 engine. Sample every 30 ticks.
  From rest at 3,500 m, test lunar Rate zero with 100 kg and Rate −10
  with 100, 300 and 600 kg. Repeat −10 on Mercury with 200 kg.
  From 1,600 m at 97 m/s down on the Moon, try Rate −10 with 175 kg
  and Level with 100 kg at 13% and 100% throttle. Each warned from
  the first pause, exhausted the tank and crashed.
- With 18,000 kg at 3,500 m, fly lunar Rate −10 and select Settle
  below 60 m. No amber forecast in 907 samples. The ship landed with
  14,632 kg.
- Without pausing, fly 30 seconds each of lunar Approach, Rate zero,
  Rate −10 and Level trimmed to hover at 3,500 m. At 100 kg all 240
  samples warned before the 15 s reserve. At 18,000 kg all 240 were
  clear.

The project build including typecheck, scoped ESLint, Prettier,
173 Vitest cases and 21 temporary flight checks passed. Vite retained
the chunk size warning. Playwright intercepted the import with a fresh
Vite library build after rebuilding dist. Chromium, WebKit and Firefox
each replayed 31 paused readings at 390 × 844 and eight live readings
at 320 × 480. All six replays passed. These were emulated touch panels
with simulated flight data.

All 114 offline panel tests passed together on a fresh run. In the
earlier run alongside flight tests, Firefox recorded two Manual commands
after Approach in the repeated tap case. The event timestamps were
not recorded, so whether those taps fell inside the 300 ms guard is
unknown. No tap handling changed. The assigned Boat returned 404
after deletion.

## Panel captures

In the replays above, compare [lunar touchdown](touchdown.png)
and [Mercury liftoff](liftoff.png) with [a paused descent at 92 kg](paused.png).
With the clock running, [Rate at 80 kg](rate.png) warns where
[Rate at 17,920 kg](healthy.png) does not. [Approach](approach.png)
and [trimmed Level](level.png) also show the fuel risk.
The lead selected these panel crops from the builder's captures.
