# Physics performance · 19 December 2026

Boat `bx_jtzszt5w`, Linux x64 AMD EPYC, Node 24.22.1. The candidate is
`1d4c8030` plus the physics changes alone. Times are in microseconds of
elapsed time for each CPU workload. They exclude rendering, scheduling between slices,
startup and the rest of the game.

## Results

Each column of times is the median of that statistic across five fresh
processes. The factor divides the two median times. The range shows the
smallest and largest individual process ratios. One Earth forecast run
fell below 50×. The planned burn exceeded 50× in all five.

| Workload              | Original µs | Candidate µs | Factor |        Range | p95 µs before → after |
| --------------------- | ----------: | -----------: | -----: | -----------: | --------------------: |
| Earth orbit           |     1,394.0 |         22.7 | 61.32× | 41.32–66.43× |        1,867.6 → 62.5 |
| Moon selected         |     1,578.0 |         77.7 | 20.30× | 19.23–28.65× |       2,179.1 → 149.5 |
| Lunar flyby           |     5,115.6 |        311.6 | 16.42× | 14.30–16.83× |       6,010.5 → 436.5 |
| Lunar capture         |     3,713.4 |        174.5 | 21.28× | 18.91–22.34× |       4,339.0 → 254.5 |
| Planned burn          |     6,341.4 |         70.1 | 90.46× | 81.94–95.83× |       7,328.5 → 122.6 |
| 250 ticks at 1×       |     8,694.9 |      7,287.8 |  1.19× |   1.19–1.26× |    10,687.8 → 8,256.8 |
| 250 ticks at 1,000×   |     3,348.9 |      1,464.0 |  2.29× |   2.20–2.50× |     4,168.5 → 1,781.5 |
| 250 ticks at 100,000× |    13,418.2 |      1,548.7 |  8.66× |   8.45–8.86× |    19,181.2 → 1,667.7 |

Both builds use Sol's 33 bodies, `flightSurface(1)` and the 400 km
departure in `src/physics/lunar.fixture.ts`. Each pair changes epoch by
1/60 s and alternates execution order. Forecasts run in slices of 16
probes until completion, with 60 warmups and 101 measured pairs. The
flyby uses two fixture burns and capture uses all three. The single burn
adds 20 m/s prograde at fixture epoch + 20,000 s. Each flight uses the
pilot and 250 calls to `tick(1 / 60, 0)`, with 8 warmups and 31 measured
pairs. Setup, disposal and comparisons sit outside the timer.

## What changed and what to watch

Kepler solves were the largest individual cost in both original CPU
profiles. Fixed elements now carry private coefficients. Short
conics skip terms that round away. The forecast reuses exact endpoint
norms, batches simple arcs within the caller's probe budget and measures
the target along the two paths to their common ancestor. Crossing probes
still bisect the original bracket with fresh conic states.

For bounded terrain, pericentre and apocentre distances, relative speed
and curvature rule out distant guards. A tracked target is tested at
both ends with the full range-reversal reach. A live coasting tick stages
the original substeps and cutoffs in scratch and publishes the complete
ephemeris at the accepted end. If any arc fails the bounds, the original
search restarts from the untouched state. Numerical flight retains all
sources and their force order. Near relief, air and encounters, and on
systems outside the bounds, expect smaller gains. The cached terrain
envelope assumes a body-wide bound valid for the lifetime of the tree.
Providers without that guarantee should omit the optional `reliefBound`.

Every measured pair compared equal, including complete trajectories,
closest approaches and final ship state. Each process also checked 156
forecasts and 312 advances against the original, including all final
source frame vectors, 44 atmosphere entries and 14 surface hits. The seven
new tests cover exact batch and sliced paths, cancellation, probe budgets,
crossing refinement, coefficients, live cutoffs and atmosphere fallback.

The final full test run passed 2,125 tests across 221 files, with two
skipped. TypeScript, ESLint, Prettier and the Git whitespace check passed.

## Reproduce in Boat

Use the locked dependencies prepared with `sfw pnpm install --frozen-lockfile`.
Run from the candidate root with the original commit available locally.

```sh
base=$(mktemp -d)
git archive 1d4c8030 | tar -x -C "$base"
ln -s "$PWD/node_modules" "$base/node_modules"
for run in 1 2 3 4 5; do
  node tools/perf/physics50/compare.mjs "$base"
done
pnpm exec tsc --noEmit
pnpm exec eslint --max-warnings 0 src/physics/{conics,ephemeris,forecastArc,integration,localCoast,localCoast.test,prediction,stepper}.ts tools/perf/physics50
pnpm exec prettier --check src/physics/{conics,ephemeris,forecastArc,integration,localCoast,localCoast.test,prediction,stepper}.ts tools/perf/physics50
pnpm exec vitest run --maxWorkers 3
```
