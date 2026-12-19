# Flight stars and the Galaxy chart

Measured this change in isolation against `1d4c80302094dbb777f11f4a331d0afe69cdf2db`
on Boat `bx_h4najja3` with the existing frozen install. No dependency, public
contract, quality, scheduling threshold, physics, input or renderer changes.
The 14 assigned source, test and benchmark files matched their Git blobs
in `04c408be` at verification. The measurements exclude other integration
changes. Node 24.22.1, pnpm 10.34.5 and Playwright 1.66.0 ran on Linux.

## Results

The seven sample calls together improved by 1.29–1.49×. This is an
isolated workload. It establishes neither a 50× gain nor a flight frame
rate improvement. The actual cold launches below include concurrent Earth
preparation and software rendering.

Vite library builds ran in baseline, candidate, candidate, baseline order.
Each cell gives the baseline and candidate median in milliseconds and
their ratio, over ten measured trials per build per engine. The sample
total is the median of each trial's seven elapsed times added together.

| Work | Chromium 160.0.8195.19 | WebKit 27.2 | Firefox 162.0 |
| --- | ---: | ---: | ---: |
| Sol opening | 82.31 → 65.43 (1.26×) | 88.50 → 67.50 (1.31×) | 113.06 → 90.55 (1.25×) |
| Drift 0.06 ly | 7.09 → 3.46 (2.05×) | 7.00 → 4.50 (1.56×) | 14.75 → 4.90 (3.01×) |
| HYG boundary | 67.94 → 49.74 (1.37×) | 72.00 → 45.50 (1.58×) | 97.26 → 79.44 (1.22×) |
| Spiral arm | 124.28 → 78.96 (1.57×) | 127.00 → 80.50 (1.58×) | 183.99 → 140.30 (1.31×) |
| Bulge | 59.25 → 36.01 (1.65×) | 45.50 → 36.50 (1.25×) | 43.69 → 39.10 (1.12×) |
| Empty halo | 6.61 → 5.37 (1.23×) | 4.00 → 5.00 (0.80×) | 11.32 → 13.45 (0.84×) |
| Return to Sol | 62.98 → 47.61 (1.32×) | 60.50 → 34.50 (1.75×) | 87.90 → 66.80 (1.32×) |
| Sample total | 430.22 → 288.47 (1.49×) | 402.00 → 269.50 (1.49×) | 571.49 → 442.23 (1.29×) |
| Galaxy chart | 375.74 → 261.16 (1.44×) | 270.50 → 199.50 (1.36×) | 346.30 → 234.28 (1.48×) |
| Galactic light | 2698.15 → 2639.94 (1.02×) | 2138.50 → 1985.00 (1.08×) | 2621.33 → 2167.31 (1.21×) |

All nine complete SHA-256 outputs matched across both builds and all
engines, including warm-ups. Worker replies fell from 1,404 to 713 at
Sol, 1,557 to 798 at the catalogue boundary and 3,192 to 1,628 in the arm.
Both versions used 125 replies at the bulge and zero for drift and halo.
The empty signed-grid corner was slower on WebKit and Firefox. Its
candidate range was 3–9 ms in WebKit and 8.28–30.60 ms in Firefox.
The full light field still took roughly two to three seconds. Its time
overlaps other work when used by the deep-sky renderer.

### Cold flight

Fresh Chromium processes on isolated loopback, software WebGL2, default
settings. Medians of three uninstrumented launches per build and viewport
in milliseconds since navigation. The large desktop spread and concurrent
compilation and Earth uploads make these whole-start differences unsuitable
for attribution to stars alone.

| View | Sky submitted, base → candidate | Flight ready, base → candidate | Ready ratio |
| --- | ---: | ---: | ---: |
| 1280 × 720 desktop | 1,314.38 → 1,236.98 | 1,375.81 → 1,285.40 | 1.07× |
| 390 × 844 touch emulation | 2,014.62 → 2,048.70 | 2,050.70 → 2,070.48 | 0.99× |

Each launch showed the 7,152-star Sol mark before ready, passed the image
contrast check and opened Flights by click or tap. Touch readiness was
19.78 ms slower at the median. The desktop candidate ranged from 1,246.17
to 1,415.97 ms. No native Apple or GPU result is implied.

Three separate instrumented desktop profiles per build recorded one
stars worker and no Observatory batch worker. The HYG response to first
job interval went from 24.59 to 29.73 ms, first job to last reply from
75.81 to 72.58 ms and last reply to sky submission from 833.00 to
776.92 ms, all medians. Callbacks add overhead. The original base profile
recorded only message counts and times. Both repeated base profiles and
all three candidate profiles captured the exact same 1,404 cell addresses
in order. Every profile retired its workers after a non-persisted pagehide.

## What changed

- Ordinary Voyage samples send up to two sparse cells in one request to
  the existing stars worker. The four pending reads can fill two messages
  so the worker can generate the second pair during decoding of the first.
  Dense cells, direct reads and shared slots keep the single-cell path.
  The Observatory's private batch worker stays lazy and separate.
  `submitted` counts logical cells. `packets`, `packetCells` and
  `packetPeakBytes` expose the grouping. The job pool counts real replies.
- The client finishes the original sparse Poisson draw to reserve space.
  The worker independently checks the count, signed address and canonical
  key, then runs the same position, profile and HYG mask generator. A reply
  fits the original 40,960-byte payload cap, including metadata. The
  receiver checks the entire buffer, ID, seed, checksum, addresses,
  counts, padding and every row before putting any group in the cache.
- A joined atlas or authority read keeps its packet alive on cancellation.
  Unshared siblings lose their pending slots immediately. A late packet
  cannot overwrite or remove a same-key retry. The 32 pending keys,
  128-entry LRU, 4,096 depth cells, four-cell cutoff at 24,576 depth
  stars and 16,384 displayed stars retain their original bounds.
- Immutable hits and proven empty cells can fill the next slot synchronously.
  Dense samples partition candidates around the original nearest and brightest
  cutoffs, then sort each published half with the original ID tie break.
  Poor pivots fall back to the full sort after four array lengths of work.
- Each complete depth plan records the eye, search scale and a conservative
  distance to the nearest inclusion boundary. It includes rejected centres
  and the nearest possible centres of skipped blocks. Reuse is allowed only
  when observer motion plus the largest radius change is below that margin
  and the stencil is unchanged or wholly inside the HYG exclusion. The eye
  anchor stays fixed across hits. All stars are ranked at the new eye. Ties,
  clipped 4,096-cell plans and uncertain boundaries force a full plan.
- Density uses exact power-of-two scaling and fixed Taylor divisors with the
  original operation order. Opposite chart pixels share the symmetric stellar
  distribution. Dust, gas and grain are still individual. The output buffer
  temporarily stores the first half's draws to preserve row-major RNG order.

## Reproduction

Run from the repository root on a prepared Boat. Use the same two files in
`tools/perf/stars50/` on both revisions. Each launch prints JSON with one
unmeasured warm-up and five measured trials. Each trial creates a new
Voyage and real module workers. Seven ordered samples share that Voyage,
starting at the ordinary Sol insertion with seed 1. It times separate
1,024 × 1,024 atlas chart and 512 × 256 galactic light requests at full
resolution. It hashes complete ordered star records and both buffers outside
the timed intervals. The benchmark has no renderer or frame loop.

```sh
mkdir -p "$HOME/stars50"
for engine in chromium webkit firefox; do
  node tools/perf/stars50/bench.mjs "$engine" 5
done
pnpm run build
node --input-type=module -e "import {readBuild} from './tools/host-build.ts'; console.log(readBuild('dist').size)"
node tests/m8-sky/startup.ts "$HOME/stars50/startup-plan"
```

Run the startup check from each revision on its own build, choosing a fresh
output directory each time. The two extra profile and touch runs used
the candidate startup script with only those two legs, the corresponding
build directory and expected physical count (1,404 base or 713 candidate).
Their order was baseline, candidate, candidate, baseline.

## Verification

Strict TypeScript for app, workers and Node plus the Vite build passed.
The unchanged static release check validated all 61 files. The existing
large-chunk warning remains. Vite reported 209.38 → 210.90 kB compressed
for the boot bundle and 5.49 → 6.73 kB uncompressed for the stars worker.
Scoped ESLint with zero warnings and Prettier checks passed.

```bash
files=(src/universe/{cells,density,galaxyChartField,neighbourhood,skyDepth,skyPackets,stars.worker}.ts
  tests/m5-galaxy/chart.test.ts tests/m8-sky tools/universe/cells.test.ts tools/perf/stars50)
node_modules/.bin/eslint --max-warnings 0 "${files[@]}"
node_modules/.bin/prettier --check "${files[@]}"
node_modules/.bin/vitest run tests/m8-sky tools/catalogue.test.ts tools/universe/ src/flight/sky.test.ts src/universe/ tests/m4-sky tests/m5-{travel,route,binary-flight,pairs,galaxy,chart} tests/m6-{destinations,guide,progress} tests/m7-{stars,nebula,owner,hole,worlds} tests/m8-optics
pnpm run test
```

The focused suite passed 241 tests in 30 files. The full run passed
2,125 tests across 221 files with the two existing opt-in checks
(`CORRECTION_SWEEP` and `EARTH_DETAIL`) skipped. Regressions cover exact
ordered fields at Sol, the signed HYG boundary and a dense bulge, whole
chart hashes at both seed endpoints, scaling boundaries and 51,601
additional exact comparisons with the v1 density formula. Packet checks
exercise corrupted final rows, truncation, mismatched metadata, invalid
shared slots, cancellation before posting, four stalled logical reads,
atlas joins and same-key retries.

The first packet prototype exposed a timeout in the stall test, which
waited for four separate messages. It now requires all four pending cell
addresses and checks that every underlying worker signal aborts. The
production profile also checks the exact message and address counts.
No timeout or other performance gate changed.

A separate Boat check compared the retained counts and every emitted ID
against a fresh `1d4c8030` planner in 408 cases over two seeds and two
group sizes. This included signed grid edges, both sides of stencil
crossings, changing search scales, 100 cache hits and 184 runs reaching
the depth cutoff. All matched. The tracked tests cover an interrupted hit,
cumulative motion from the anchor, a stencil crossing and the full
re-ranked 7,152-star record after a 0.06 ly movement.

```sh
node tests/m5-galaxy/view.mjs "$HOME/stars50/view-final"
node tests/m5-canonical/voyage.mjs
node tools/universe/cells.probe.mjs
node tools/universe/neighbourhood.probe.mjs
```

The chart probe cancelled the first request and verified a full
4,194,304-byte image on the next. Baseline and candidate PNGs compared
byte-for-byte equal, SHA-256
`fe698f5e383d0e0b420bc15b3f54c074e33f88ac292487faea32480b0ae5edb3`.
The three other probes passed in Chromium, Firefox and WebKit with real
workers, transfer and shared slots, reversed visits, catalogue and
generated identities, eviction, recovery and page retirement.

Boat confirmed the assigned sandbox stopped at 07:11:58 UTC on 19 December.
Raw evidence is in the stopped snapshot under `/home/user/stars50`. See
`ab-*.jsonl`, `summary.log`, `ab-summary.log`, `startup-summary.log`,
`startup-{base,plan}/`, `{second,third}-{base,plan}/`, `view-{base,final}/`,
`plan-diff-final.log`, `packet-tests.log`, `focused-final.log` and
`all-final.log`. The first A/B run before plan reuse remains in
`first-ab/`. That prototype regressed Chromium drift from
7.00 to 7.35 ms. The final comparison above includes the fix.
