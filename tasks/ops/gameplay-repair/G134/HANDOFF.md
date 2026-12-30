# G134 · Fuel to brake and a coast above Mars

OP78 reproduced on `45256d1d`. On the Moon, Approach from rest at
3,500 m with 100 kg of fuel gave a conditional forecast on all 107
coast samples. The ship ran dry 214 m up at 32.6 m/s down and crashed.
On Mars, To orbit gave an amber warning on 349 coast samples above the
atmosphere before inserting successfully.

| Paused landing deck | Before | G134 |
| --- | --- | --- |
| Moon, 100 kg, 85.8 m/s down | ![Conditional forecast on the failing descent](moon-before.png) | ![Amber Thrust off during the coast](moon-after.png) |
| Mars, 186.7 km above the pads | ![Amber Thrust off on a healthy ascent](mars-before.png) | ![Conditional forecast during the coast to apoapsis](mars-after.png) |

The [braking check](../../../../src/ui/landingRisk.ts) now compares the
ship's remaining Δv with the cost of arresting the fall and 15 seconds
of local gravity for settling and corrections. Local Approach includes
the fall to the 8 m hover, the pilot's braking acceleration cap and
three seconds for turning. Both local descent modes budget drift.
To orbit accounts for the missing tangential speed and can coast above
the atmosphere. Inside it the deck keeps **In atmosphere · Check altitude**.

The [paused deck](../../../../src/ui/landing.ts) keeps **Impact risk
without thrust** on a [healthy lunar coast](moon-full.png). If it retains
a [positive throttle sample](moon-braking.png) with insufficient fuel,
it says **Check thrust**. [Cut on Mars](mars-cut.png) and Level at zero
thrust both restore **Thrust off**. Scheduled circularization alone gives
no assurance of braking. The separate closed-deck local HUD wording is
unchanged. External Descend shares the immediate stopping check with the
HUD and still uses its own orbital guidance and reserve.

## Flight checks

On Boat `bx_hkyfuajj`, a temporary Vitest probe used the game's
[journey fixture](../../../../tests/fixtures/journey.ts) and
[Sandbox approach](../../../../src/flight/landingStart.ts) with seed 1
and the automatically chosen site. For a descent, move the ship along
the sampled up axis to the indicated pad gap. Add radial and east
speeds along the local axes, set fuel, refresh the level 3 engine and
select Approach. For Mars, start at the original 25 m gap and select
To orbit. Step at 60 Hz, pausing and resuming every 30 ticks from tick
one. Record the live throttle first, then the paused flight and display.
Replay the samples through the panel. The screenshots show the Chromium
panel at 390 × 844 with emulated touch.

- Moon, 3,500 m from rest, 60, 100, 150 and 175 kg. All 107 coasts
  per flight warned. All four flights ran dry and crashed. The last
  sampled 100 kg coast had 80.2 m/s left at 1,228 m. The [panel
  regression](../../../../tests/landing-deck/panel.pw.ts) also checks
  OP78's 1,251 m reading.
- Moon, 1,600 m at 97 m/s down. The same four tanks warned on both
  coasts and through braking, then crashed. At 200 kg the ship slowed
  below 0.5 m/s within a metre of the hover target, but ran dry at
  8.90 m and crashed. This case also warns. At 250 kg both lunar
  starts reached a steady hover and landed using Rate at −0.5 m/s.
- With 18,000 kg, lunar and Mercury approaches from 3,500 m reached
  hover from rest, with 70 m/s east drift, and with initial downward
  speeds of 160 and 110 m/s respectively. No false amber on the coast
  or during powered braking. The 160 m/s case began braking immediately.
- Mars, 18,000 and 14,000 kg. The 349 and 402 high coast samples all
  changed to conditional wording. All 497 and 481 in-air readings
  kept the altitude check. Both reached orbit. Separate flights exercised
  Cut and Level on the Moon at 3,500 m and above Mars at 145.2 km.

## Verification

The new Approach, Rate and Mars assertions failed on the original code.
All 93 panel cases and three temporary telemetry replays passed across
Chromium, WebKit and Firefox. Playwright intercepted the panel import
and supplied a fresh Vite library build without a running server.
The replay counts agreed in all three engines. All 148 Vitest cases
passed in landingJourney, panelDescent, descentWarnings, orbitalApproach,
heavyDescent, landingRisk, guide and landingPilot. Scoped ESLint,
Prettier and the project build including typecheck passed. Vite retained
the chunk size warning. Boat returned 404 after deletion.

The estimate uses current gravity and the terrain under the ship.
It cannot predict future terrain, guarantee a landing or fund indefinite
hover. The tests use simulated flights and panel replays. No flight
controller, trajectory or fuel consumption changed.
