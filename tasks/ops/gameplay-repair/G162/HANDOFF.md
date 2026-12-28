# G162 · Low fuel over uneven ground

OP102 reproduced on `091365c1`. The [G157](../G157/HANDOFF.md) climb
allowance missed the time to climb, stop, move clear, stop again and
descend from the new height. Following that cue lost all 18 stationary
starts below. The 4.5 m Mars flight with 132 kg first warned at 4.4 s
with 111 kg left.

The [panel](../../../../src/ui/landingRisk.ts) now offers **East or North
±1 m/s** in a low Rate hover over uneven ground. It allows six seconds
for Zero rates and Settle in addition to drift and descent. During the
move it says **Zero rates once clear**. A clear footprint changes that
to **Zero rates to stop**, then the pilot can select Settle. If the
ship crosses onto uneven ground just after selecting Settle, stop the
descent first.

This exception covers free flight at 3.5–5 m, leaving half a metre
above gear handover for terrain changes. A nominal 4 m lunar hover
already reads just under 4 m before moving. Keep the 1 m/s combined
target, 1.1 m/s drift and tilt below 10°. Faster moves, steep slopes,
lower gaps and gear contact retain the stop or hazard warning. No
changes to the controller, gear, or ordinary flight with ample fuel.

## Controller results

Boat `bx_mhdrjcm5`, Sandbox seed 1, 60 Hz physics, 10 Hz deck samples.
The temporary OP102 probe matched the new East or North wording.
The final runs followed the cues with no automatic stop on a clear
sample and no movement inferred from a hazard alone. All 29 reached
support at full integrity.

| Start | Controls | Flights | Fuel at support |
| --- | --- | ---: | --- |
| Rough Mars, 4, 4.5, 4.9 m, 132 or 160 kg | East ±1 m/s, 3 s per action | 12 | 0.7–20.6 kg |
| Rough Moon, same heights, 58 or 70 kg | East +1 m/s, 3 s per action | 6 | 2.5 kg |
| Mars starting clear at East +1 m/s, 154 kg at 4, 4.5 and 4.8 m, 160 kg at 4.8 m | After braking, move either way, 2 s per action | 8 | 0.4–19.8 kg |
| Mars at 4.5 m, 172, 176 or 180 kg, first warning on uneven ground | Keep East +1 m/s until clear, 2 s per action | 3 | 41.1–48.9 kg |

At 4.5 m with 154 kg, the ship reached uneven ground while braking
at 12 s. At 4.8 m it crossed at 12.3 s, 0.2 s after selecting Settle.
Stopping that descent and moving west left 3.4 kg at support.
The pilot still chooses the direction. The deck cannot predict the
distance to clear ground. Other terrain, engines, reaction times and
native devices remain unverified.

## Combined recheck

The five new [flights](../../../../tests/landingReserve.test.ts) and
[guard test](../../../../tests/landingBraking.test.ts) failed on the
base and passed with the change. All 81 tests in six suites passed,
as did scoped ESLint, Prettier and `tsc -p tsconfig.node.json`.

The [panel test](../../../../tests/landing-deck/panel.pw.ts) named
**low fuel keeps the instructions to leave a rough site** captures
`rough-sidestep.png` at 320 × 480 and checks the stop tap and Settle
control. Five focused tests passed on each of Chromium, WebKit and
Firefox. These use an isolated panel with supplied readings. The
controller tests fly the actual ship separately. Boat returned 404
after deletion. Combined review and shared interface notes remain
with the lead.

```sh
node_modules/.bin/vitest run tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot
node_modules/.bin/playwright test -c tests/landing-deck/playwright.config.ts panel.pw.ts -g 'low fuel|last fuel warning|Rate follows the full footprint' --reporter=list
```
