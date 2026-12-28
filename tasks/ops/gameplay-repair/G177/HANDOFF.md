# G177 · Four seconds to stop over uneven ground

The [landing deck](../../../../src/ui/landingRisk.ts) now asks for
**Rough · Zero rates** from 5.7 m on a powered Settle or slower Rate
descent over uneven ground. At −0.5 m/s that allows four seconds before
3.5 m, plus 0.2 m for sampling and drift. The low sidestep cue and extra
fuel allowance still start at 5.2 m over uneven ground. The gear handover,
projected stop, thrust, fuel use and terrain are unchanged. A patch first
detected lower down can still leave less time to react.

I rejected applying 5.7 m to the whole decision. Starting at a 5.5 m
hover with 36 s of fuel, the pilot would wait for a clear site before
stopping a traverse. That lost two previously successful three-second
southbound flights on Mars and the Moon. The narrower change kept both.

## Io replay

Sandbox seed 1 at −15.787230748683214°, −35.80138555727899°, 8 m.
North +1 m/s at the start, Zero rates at 2.6 s and Settle at 10.7 s.
Times count from the start, with the first reading at 0.1 s. Each pilot
committed to the first rough stop and then took 2.5 s per action, choosing
one of North, South, West and East at 1 m/s. Each row includes all four
headings at 53.6, 57 and 65 s of hover fuel.

| Delay before Zero rates | Base supported | G177 supported | Base gap at tap | G177 gap at tap |
| --- | ---: | ---: | ---: | ---: |
| 2, 2.5 and 3 s | 36/36 | 36/36 | 3.67–4.16 m | 4.16–4.66 m |
| 3.4 s | 12/12 | 12/12 | 3.47 m | 3.96 m |
| 3.7 s | 2/12 | 12/12 | 3.32 m | 3.82 m |
| 4 s | 0/12 | 12/12 | 3.17 m | 3.67 m |

The base cue appeared at 17.4 s and ended at 20.8 s. At 3.7 s delay
the two smaller budgets left the ship hovering below 3 m until burnout.
With 65 s the pilot followed the climb at 23.7 s, selected Vertical +1,
then tapped Zero rates at 29.4 s. Only south and west landed. At four
seconds all three budgets ended in a dry crash. Cancelling the late
tap instead let Settle land at this particular site. All six cancellation
checks (two delays, three budgets, north if needed) landed on both builds.

The new stop instruction appeared at 16.4 s, with 5.66 m of clearance.
With 53.6 s the fuel prefix appeared at 17.4 s during the same instruction.
After four seconds the pilot tapped Zero rates at 20.4 s and selected
the sidestep at 23.0 s with 3.35 m left. With 57 s the fuel prefix
arrived at that tap.
With 65 s it arrived during the traverse or braking. The pilot never had
to restart the stop timer or climb. No new sideways command was offered
at or below 3 m or with the projected stop at or below 3 m.

| Hover budget | North (kg) | South (kg) | West (kg) | East (kg) |
| --- | ---: | ---: | ---: | ---: |
| 53.6 s | 1.38 | 28.48 | 27.82 | 0 |
| 57 s | 8.95 | 27.76 | 27.40 | 4.81 |
| 65 s | 26.79 | 45.21 | 45.08 | 22.64 |

The table shows fuel remaining after four-second stops. With 53.6 s of
fuel the eastbound flight also landed dry at 3.4 s, where the old flight
had 1.54 kg. When drift ends
on clear ground the fuel prefix can drop as the sidestep allowance ends.
On the 57 s southbound flight with a two-second stop it returned after
0.2 s, with Settle offered continuously.

## Other matched flights

| Start | Base supported | G177 supported |
| --- | ---: | ---: |
| Settle from 6 m, 36 s of hover, 2, 2.5 or 3 s per tap | 67/72 | 71/72 |
| Settle from 6 m, 42 s of hover, 2 or 3 s per tap | 48/48 | 48/48 |
| Settle from 6 m, 36 s of hover, 4 s to stop then 2.5 s per tap | 4/24 | 22/24 |
| Hover at 5.5 m, 36 s of hover, 2 or 3 s per tap | 39/48 | 39/48 |
| Io 8 m, 2 or 3 s for every tap including the opening pair | 19/24 | 19/24 |
| First five [G175](../G175/HANDOFF.md) rough and braking starts plus three clear hovers | 8/8 | 8/8 |

The first four rows used all four directions at the first three sites
in [roughRecovery](../../../../tests/roughRecovery.test.ts), roughMars
and roughMoon in [landingReserve](../../../../tests/landingReserve.test.ts)
and the [G170](../G170/HANDOFF.md) Moon site at −6.806543°, 90.977729°.
Cancelling instead of committing to the four-second stop from 6 m gave
the same counts. West on the first Mars site and north on the G170 Moon
site still ran dry after crossing short clear patches. At three seconds
per tap the southbound flight at roughMars still failed with 36 s of
hover fuel. Changing the opening timings on Io missed the rough stop
entirely. No previous success was lost in any group. A fixed heading
can still take longer to reach a clear patch than the tank allows.

## Method and checks

Boat `bx_9kddgqnv` at `d131bc65` had identical landing code to
`06eb24ba`. A temporary pilot used the same journey, terrain, Rate
commands and Rapier gear as the controller tests, with 60 Hz physics
and 10 Hz readings. It used the two cue functions and modelled the
ordinary panel fallbacks. A changed action cancelled a pending tap
except for the specified committed stop. The climb pilot began reacting
to stop the climb at 5.5 m. Hover budgets used unrounded initial fuel
from the starting local gravity and Sandbox exhaust speed (120.259,
127.968 and 146.145 kg to three decimal places on Io). Success
required supported gear at full integrity after another half second.
These are selected simulations without browser or physical input.

The new [four-second flight](../../../../tests/roughRecovery.test.ts)
and the 5.7 m stop assertion in the
[braking checks](../../../../tests/landingBraking.test.ts) failed on
the base. The old late flights keep their original tap heights.
All 104 tests in seven suites passed with G177. Scoped Prettier, ESLint
and both TypeScript checks passed. Boat returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/roughRecovery.test.ts tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot --no-color
node_modules/.bin/prettier --check src/ui/landingRisk.ts tests/roughRecovery.test.ts tests/landingBraking.test.ts
node_modules/.bin/eslint src/ui/landingRisk.ts tests/roughRecovery.test.ts tests/landingBraking.test.ts --max-warnings 0
node_modules/.bin/tsc -p tsconfig.node.json
node_modules/.bin/tsc -p tsconfig.json
```

On integration the lead should update the descent cue to 5.7 m and
reaction time to four seconds in [INTERFACES.md](../../../../INTERFACES.md)
and [DECISIONS.md](../../../../DECISIONS.md), keeping the fuel and hover
limits. Independent Opus verification remains with the lead.
