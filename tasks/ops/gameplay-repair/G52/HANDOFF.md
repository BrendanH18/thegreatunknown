# G52 · Consistent capture after reopening

With 14,400 kg at Earth the uninterrupted flight used to reach Mars with
32.01 kg in a 209 × 15,515 km orbit. Reopening at Mars left 534.75 kg
in a 209 × 158,577 km orbit. The flight computer had kept the fuel goal
from the departure quote even after the actual corrections left enough
fuel for a safe wider orbit. A new computer had no such limit. The same
problem occurred with 16,200 kg at Earth, leaving 534.90 kg uninterrupted
and 1,138.23 kg after reopening.

Before braking, every approach now tries to retain 1,100 kg, then 500 kg,
then just the steering reserve, using the current trajectory and mass.
Any follow-up trim can use the budget chosen at braking. The 25 m/s
steering allowance, physical limits, burn solver and save format are unchanged.

A correction can cost a fare, leaving more fuel for braking and a much
lower far side. A slightly cheaper correction can retain that fare and
leave a higher far side than either end of the estimated range. The
14,400 kg arrival forecast at sphere entry previously topped out at
154,614 km. The ship reached 158,577 km. When the two budgets disagree
on a fare, the quote now says **High point uncertain · corrections may
cost a jump**. It keeps the conservative fuel figure and existing consent.
When the full allowance would prevent capture, the last chance to engage
remains available with a capture warning.

## Verification

On Boat `bx_nuzpy83b` from `01646a80`, both new full-flight regressions
failed before the fix. Both now match uninterrupted fuel within 0.05 kg
and both apsides within 0.005% after reopening at Mars and again, separately,
after the approach burn. The tests check quotes at departure, solar coast
and both arrival points. Patched-conic tests distinguish a fare at risk, a
stable range, a last chance and a refusal.

I also flew the two G45 archive snapshots in the game simulation and
called the station planner immediately after capture. The table compares
staying engaged from the saved solar coast with rebuilding the flight
computer at the G45 arrival stage.

| Initial fuel | Arrival estimate | Both final tanks | Both Mars orbits | Aster Vale required / available |
| ---: | ---: | ---: | ---: | ---: |
| 14,400 kg | 0.18 kg after correction | 534.75 kg | 209 × 158,577 km | 2,598 / 377 m/s |
| 15,500 kg | 500.24 kg before correction | 534.85 kg | 209 × 24,807 km | 2,530 / 377 m/s |

All four station quotes offered a tow. The 15,500 kg arrival retained
the 24,672–31,203 km estimate. Other trajectories and perturbations can
still fall outside estimates. The lead owns browser verification, including
actual save loading, consent and tow controls. No deployment.

All 411 tests in 14 files passed, along with TypeScript, ESLint and
Prettier. A temporary station probe was present during an earlier
typecheck and lacked a type guard. The clean rerun passed after removing
the probe from the test tree.

```sh
pnpm exec vitest run src/autopilot/ src/flight/autopilot.test.ts tests/autopilot/ src/ui/jumpReserve.test.ts src/ui/autopilotPrograms.test.ts --maxWorkers=2
pnpm run typecheck
pnpm exec eslint src/autopilot/transfer.ts src/autopilot/transfer.test.ts tests/autopilot/transfer.test.ts
pnpm exec prettier --check src/autopilot/transfer.ts src/autopilot/transfer.test.ts tests/autopilot/transfer.test.ts
```
