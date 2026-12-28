# G54 · Resuming a low-fuel solar coast

At the first solar coast, a ship launched from Earth with 12,900 kg
could finish at Mars, but a fresh flight computer refused the same ship
with “This needs 1,264 m/s · 1,259 m/s left”. At 10,500 kg for Venus,
the computer abandoned a correctable near miss and searched for another
departure. It refused with “Needs 910 m/s · 903 available after margins”.
Both new regressions failed on these messages before the repair.

Route selection and the estimate now require the planned push, minimum
braking and 25 m/s for steering on a solar coast. When the full additional
correction allowance no longer fits, the quote uses the available balance,
including fractional m/s. It says **Capture at risk**, omits the orbit
prediction and reports zero fuel after margins. The existing Exploration
warning requires consent. Fresh departures, drifting encounters, flight
physics, actual fuel consumption and the save format keep their rules.

## Flight evidence

On Boat `bx_b2p6rcfg` from `8b53c3af`, I flew stock Earth departures through
the game loop. Each reload started a fresh cockpit with only the ship and
clock. The two reloads per route were independent. All six flights reached
safe bound orbits. Altitudes are kilometres above the mean radius.

| Destination | Restart | Quoted corrections (m/s) | Final fuel (kg) | Low × high (km) |
| --- | --- | ---: | ---: | ---: |
| Mars | Uninterrupted | 50.00 | 31.87 | 210 × 117,799 |
| Mars | First solar coast | 65.87 | 31.84 | 210 × 117,639 |
| Mars | After solar correction | 44.09 | 31.87 | 210 × 117,799 |
| Venus | Uninterrupted | 50.00 | 32.04 | 388 × 219,151 |
| Venus | First solar coast | 78.62 | 32.01 | 364 × 220,124 |
| Venus | After solar correction | 44.38 | 32.04 | 388 × 219,151 |

The tests also check a refused Mars departure at 12,800 kg and a refused
solar restart with 90 kg removed from the first Mars coast. The latter
could cover braking and steering but lacked the full correction. Engagement
stayed off and the fuel stayed unchanged.

Additional simulation probes reached orbit after both restarts from
12,840 kg for Mars and 10,400 kg for Venus. Waiting in solar orbit before
the first correction can still lose the opportunity. Mars captured after
5, 30 and 90 days, then refused at 150 days with 1,321 m/s needed and
1,259 m/s left. Venus captured after 5 and 30 days and refused at 90 days.
These are samples of particular trajectories. A marginal quote cannot
guarantee arrival. Browser save loading and the checkbox itself were
outside this simulation. The tests check the consent decision directly.

## Checks

All 414 tests in 14 files passed. After adding the fractional correction
assertions I reran all 29 transfer tests in the changed file. They passed,
along with TypeScript, ESLint and Prettier.

```sh
pnpm exec vitest run src/autopilot/ src/flight/autopilot.test.ts tests/autopilot/ src/ui/jumpReserve.test.ts src/ui/autopilotPrograms.test.ts --maxWorkers=2
pnpm exec vitest run src/autopilot/transfer.test.ts
pnpm run typecheck
pnpm exec eslint src/autopilot/transfer.ts src/autopilot/transfer.test.ts
pnpm exec prettier --check src/autopilot/transfer.ts src/autopilot/transfer.test.ts
```
