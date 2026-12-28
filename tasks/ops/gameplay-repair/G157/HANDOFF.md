# G157 · Atmospheric landing reserve

At `7dd6e70c` the panel stopped warning on uneven Mars ground with
70.5 kg left. At 8 m in Rate the first warning came from the pilot at
under 15 s of hover. In half-second samples, immediate Settle crashed
on Mars and reached support with an empty tank on Io.

The [panel](../../../../src/ui/landingRisk.ts) now checks the existing
reserve in the final 40 m of slow Rate flight in air, before and after
gear deployment, and at the 8 m Approach hover. A rough footprint keeps
the fuel caution. Before suggesting a climb at 5 m or less, allow for
drift, eight seconds to change controls and a Settle from 5 m. With
less fuel, keep Zero rates for a moving target and show the hazard
once the target is zero. Physics and the G154 braking limits are unchanged.

## Controller and gear

Sandbox seed 1, 60 Hz, Boat `bx_adwxwg26`. A probe sampled the deck every
0.1 s and allowed three seconds for each control. Approach flew from
the usual 25 m start to hover before the pilot chose Rate and then
Settle. All four ships reached stable support with full integrity.

| Body | Start | First fuel cue | Fuel at Settle | Fuel at support |
| --- | --- | --- | --- | --- |
| Mars | Rate 8 m, 170 kg | 5.5 s | 130.0 kg | 53.6 kg |
| Io | Rate 8 m, 90 kg | 9.3 s | 62.4 kg | 25.8 kg |
| Mars | Approach, 250 kg | 28.8 s | 86.0 kg | 10.2 kg |
| Io | Approach, 130 kg | 33.7 s | 40.7 kg | 4.3 kg |

At 3 m on Mars with 130 kg and East 1 m/s, Zero rates appeared at 6.6 s,
Settle at 9.7 s and **Low fuel · Uneven ground** at 12.4 s. Waiting in
place kept the warning until burnout at 27.7 s and ended in a crash.
Selecting West 1 m/s at 15.6 s for three seconds cleared this site.
Zero rates followed immediately by Settle landed intact with 11.7 kg.
The pilot chose the direction. The panel cannot predict safe terrain
ahead or guarantee time for another manoeuvre.

The five new [regressions](../../../../tests/landingReserve.test.ts)
and updated gear handover assertion failed on the base. All 75 tests
in the six suites below passed after the change, as did the three
static checks. No browser or device checks. Independent review remains
with the lead.

```sh
pnpm exec vitest run tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot
pnpm exec eslint src/ui/landingRisk.ts tests/landingReserve.test.ts --max-warnings 0
pnpm exec prettier --check src/ui/landingRisk.ts tests/landingReserve.test.ts
pnpm exec tsc -p tsconfig.node.json
```
