# G175 · Two recoveries on Io

The [controller tests](../../../../tests/roughRecovery.test.ts) start in
Sandbox with seed 1, 8 m above Io at −15.787230748683214°, −35.80138555727899°.
The pilot selects North +1 m/s. Physics runs at 60 Hz and the pilot reads
the deck every six ticks. Times here start at launch, so the first reading
is at 0.1 s. Zero rates at 2.6 s and Settle at 10.7 s put the ship over
uneven ground. Each decision takes 2.5 s except for the delayed stop.

## What happened

- **57 s of hover** (127.97 kg). On `a7feed92` the panel called for a
  climb at 17.8 s over a 4.96 m gap. Raising Vertical to +1 at 20.3 s,
  stopping at 8 m and moving north ended in a dry crash at 58.3 s.
  Stopping the climb at 5.6 m also ended in a crash. On G174 the
  ordinary **Rough · Zero rates** cue appeared at 17.4 s. The pilot
  tapped Zero rates at 19.9 s and chose North +1 at 22.5 s. The low fuel prefix
  arrived as the pilot tapped, with the same instruction. Zero rates
  at 39.2 s and Settle at 41.8 s led to support with 8.98 kg.
- **53.6 s of hover** (120.26 kg). The pilot committed to Zero rates
  at the 17.4 s warning and tapped 3.4 s later. At 3.47 m the deck
  had just stopped recommending an interruption to Settle. The pilot
  now had a powered hover target. On the base the move cue lasted from
  20.9 to 22.0 s, disappearing at 3.19 m. Waiting for a usable cue
  ended in a dry crash at 54.2 s. With G174 the cue held until the
  pilot chose East −1 at 23.4 s over a 3.15 m gap. Zero rates at
  27.8 s and Settle at 31.9 s led to support with 27.83 kg.

## Matched flights

An adaptation of OP117's temporary pilot ran each start separately with
the old and new guidance. It applied the panel's warning priority to
the actual controller and terrain readings. A changed action cancelled
the pending tap except for the deliberate late stop. The pilot chose
the heading. A landing counted only if the gear still supported the
ship at full integrity half a second later. Fuel below is in kg. The comparison used
unrounded hover budgets, while the tests use fuel to two decimal places.

| Start and direction after the stop | Base | G174 |
| --- | ---: | ---: |
| Io 57 s north | Crash | 8.984 |
| Io 53.6 s delayed, west | Crash | 27.827 |
| Io 53.6 s delayed, south | Crash | 28.919 |
| Io 53.6 s prompt, north | 1.416 | 1.416 |
| Io 57 s south | 2.226 | 27.760 |
| Io 80 s north | 21.528 | 48.545 |
| Io 150 s north | 167.645 | 207.524 |
| Mars 4.5 m north | 59.007 | 58.544 |
| Io 4.4 m north | Crash | 21.938 |
| Mercury 4.8 m east | 16.446 | 22.872 |
| Mercury braking, north | 30.239 | 30.239 |
| Moon braking, south | 7.893 | 7.893 |
| Clear 8 m hover on Io | 157.384 | 157.384 |
| Clear 8 m hover on the Moon | 161.195 | 161.195 |
| Clear 8 m hover on Mars | 210.631 | 210.631 |

G174 kept all 11 previous landings and gained four. The rough hovers
and braking flights used the first five sites and reaction times from
the test file. The clear starts used the same Io site with 200 kg
and (0°, 0°) on the Moon and Mars with 200 and 300 kg. The delayed
southbound flight briefly lost its braking status at gear handover
from 29.2 to 29.6 s, then offered Settle and landed. The westbound
regression stays above handover until Settle. These selected flights
cannot predict another slope or heading. Browser and device checks
are separate.

## Checks

Boat `bx_57mpbsrd` started at `a7feed92`. With the original risk code
and a temporary adapter for the old inline low-gap branch, both new
tests failed on the messages above and the ten earlier tests passed.

Using both production files from `8d318017` over that base, the 15
matched flights repeated the results above. All 92 tests in the six
suites below passed, including all 12 rough recoveries. Scoped lint,
formatting and Node TypeScript passed. An earlier run also included
the base braking suite. Its single failure was the old assertion against
moving at 3.1 m while powered and level. [G174](../G174/HANDOFF.md)
verified the revised braking suite separately. Boat returned 404 after
deletion.

```sh
node_modules/.bin/vitest run tests/roughRecovery.test.ts tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts --reporter=dot --no-color
node_modules/.bin/prettier --check tests/roughRecovery.test.ts
node_modules/.bin/eslint tests/roughRecovery.test.ts --max-warnings 0
node_modules/.bin/tsc -p tsconfig.node.json
```
