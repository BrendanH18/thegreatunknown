# Flight simulation · 19 December 2026

On Boat `bx_uccnaew4` (AMD EPYC x64, Node 24.22.1), the CPU work for four
complete transfers improved **1.39–1.56× over c9b0e492** and **1.75–1.98×
over 1d4c8030**. The candidate has the source of `8a6f3cab`, with only the
physics and frame changes on top of c9b0e492. The cockpit runs the game
actions, pilot, gravity, terrain, telemetry and presentation. It excludes
DOM, graphics, browser input, audio and real time between draws. These
times cannot establish a 50× whole-game improvement.

## What changed

Short numerical ticks can skip encounter searches when the entire trial
fits conservative bounds on range, velocity, gravity, thrust, spin, terrain,
air and sphere of influence. The stepper keeps all 11 RK force evaluations
in order. A cutoff inside the tick, excessive error, unknown terrain bound
or uncertain endpoint retains the full search from the original state.
The bound assumes a valid, stable body-wide relief maximum. Encounters,
atmosphere, compact systems and near-ground flight can benefit less.

Tidal forces reuse the fixed frame ancestry for each primary and evaluate
the indirect term once per stage time. The conic solver prepares coefficients
on immutable copies and ends Newton steps at zero residual. A presentation
coincident with a complete live solve reads its private stage at the exact
same epoch. Each flight keeps its own storage, including separate public
simulation and presentation vectors. There are no changes to warp rates,
step size, force order, tolerances, controls or the public API.

## Transfers

Elapsed milliseconds include the quote through disengagement in orbit.
Each row uses five alternating measured pairs after one warm-up pair.
The candidate was timed separately with each baseline. Some checks
overlapped the first timing runs on the four-core VM.

| Route          | c9b0e492 → candidate (ms) | Factor | 1d4c8030 → candidate (ms) | Factor |
| -------------- | ------------------------: | -----: | ------------------------: | -----: |
| Earth to Moon  |             1,703 → 1,092 |  1.56× |             1,890 → 1,008 |  1.87× |
| Earth to Mars  |             2,985 → 2,144 |  1.39× |             4,042 → 2,100 |  1.92× |
| Earth to Venus |             2,315 → 1,573 |  1.47× |             3,101 → 1,569 |  1.98× |
| Moon to Earth  |             1,879 → 1,247 |  1.51× |             2,193 → 1,250 |  1.75× |

All 40 measured pairs matched on quote, destination, displayed orbit and
burn count. In 39 pairs the terminal position, velocity, time, fuel, delta-v,
tick count and orbit also matched exactly. One Moon pair against c9b0e492
differed by one planner tick, 2.23 μs of simulated time and 5.66 mm in
the radii. Planning is wall-time budgeted. Replaying c9b0e492's recorded
clock readings separately matched all 195,186 cockpit ticks across the four
routes, including ship state, warp, accepted intervals, status and final result.
That check contributes no timings.

## Manual play

Each run advances 3,000 ticks at 60 Hz, presenting after each step. A
fractional sample cycles from 1/60 to 59/60 of the committed interval.
Powered flight uses 30% throttle and alternating yaw. The endpoint case
requests the latest committed pose. Setup and disposal are outside the
timings. All runs compare final ship, clock, warp, counters and accumulated
presentation time and periapsis. Medians use 11 measured pairs after three
warm-up pairs, alternating order.

| Workload                    | c9b0e492 → candidate (ms) | Factor | 1d4c8030 → candidate (ms) | Factor |
| --------------------------- | ------------------------: | -----: | ------------------------: | -----: |
| Coast at 1×, fractional     |              128.9 → 81.8 |  1.58× |              152.2 → 81.8 |  1.86× |
| Powered at 1×, fractional   |              132.0 → 81.5 |  1.62× |              155.3 → 81.3 |  1.91× |
| Coast at 1,000×, fractional |               58.4 → 55.5 |  1.05× |              125.5 → 55.9 |  2.24× |
| Coast at 1×, endpoint       |              116.6 → 66.4 |  1.76× |              142.1 → 65.9 |  2.15× |

The existing physics comparison isolates 250 ticks without presentation.
Across five fresh processes the median speed ratios at 1×, 1,000× and
100,000× warp were 1.44×, 1.03× and 1.00× versus c9b0e492, and 1.78×,
2.36× and 8.52× versus 1d4c8030. The fastest warp already uses analytic
coasts, so the new numerical work has little effect there.

## Checks

The 472 tests in physics, flight, core frames and transfer fixtures passed,
as did all three TypeScript checks, scoped ESLint and Prettier. A separate
seeded differential run matched both baselines for 5,760 advances across
32 bodies, including 889 approaches, 238 surface and 162 atmosphere events,
with equal ship, result, gas reading, counters and source vectors.
The raw logs and differential script are in the workspace under
`artifacts/whole-game/sim/`.

## Reproduction on Boat

Use the repository's locked dependencies. From the checkout containing
the drivers, construct source trees and run the paired checks with Node 24.

```sh
work=$(mktemp -d)
for rev in c9b0e492 1d4c8030 8a6f3cab; do
  mkdir "$work/$rev"
  git archive "$rev" | tar -x -C "$work/$rev"
  ln -s "$PWD/node_modules" "$work/$rev/node_modules"
done
sim=tasks/ops/whole-game/sim
node "$sim/replay.mjs" "$work/c9b0e492" "$work/8a6f3cab"
for rev in c9b0e492 1d4c8030; do
  node "$sim/play.mjs" "$work/$rev" "$work/8a6f3cab"
done
export GIT_DIR=$(git rev-parse --absolute-git-dir)
cd "$work/8a6f3cab"
for rev in c9b0e492 1d4c8030; do
  sed "s/^const base = .*/const base = '$rev'/" tools/perf/autopilot50/compare.ts > compare.ts
  node compare.ts --full journey 5 moon mars venus moon/earth
  for run in 1 2 3 4 5; do
    node tools/perf/physics50/compare.mjs "$work/$rev"
  done
done
```
