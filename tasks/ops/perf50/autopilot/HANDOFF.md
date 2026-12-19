# Autopilot transfers · 19 December 2026

On Boat `bx_ehx4dxwk`, the opening Moon, Mars and Venus quotes ran 1.80×,
1.91× and 1.98× faster. All figures isolate the autopilot changes on
`1d4c80302094dbb777f11f4a331d0afe69cdf2db` with the same preinstalled
frozen dependencies, Linux x86-64, Node 24.22.1 and pnpm 10.34.5.

## What changed

CPU profiles of the three opening quotes put roughly 20–31% of samples in
the initial survey and 50–66% in refining its candidates. Trial burns,
Lambert arcs, repeated target sampling and testing whole cruises for an
early encounter accounted for much of that work.

- The lunar survey bounds the required change in velocity from the transfer
  plane, climb energy and capture. Long arcs also have to clear the primary.
  The outward survey reuses each departure body's state, parking radii and
  eligible date blocks. A prograde escape at periapsis sets a lower bound
  on the cost of trying all 36 burn positions. Roundoff margins preserve
  close contests. Trials still count toward the original generator slices.
- Each trial reuses the current best solution's starting guess. The aiming
  loop retains the velocity from its private sample of the target position.
  Return flights solve the radial fall once for all seven candidate planes.
- A bounded cruise shorter than one revolution can sometimes rule out an
  early encounter from radial separation or the maximum deviation from
  the relative chord, bounded by `A Δt² / 8` for acceleration at most `A`.
  An already nearby approach also needs proof of decreasing separation
  through the end. Uncertain, open, long or nonconverging cases use the
  original passage solver. The 95% cutoff and all flight tolerances stand.
- The finite burn uses scalar RK4 stages with the same step count, gravity,
  mass flow, summation order and interior low-point check. It shares the
  thrust at the two midpoint stages and leaves the positions distinct.

## Reproduction

Run from the project root on Boat with the baseline Git object present.
The driver builds both variants with Vite, loading only the control's
`src/autopilot` modules from Git. Both use the working tree for everything
else. Timing excludes the build and one warmup per variant and route.
The same Node process alternates the order of the two fresh flights for
each pair. Each line of JSON contains the raw samples and warmup.

```sh
node tools/perf/autopilot50/compare.ts survey 21 moon mars venus moon/earth
node tools/perf/autopilot50/compare.ts quote 21 moon mars venus mercury moon/earth charon/pluto
node tools/perf/autopilot50/compare.ts refine 11 moon mars venus moon/earth
node tools/perf/autopilot50/compare.ts journey 7 moon mars venus moon/earth
pnpm run typecheck
pnpm exec eslint src/autopilot tools/perf/autopilot50 --max-warnings 0
pnpm exec prettier --check src/autopilot tools/perf/autopilot50
pnpm exec vitest run src/autopilot tests/autopilot src/flight/autopilot.test.ts --maxWorkers=2
```

To profile the built quote engines separately from the timings, run this
after any comparison. The profiles include module startup.

```sh
for variant in before after; do
  for target in moon mars venus; do
    node --cpu-prof --cpu-prof-interval=200 --cpu-prof-dir=artifacts/autopilot50 \
      --cpu-prof-name="$variant-$target.cpuprofile" --input-type=module \
      -e "import { sample } from './artifacts/autopilot50/$variant/run.js'
          for (let i = 0; i < 14; i++) sample('quote', '$target')"
  done
done
```

## Planning times

Medians in milliseconds. Speedup is the ratio of unrounded medians.
The survey ranks impulsive windows. The quote includes the survey and the
full program estimate. Refinement times the next burn request after a
Kepler coast to the previously quoted program's requested decision time.
The harness asserts exact equality of the returned data and yield counts.

| Operation | Route                    |  Before |   After | Speedup | Yields |
| --------- | ------------------------ | ------: | ------: | ------: | -----: |
| Survey    | Earth → Moon             |  41.782 |  18.527 |  2.255× |  1,395 |
| Survey    | Earth → Mars             |  19.129 |  10.566 |  1.810× |    405 |
| Survey    | Earth → Venus            |  19.225 |  10.083 |  1.907× |    405 |
| Survey    | Moon → Earth             |   7.988 |   3.878 |  2.060× |    262 |
| Quote     | Earth → Moon             | 135.500 |  75.342 |  1.798× |  3,392 |
| Quote     | Earth → Mars             |  51.372 |  26.881 |  1.911× |  1,403 |
| Quote     | Earth → Venus            |  84.253 |  42.583 |  1.979× |  2,511 |
| Quote     | Earth → Mercury, refused | 199.441 |  80.508 |  2.477× |  5,982 |
| Quote     | Moon → Earth             |  29.494 |  20.637 |  1.429× |  1,481 |
| Quote     | Charon → Pluto           | 297.620 | 210.789 |  1.412× | 15,162 |
| Refine    | Earth → Moon             |  10.401 |   5.841 |  1.781× |    286 |
| Refine    | Earth → Mars             |   5.175 |   2.117 |  2.445× |    208 |
| Refine    | Earth → Venus            |   7.311 |   2.839 |  2.575× |    323 |
| Refine    | Moon → Earth             |   6.239 |   4.198 |  1.486× |    296 |

Opening quote p95s by nearest rank fell from 143.259 to 85.830 ms for the
Moon, 60.402 to 30.525 ms for Mars and 94.527 to 50.295 ms for Venus.
The Mercury refusal still needs 17,470 m/s with 6,042 m/s available.
Charon → Pluto remains slow. Repeated radial fall solves dominate that
search. The first Moon → Earth refinement took 7.054 ms versus 6.649 ms
on the original build, despite its faster median.

## Whole journeys

These runs use the existing cockpit and journey helpers, from opening
the quote dialog through engagement, actual flight ticks and arrival in
orbit. They include real planning budgets, gravity, guidance, terrain,
pilot and clock. They exclude browser rendering, audio and input.

| Route         | Before ms |  After ms | Speedup | Quote frames, median | Flight ticks | Δv used in m/s |
| ------------- | --------: | --------: | ------: | -------------------: | -----------: | -------------: |
| Earth → Moon  | 2,050.963 | 1,910.536 |  1.074× |              24 → 13 |       30,435 |   3,903.856855 |
| Earth → Mars  | 4,179.782 | 4,127.215 |  1.013× |                9 → 5 |       70,593 |   6,094.030060 |
| Earth → Venus | 3,304.557 | 3,191.844 |  1.035× |               15 → 8 |       54,705 |   6,093.652498 |
| Moon → Earth  | 2,418.536 | 2,371.455 |  1.020× |                6 → 4 |       39,452 |   3,891.341860 |

Every pair matched on the quote, tick count, number of burns and displayed
orbit. Both Moon routes and Mars also matched exactly on final position,
velocity, time, fuel, periapsis and apoapsis. One of seven measured Venus
pairs ended 0.036924 m and 0.000061 m/s apart, with 21.5 µs difference in
the simulation time and about 2.1 × 10⁻⁹ m/s difference in Δv used.
All Venus runs finished in the same displayed 386 × 7,341 km orbit.

To investigate that difference I recorded 12 further Venus flights,
alternating implementations. For every quote and leg I gave the other
implementation the same ship, time, level and nodes, with an equivalent
private ephemeris and terrain. All 192 results and yield counts matched
exactly. The original build itself produced two different final states
when the first correction took three planning ticks instead of one.
The timing evidence is consistent with the existing wall-clock scheduling
of in-flight decisions. No clock, budget or replay settings changed.

## Verification

All 326 focused tests in 12 files passed, including the 11 transfer
journeys. The new tests check the unrounded opening departure and arrival
times, three-axis burns, excess speeds and slice counts while restamping
the shared ephemeris. They also cover a lunar encounter between distant
endpoints, the cutoff boundary, a multi-revolution fallback and exact
agreement between scalar and vector RK4 for three burns.

Additional checks used temporary instrumented versions of the bundles on
Boat, separate from the timing runs.

- Across 21 route and altitude combinations with 14 starting states each,
  the baseline and candidate agreed on all 3,639 ranked windows and slice
  counts. Recomputing the skipped 2,740,305 moonward candidates and 636,663
  outward groups of burn positions found no candidate that beat its bound.
- Across six starting states for each of the 21 combinations, all 126
  search results and yield counts agreed, including 74 successful plans.
  Running the full encounter solver alongside the clearance check found
  no disagreement on any of the 82,805 proven clear cases in 86,233 checks.
- The Moon quote's direct Lambert trials fell from 89,333 to 32,812.
  Mars and Venus injection evaluations fell from 466,560 each to 145,332
  and 112,680. Full encounter solver calls fell from 451 to 8, 173 to 0
  and 370 to 0 respectively. The planner still evaluated exactly 5,511,
  2,930 and 6,139 finite burns.
- All 4,096 direct burn comparisons across Earth, the Moon, Mars and Venus
  matched exactly on cutoff, mass, position, velocity and minimum radius.
  They included 438 cases with a minimum inside the burn.

## Limits

The measured improvements fall well short of 50×. The quote is a small
part of a full journey, which spends most of its time advancing thousands
of ordinary flight ticks. Scheduling uses elapsed time, so dialog frame
counts and the number of ticks spent planning vary with machine load.
Seven pairs give a useful indication of journey costs, with too few runs
to establish small differences precisely. The slowest measured Mars
journey took 4,457.108 ms versus 4,265.752 ms for the control. The slowest
Moon → Earth run took 2,567.958 ms versus 2,539.275 ms for the control.

The bounds assume the existing two-body cruise model and the single-turn
Lambert solver. Review those assumptions if either model changes. The
extra comparison cases cover many orbital geometries but cannot exhaust
every possible state. The measurements cover one Node runtime on Boat.
The lead owns integration with the other performance work, browser and
device checks, and independent review.
