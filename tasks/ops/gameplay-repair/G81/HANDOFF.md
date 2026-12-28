# G81 · Landing and empty-tank warnings

**Integration update.** The original capture sequence below describes
the first fix. In `62f1cd2f` Level, trim and Cut yield immediately to
an active warning. The [recheck](../lead/level-now.png) shows “Impact
risk · Check thrust” above the 3% setting. OP24 subsequently found that
refused heading changes needed the same precedence. In `e0f49bf1`
repeated inputs during a dangerous descent keep the warning visible.
A ten-second look ahead prevents a small hover tilt from turning the
log red for a projected impact many minutes in the future.

On `86a51146` the flight log kept showing the landing reminder at 3% throttle
and after burnout. A dry engine also left Drag or Cooling on screen when
the pilot held Space. The HUD read delivered thrust alone, which is always
zero on an empty tank.

The session now marks routine status separately from brief acknowledgements
and the cause of a flight ending. In the shared status region, impact and
terrain warnings take priority over a dry thrust request. All three take
priority over routine landing and thermal status. The throttle gauge still
shows delivered power. Cut, heading holds, survey feedback and their timers
are unchanged. No save fields or flight dynamics changed.

A coast prediction by itself would mark every lunar hover red. The HUD
allows for controller braking and deliberate coasting. In Manual and Level
it estimates vertical speed at the pads from current speed, gap, gravity,
throttle and tilt, using the landing deck's 0.7 m/s caution threshold.
This is a constant-acceleration estimate for ranking the message. It cannot
predict a later change of attitude, fuel depletion or terrain along a drift.
The landing deck still owns its detailed warnings when open.

## Recheck in flight

Use the [browser tests](../../../../tests/e2e/flight-warnings.spec.ts) with
the production bundle. The captures use Chromium, Low at 0.5 scale, with
the test clock controlling animation timestamps. Inputs, navigation,
fuel use and the displayed flight instruments run in the game.

| Flight | Original | Corrected |
| --- | --- | --- |
| Moon at 390 × 844, Manual at 3%, deck closed | [Reminder](moon-before.png) | [Impact risk](moon.png) |
| Lunar approach at 1280 × 720, last 2 kg consumed | [Reminder](empty-before.png) | [Thrust off](empty.png) |
| Earth entry at 1280 × 720, dry ship holding Space | [Drag](Drag-before.png) | [Fuel empty](Drag.png) |

1. Open `/play?seed=1&body=moon&lat=15&lon=112`. Close the deck in Rate
   at 25 m and again during [Settle](settle.png). The neutral reminder
   stays on screen. Select Manual to inherit hover trim while descending.
2. Reduce the slider to 3% and close the deck. Press Z. The Level
   acknowledgement appears for four seconds, then the [warning](level.png)
   returns while the descent continues.
3. The guest recovery fixture starts high enough to load in open space.
   Repeat the 3% burn with 2 kg on an impact course and in [safe orbit](orbit.png).
   Check the gauge at zero, then use X to release trim. For Drag and Cooling,
   releasing Space restores the live status.
4. The [flight simulation test](../../../../src/flight/actions.test.ts)
   runs the same burnout directly at 25 m. The game rejects an airborne
   save below the terrain envelope, so that exact low-altitude burnout
   is separate from the browser's saved approach.

## Verification

Boat `bx_8ug4465f` started with the `9d04003c` dependency snapshot and
the source, test, tool and public changes through `86a51146`. The production
bundle used for the final checks includes the changes in `a7c24f1b`.
The build stamp still identifies the snapshot. TypeScript, scoped ESLint,
Prettier and 111 Vitest cases in actions, guide and landingJourney passed.
All 16 Playwright cases passed across Chromium and Linux WebKit. Each ran
the four new tests, compact dry-ship warnings, dry recovery with Space,
simulated pad holds and touch Stop rotation. The sandbox was deleted.

I also connected the live flight ticks, actions and HUD in an isolated
Chromium page on Boat. With the real 25 m Moon start, I set fuel to 2 kg
and refreshed engine level zero. At 3% trim the first tick showed impact
risk. At 48 ticks it still showed that warning with 0.695 kg left. At 96
ticks the HUD read 0% and “Impact risk · Thrust off” at 24.37 m. Separate
full-tank runs kept neutral reminders through Approach's intentional coast
and 24% braking and a 16% Level hover. This check used simulated input and
audio adapters and no scene renderer.

A brief control acknowledgement still occupies the one log region. The
four-second Level message can leave little reaction time if the pilot
continues descending at 3%. The warning was visible before the command
and returned at 5.17 m in the captured run. No native Apple hardware,
physical gamepad, hosted flight or signed-in account was exercised.
