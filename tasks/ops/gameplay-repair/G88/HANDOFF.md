# G88 · Impact warnings after Cut, direct thrust and atmospheric entry

On the original build a pilot could silence the impact warning by cutting
thrust and pressing **Z**, or by briefly firing the engine before **Z**.
Both inputs released the landing instruments. The flight log then showed
“Attitude · damp” during the fall. In air, the guide reports the atmosphere
before it evaluates a coast through the surface.

[The closed-deck HUD](../../../../src/ui/index.ts) now checks the immediate
landing danger independently of that forecast. After assist ends, the
[estimate](../../../../src/ui/landingRisk.ts) uses clearance above terrain
when measured, otherwise altitude, less 8 m for the pads. It projects the
ship's velocity and thrust onto the local vertical and accounts for
tangential speed. A dry engine supplies zero lift. A live danger takes
priority over commands, survey receipts and routine thermal readings.
The separate autosave warning stays visible. Pausing permits feedback
again and the end-of-flight dialog retains the cause.

## When to warn

For Manual and Level, look for a downward speed above 0.7 m/s now or
within ten seconds and a projected pad speed above that same threshold.
Keep the sign of a climb. At 32.5 m above the Moon, a 5.95 m/s climb
at 14.8% trim against 16.2% hover is still climbing ten seconds later.
The same initial speed down warrants an immediate alert.

Within 5 km, interrupt commands in the final 40 m or when the ship needs
the remaining distance for ten seconds of reaction and full upright
braking. Without enough braking authority, there is no braking margin.
On the Moon at 500 m, a steady 1 m/s descent leaves time for feedback.
At 41 m/s down it needs about 510 m to react and stop. The old tilted
hover test expected a warning at 0.7 m/s down with 2° of tilt at 500 m
or 5° at 100 m. Both descents still have ample margin. The same tilt and
speed at 25 m still warn. Outside 5 km an orbital collision forecast can
still outrank a landing reminder, while ordinary commands remain readable.

The estimate ranks messages only. It assumes constant acceleration and
cannot anticipate a change of attitude, terrain ahead, air resistance or
later fuel exhaustion. Rate and Approach retain their controller checks,
including intentional coasts. The open deck keeps its own guidance.
No changes to physics, the guide, save data or lesson layout.

## Browser reproduction

Use the [flight warnings tests](../../../../tests/e2e/flight-warnings.spec.ts)
at `/play?seed=1&body=moon&lat=15&lon=112`. The captures use Chromium
at 390 × 844, Low graphics at 0.5 scale. Only animation timestamps are
controlled. The controls, fuel consumption, flight and HUD run in game.

1. From the shared 25 m hover, choose Manual, set 3% and close the deck.
   Either press **X** immediately or wait 0.5 s, hold **Space** for eight
   60 Hz ticks and release it. The thrust reading drops to 0% and the
   altitude label switches from pad gap to AGL.
2. Press **Z** at 0.5 s after Cut or at 1 s for Space. Two seconds later
   press **F** to scan and two seconds later **Z** again. On the original
   build both cases failed at the first **Z**. On the repair, the alert
   remains visible at each input and after the survey, with “Reload loses
   rewards” below Collect. Pause, press **Z** and check the refusal.
   Resume, check the red alert and let the ship hit the ground.
3. In a separate Manual hover, use full trim for 44 ticks then 14.8% for
   52 ticks. Close the deck while climbing at about 6 m/s from 32 m.
   The [original game](climb-before.png) showed a red alert at 32.5 m
   and 6.03 m/s. The repair shows “Throttle set” instead. **F** then
   leaves the [unsaved survey receipt and landing reminder](climb.png)
   visible together at 41.4 m. The HUD rounds the throttle to 15%.

| Input | Original after Z | Corrected after Z | Corrected after survey and second Z |
| --- | --- | --- | --- |
| Cut | [Attitude](cut-before.png) | [Thrust off](Cut-0.png) | [15.7 m AGL](Cut-2.png) |
| Brief Space | [Attitude](space-before.png) | [Thrust off](Space-0.png) | [18.6 m AGL](Space-2.png) |

## Verification

Boat `bx_kbxn4vz5` used the prepared `f5a1067b` snapshot with the same
game source as `44dd7d61`. The original production bundle reproduced
both missing alerts. Rebuilding the original source also reproduced
the false climb alert. The repaired bundle used `c1359144` and retained
the snapshot build stamp. Unit tests are in `20fcdf90` and the browser
checks in `cbf8b24b`. TypeScript, scoped ESLint and Prettier passed.
All 118 Vitest cases across landingRisk, actions, guide and landingJourney
passed. The build emitted Vite's large chunk advisory.

All seven flight warning cases passed in both Chromium and Linux WebKit
(14 passes). These included dry thrust in orbit, burnout on an impact
course, safe Settle, repeated heading inputs and the restoration of Drag
and Cooling after release. The [G85 cockpit lesson](../../../../tests/m6-onboarding/lesson-view.pw.ts)
also passed in Chromium through inspection, warp refusals, full thrust
and burn completion. Its first concurrent launch encountered the Vite
preview lock, so it ran separately after the flight warnings suite.

G89 owns the separate atmospheric browser checks. The lead reported six
passes on this source, including safe hover. I did not run that suite.
No hosted service, native Apple device, physical controller or signed-in
account was used here.

The assigned sandbox was deleted after retrieving the captures.
