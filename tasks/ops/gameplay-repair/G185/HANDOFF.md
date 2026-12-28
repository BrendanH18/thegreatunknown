# G185 · Returning to hover after a climb

The [flight regression](../../../../tests/climbRecovery.test.ts) uses the
landing panel’s Rate, Settle, Zero rates, axis, slider and Launch handlers.
It reads the warning or pilot line at 10 Hz during a 60 Hz flight. The DOM
and field log are stubs. Flight, terrain, fuel and gear contact are real.
These checks do not measure screen layout or touch accuracy.

## Flight evidence

Start above Io at 37.55770877908643°, −137.8569636000006° with 8 m of
pad clearance and 203.04412061637 kg of fuel (90 seconds of hover). On
the G181 baseline, selecting Vertical +1 m/s one second after **Raise
Vertical to climb** left **Slope too steep** across 7 m on both approaches.
Continuing without a stop ran both tanks dry at 89.6 s.

With `31a633ed`, **Zero rates at 7 m** changes to **Zero rates to hover**
at the first reading at or above 7 m. The pilot waits for the direction
prompt, chooses East +1 m/s, stops over clear terrain, then selects Settle.
Each Io flight sustained support for another second, retained full integrity
and launched through 7 m at the normal +3 m/s target. The same departure
target over the original slope also avoids the hover instruction.

| Initial descent | Climb | Delay per action | Fuel at support |
| --- | --- | --- | --- |
| Rate −0.2 m/s | +1 m/s | 1 s | 49.80 kg |
| Settle −0.5 m/s | +1 m/s | 1 s | 68.05 kg |
| Settle −0.5 m/s | +0.8 m/s | 2 s | 52.00 kg |

## Short reserves

On Io, select +1 m/s after 7.5 s of Settle. At 60 kg, `95cb77c5` still
suggested waiting for 7 m and offered the hover for only 0.4 s before
the fuel warning replaced it. With `31a633ed` the warning starts as the
ship rises. Both 60 and 63 kg offer a stop at 5.02 m. Continuing to climb
uses up the reserve and restores **Low fuel · Slope too steep** at 5.54
and 6.01 m respectively. The opportunity lasts only 0.6 and 1.1 s.
At 45 kg the panel keeps the hazard throughout. These tests check the
reserve and the advice. They do not establish an affordable route east
from those three starts.

On the Moon, the same manual climb over uneven ground with 63 kg offered
the early stop at 5.03 m. Allowing one second per action for Zero rates,
East +1 m/s and Settle gave sustained support with 2.37 kg remaining.

## Verification

Boat `bx_ceu2ane5` used the prepared dependencies and the source and test
diffs through `31a633ed`. Replaying the eight tests against the successive
landing guidance versions gave six failures on `dd8941db`, two failures
on `95cb77c5` (60 and 63 kg on Io) and eight passes on `31a633ed`.
The combined run passed 50 tests in five files. ESLint, Prettier and all
three TypeScript checks passed. The sandbox returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/climbRecovery.test.ts --reporter=verbose --no-color
node_modules/.bin/vitest run tests/climbRecovery.test.ts tests/lowGravityTraverse.test.ts tests/roughRecovery.test.ts tests/landingBraking.test.ts src/ui/landingRisk.test.ts --no-color --reporter=dot --maxWorkers=2
node_modules/.bin/prettier --check tests/climbRecovery.test.ts
node_modules/.bin/eslint tests/climbRecovery.test.ts --max-warnings 0
pnpm run typecheck
```
