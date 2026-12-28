# G166 · Low Rate hover over uneven ground

OP106 on `1f132931`. The [fuel check](../../../../src/ui/landingRisk.ts)
adds 11 seconds to the usual 15 seconds plus descent for a free Rate
hover from 3.5 to 5 m over uneven ground or during lateral movement.
Allow three seconds each to start and stop and about five to reach
1 m/s. Keep the allowance through a clear patch while the ship is moving
or braking. A stationary hover over clear ground keeps its usual reserve.

Keep Zero rates first until the vertical drop alone leaves less than
three seconds of hover. Only then can Settle brake a slow move over a
clear site in this height range. Still check drift for powered versus
last-chance advice. While crossing uneven ground on that last tap, the
deck says **Move until clear**. The pilot chooses the direction. The
speed, tilt, gear, contact and engine limits are unchanged.

## Controller and gear

Boat `bx_ye3773u3`, Sandbox seed 1, 60 Hz simulation, 10 Hz deck. A
temporary copy of the OP106 pilot waited for the same action throughout
each reaction interval. Success required sustained support with full
integrity. The two columns show intact ships out of 48 and 24.

| Warning and control | Uneven start | Moving from clear ground |
| --- | ---: | ---: |
| Base | 36/48 | 21/24 |
| Eight extra seconds on uneven ground alone | 36/48 | 21/24 |
| Eight extra seconds and immediate Settle on every slow clear crossing | 40/48 | 16/24 |
| G166 | 42/48 | 24/24 |

The stationary starts used the [Mars and Moon sites](../../../../tests/landingReserve.test.ts)
at 4, 4.5 and 4.9 m, both signs of East and North at 1 m/s, and three
seconds per tap. Mars used 132 or 160 kg and the Moon 58 or 70 kg.
The 11-second allowance recovered North −1 on Mars at 4 and 4.5 m
with 160 kg. Both reached support dry. Continuing the same way after
another rough patch still lost all three 132 kg starts in that direction
and 160 kg at 4.9 m. West on the Moon at 58 kg landed dry at 4 m and
failed at 4.5 and 4.9 m. A blind direction can take longer than the
remaining fuel allows. The deck has no forward terrain sample.

The moving starts used Mars East +1, two or three seconds per tap,
either sign of East for a retry, 154 kg at 4, 4.5 and 4.8 m, 160 kg at
4.8 m and 172 or 180 kg at 4.5 m. All stopped before the rough patch
with the new warning. The same 12 starts with North −1 for a retry
also landed. No previous win was lost. The regression tests separately
delay braking to the old warning position to exercise an actual crossing
during braking and after Settle. A six-second cutoff for combining taps
changed the control while pilots were reacting. The final check keeps
the separate stop longer. A late response can still exhaust the reserve.

## Checks

The five new flights and the extended [guard test](../../../../tests/landingBraking.test.ts)
failed against the base. All 86 tests passed in the six suites below.
Scoped ESLint, Prettier and TypeScript passed. No browser or native device
run. G167 owns the broader matrix and the lead owns independent review.
Boat returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot
node_modules/.bin/eslint src/ui/landingRisk.ts tests/landingReserve.test.ts tests/landingBraking.test.ts --max-warnings 0
node_modules/.bin/prettier --check src/ui/landingRisk.ts tests/landingReserve.test.ts tests/landingBraking.test.ts
node_modules/.bin/tsc -p tsconfig.node.json
```
