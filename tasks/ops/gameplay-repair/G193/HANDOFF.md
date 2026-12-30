# G193 · Landing after Abort during a survey burn

Boat `bx_qzwc2rgh` · base `4daa312f` · [flight tests](../../../../tests/surfaceSurvey.test.ts)
at `4bffbc88` · G192 guidance `7ce4e678` and `55efad07`.

## Reproduction

Use seed 1 and longitude 0° in stock Exploration. Start with the last
25 m of a practice landing. Set 18,000 kg once on support. File First
light, accept Two bearings and resume. Launch, try To orbit, then use
Level at full throttle. Cut at Up 100 m/s from 30° S on Enceladus
or 30 m/s from the equator on Mimas. Scan at 3 km Pad gap, resume,
plan Survey course and execute. Measure firing from the settled ignition
time and duration. Abort at 50% on Enceladus or 75% on Mimas.

Use 100× until the descent returns to 1×. On the base, both impact
warnings said **Landing → Approach**. Open the panel after 3 s and try
Approach 2 s later. Drift was 94.18 and 85.14 m/s respectively. Both
attempts returned **Use Descend and hover first**.

Waiting 5 s after refusal, choosing Rate, Zero rates 1 s later and
Pace 4× another 2 s later gave time to brake. Selecting Approach 2 s
of pilot time after drift reached 80 m/s still lost both ships.

| World | Drift on acceptance | Pad gap | Time to impact | Drift at impact |
| --- | ---: | ---: | ---: | ---: |
| Enceladus | 79.66 m/s | 3,167 m | 274 s | 80.52 m/s |
| Mimas | 79.87 m/s | 4,309 m | 565 s | 80.31 m/s |

Approach initially coasted. Drift rose past its limit before braking.
The controller released the ship and each used less than 0.001 kg
between acceptance and impact.

## Timing the handoff

In separate base simulations, choose Rate directly 5 s after the
warning. Keep the same delays for Zero rates, Pace and Approach.
Pace resets when changing mode, so select 4× again after 2 s.
All six reached a clear hover and landed on support. These are peak
drift readings during Approach, sampled after groups of 60 Hz ticks.

| Drift cue | Enceladus | Mimas |
| --- | ---: | ---: |
| 70 m/s | 70.27 m/s | 70.19 m/s |
| 75 m/s | 75.36 m/s | 75.16 m/s |
| 79 m/s | 79.43 m/s | 79.16 m/s |

At 75 m/s, the waits from Zero rates to the cue were 817 and 1,343
simulated seconds. Mimas reached 46.1° before the handoff. Enceladus
crossed 45° in Approach at 507 m Pad gap and 58 m/s drift. The old
mission advice sent both pilots to Scan. The lower-drift controls
also landed directly with Approach after Abort at 25% on Enceladus
(48.72 m/s) and 65% on Mimas (73.77 m/s).

## Regression

The two high-drift cases and the 25% control use the actual planner,
Abort, landing commands, paced steps, contact solver and mission log.
The tests follow the first change in the slowing instruction, allow
two seconds to select Approach at 4× and check guidance through 45°.
At the 8 m hover wait 2 s for Rate and 1 s for Settle −0.5. Check
full integrity, stable support and the original reading in a verified
flight record. The display, devices and storage are substitutes.
These checks do not cover browser layout, durable storage, arbitrary
sites or other tap timings.

On `4daa312f` both high-drift cases failed at the impact warning.
The direct Approach control passed. With G192 through `55efad07`,
all three passed. The first two reached 45° before descending to
50 m. The tests took 24.1 s, 44.0 s and 2.4 s on Boat. The other
20 survey and bearing recovery tests also passed. The earlier
candidate had a TypeScript error in the short-screen Auto button.
The follow-up corrected it and the Node typecheck, ESLint and
Prettier passed. The tested file matched the committed Git blob.

```sh
node_modules/.bin/vitest run tests/surfaceSurvey.test.ts -t 'after Abort' --reporter=verbose
node_modules/.bin/vitest run tests/surfaceSurvey.test.ts tests/bearingRecovery.test.ts -t '^(?!.*after Abort)' --reporter=verbose
node_modules/.bin/tsc -p tsconfig.node.json
node_modules/.bin/eslint tests/surfaceSurvey.test.ts --max-warnings 0
node_modules/.bin/prettier --check tests/surfaceSurvey.test.ts
```
