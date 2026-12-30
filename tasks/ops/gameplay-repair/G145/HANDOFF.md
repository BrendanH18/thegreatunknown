# G145 · Fuel for the last 40 metres

The [reserve tests](../../../../tests/landingReserve.test.ts) use the
[G141 journey](../G141/HANDOFF.md) on Boat `bx_3v7gg2cw`. Each run starts at
the automatic site in Sandbox with seed 1 and the level 3 engine. The
flight advances at 60 Hz. Read the panel every half second. Allow three
seconds to act on a caution. From Approach or inherited trim, choose Rate
and allow another half second before Settle −0.5. Successful recoveries
require supported gear, an intact hull and fuel remaining.

## Reproduction on c3348a46

All nine new failure cases in `87453591` failed. The original eleven
passed. In separate control flights, all six Rate descents below first
asked for 0.5 m/s at 38–40 m without a fuel caution. Choosing Settle one
second later cost all six ships. Taking Approach at 3.5 seconds instead
and waiting three seconds at hover before Settle saved all six.

With 90 kg at 150 m on the Moon in Rate −5, the warning disappeared at
38.1 m with 47.6 kg left. At 15 m, Manual on the Moon and Level on
Mercury rose to 31.0 m and 36.3 m respectively before running dry
without a caution. Following the original Approach recommendation from
3,500 m and then waiting 20 seconds on the Moon or 15 seconds on Mercury
at the 8 m hover gave no fuel caution. Both late Settle attempts lost
the ship.

## Recheck with G144 at 65e9a141

These readings come from temporary probes using the same fixture.
The 150 m flights accepted the first suggested Approach after the
reaction delay. The 3,500 m flights first followed that recommendation,
then waited for the fuel warning at hover. For trim, inherit three
seconds of Rate zero at 15 m. The last column records fuel at support.

| World | Start and control | Fuel at warning | Fuel after landing |
| --- | --- | --- | --- |
| Moon | 150 m, Rate −3 | 190.0 kg | 98.7 kg |
| Moon | 150 m, Rate −5 | 150.0 kg | 61.3 kg |
| Mercury | 150 m, Rate −3 | 419.6 / 479.6 kg | 214.3 / 272.4 kg |
| Mercury | 150 m, Rate −5 | 340.0 / 380.0 kg | 139.3 / 178.0 kg |
| Moon | 3,500 m, 300 kg, Rate zero | 254.0 kg, then 58.0 kg at hover | 17.9 kg |
| Mercury | 3,500 m, 500 kg, Level | 482.7 kg, then 106.2 kg at hover | 13.6 kg |
| Moon | 15 m, 120 kg, Manual and Level | 91.4 kg | 21.9 kg |
| Mercury | 15 m, 180 kg, Manual and Level | 163.5 kg | 5.5 kg |

Both trims kept warning until dry when left alone on each world.
Mercury had little margin to wait longer. In the 90 kg flight the
caution persisted through the unaffordable Settle until exhaustion.
With 400 kg on the same path the ship landed without a fuel caution.

The final reserve suite had nine failures and twelve passes on the
original build. With G144, all 36 tests across landingReserve,
landingRisk and panelDescent passed. Scoped ESLint and Prettier and
`pnpm exec tsc -p tsconfig.node.json` passed. Boat returned 404 after
deletion.

The permanent cases keep the larger Mercury tanks at each descent speed
and one trim per world. They test the deck commands and advice functions.
Screen layout, actual taps, player reaction times, other terrain and
other engines remain outside this check.
