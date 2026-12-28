# G171 · A late stop over uneven ground on Io

The [three flight regressions](../../../../tests/roughRecovery.test.ts)
start 8 m above Io at latitude −15.787230748683214°, longitude
−35.80138555727899°, in Sandbox with seed 1. The ship flies North +1 m/s.
The pilot reads the deck every six 60 Hz ticks, counting the first
reading as 0.0 s. On the northbound flights, 120.2 kg covers about
53.6 s of hover and reads 119.9 kg at that first sample. The reversal
starts with 119.9 kg before the first tick.

All three pilots tap Zero rates at 2.5 s. Drift drops below 0.08 m/s
at 8.1 s with 8.16 m of clearance. They tap Settle at 10.6 s.

## Failure and recovery

On `569d311a` the first **Rough · Zero rates** warning appeared at
17.7 s with 4.96 m of clearance. After the 20.2 s tap the deck called
for sideways motion at 20.3 s. The fuel cue disappeared at 21.0 s,
3.486 m above the ground, before the pilot could act. Both 2.5 s
tests failed there. The three-second pilot lost **Zero rates** during
the descent, before the tap. The seven existing tests passed.

In a separate flight on that base I followed the fallback climb with
Vertical +1 at 23.5 s, Zero rates at 28.3 s and North +1 at 31.3 s.
The first clear footprint came at 45.4 s with 13.32 kg left at 8.64 m.
Tapping Zero rates at 47.9 s and Settle at 50.4 s ended in a dry crash
at 53.9 s. Even selecting Settle immediately at 45.4 s crashed at 53.4 s.

With G170's initial clearance change (`f6215b22`), both 2.5 s flights
passed. The slower pilot still lost the stop instruction. With
[G170](../G170/HANDOFF.md) source blob `7baa84b7`, the first warning
came at 17.3 s over a 5.16 m gap. The late pilot still waited until
the original 5 m crossing to start reacting.

| Response to fuel warnings | Zero rates | Sideways tap and gap | Stop on clear ground | Settle | Fuel on support |
| --- | ---: | --- | ---: | ---: | ---: |
| 2.5 s | 19.8 s | North +1 at 22.4 s, 3.60 m | 39.2 s | 41.8 s | 1.10 kg |
| 2.5 s from the 5 m crossing | 20.2 s | North +1 at 22.8 s, 3.40 m | 39.6 s | 42.2 s | 1.10 kg |
| 3 s | 20.3 s | North −1 at 23.4 s, 3.35 m | 28.7 s | 32.2 s | 27.12 kg |

The tests check the live fuel cues, movement faster than 0.5 m/s in
the chosen direction before stopping over clear ground, and full
integrity on supported gear half a second after touchdown. These
controller flights use the real terrain and contact simulation.
The pilot chooses the direction. The tests do not render the panel,
exercise a physical device or guarantee other routes.

## Checks

On Boat `bx_k4tgbfhx`, all 98 checks across seven suites passed with
G170's `landingRisk.ts` over the base and test blob `2c68e9cb`.
Scoped formatting, lint and Node TypeScript passed. No production
changes are included here. Boat returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/roughRecovery.test.ts tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot
node_modules/.bin/prettier --check tests/roughRecovery.test.ts
node_modules/.bin/eslint tests/roughRecovery.test.ts --max-warnings 0
node_modules/.bin/tsc -p tsconfig.node.json
```
