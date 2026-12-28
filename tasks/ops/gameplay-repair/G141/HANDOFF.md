# G141 · Time to recover from a low fuel caution

[Landing reserve tests](../../../../tests/landingReserve.test.ts) use the
[journey fixture](../../../../tests/fixtures/journey.ts) with seed 1 and
the level 3 Sandbox engine. Raise the ship along local up from the automatic
practice site and set the initial tank before opening the flight. Fly at
60 Hz and read the deck every half second. For Manual and Level, start in
Rate zero and inherit hover trim after three seconds.

On the first live fuel caution, leave the current controls alone for three
more seconds. Choose Approach, wait for the 8 m hover over a clear site,
then select Settle at −0.5 m/s. Check for real gear support and an intact
hull. The paused case instead stops the clock at each reading and checks
the local braking estimate and impact forecast, resuming between readings.

## Reproduction on 5f929e2b

All four live Rate cases in `c2b61e04` ran dry before reaching hover.
The expanded suite at `ff8ba7f7` failed 10 of 11 tests. Only the healthy
flight passed. The paused case also ran dry. In control runs I switched to
Approach 3.5 seconds after selecting the starting mode, without waiting
for a warning. Each of those ships landed.

| World | Start | Controls | First warning on the original build | Fuel after early landing |
| --- | --- | --- | --- | --- |
| Moon | 3,500 m · 300 kg | Rate 0 | 126.2 kg at 3,500 m | 69.0 kg |
| Moon | 3,500 m · 600 kg | Rate −10 | 62.4 kg at 921 m | 365.4 kg |
| Moon | 1,500 m · 500 kg | Rate −3 | 59.7 kg at 867 m | 324.4 kg |
| Mercury | 3,500 m · 700 kg | Rate −10 | 160.3 kg at 2,384 m | 243.0 kg |
| Moon | 3,500 m · 300 kg | Manual | None before dry at 3,751 m | 62.9 kg |
| Moon | 1,000 m · 200 kg | Level | None before dry at 1,076 m | 42.6 kg |
| Mercury | 3,500 m · 500 kg | Level | None before dry at 3,966 m | 31.3 kg |
| Moon | 3,500 m · 300 kg | Paused Rate 0 | 166.1 kg at 3,500 m | 69.0 kg |

With just 100 kg at 3,500 m on the Moon, the warning appeared but
disappeared on both inherited trims at +0.083 m/s with 58.4 kg left.

## Checks with G140

On Boat `bx_nkdnfwjz`, I used G140's [landing risk code](../../../../src/ui/landingRisk.ts)
from `ce24c395` over the original source. The final tests at `a18ba33b`
depend on its `canTryApproach` export. All eight recoveries had a fuel
caution and an Approach recommendation at the first sampled warning.
All reached support with full hull integrity after the three-second delay.
I recorded the following readings in a run with temporary logging.

| World | Start | Controls | Fuel at first warning | Fuel at support |
| --- | --- | --- | --- | --- |
| Moon | 3,500 m · 300 kg | Rate 0, live and paused | 254.0 kg | 25.7 kg |
| Moon | 3,500 m · 600 kg | Rate −10 | 600.0 kg | 365.4 kg |
| Moon | 1,500 m · 500 kg | Rate −3 | 500.0 kg | 324.4 kg |
| Mercury | 3,500 m · 700 kg | Rate −10 | 700.0 kg | 243.0 kg |
| Moon | 3,500 m · 300 kg | Manual | 253.9 kg | 25.3 kg |
| Moon | 1,000 m · 200 kg | Level | 176.2 kg | 25.5 kg |
| Mercury | 3,500 m · 500 kg | Level | 482.7 kg | 31.3 kg |

The 100 kg flights kept the caution without suggesting Approach throughout
20 seconds on each trim. With 18,000 kg the deck stayed clear during a
lunar descent, hover, both inherited trims, climb and Approach.

After removing the logging, all 16 tests in `tests/landingReserve.test.ts`
and `src/ui/landingRisk.test.ts` passed together. Scoped ESLint and Prettier
and `pnpm exec tsc -p tsconfig.node.json` passed. Boat returned 404 after
deletion.

These checks exercise the flight and the functions behind the deck.
They do not test the rendered text, menu interaction or a human reaction
time. The readings cover the selected sites, engine and starting motion.
Other terrain, greater drift and longer delays can change the outcome.
