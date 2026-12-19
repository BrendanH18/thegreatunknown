# Flight stars and the Galaxy chart

Measured this change in isolation against `1d4c80302094dbb777f11f4a331d0afe69cdf2db`
on Boat `bx_h4najja3` with the existing frozen install. No dependency, public
contract, quality, scheduling threshold, physics, input or renderer changes.

## What changed

- Ordinary Voyage samples send up to two sparse cells in one request to
  the existing stars worker. The four pending reads can fill two messages
  so the worker can generate the second pair during decoding of the first.
  Dense cells, direct reads and shared slots keep the single-cell path.
  The Observatory's private batch worker stays lazy and separate.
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
  anchor stays fixed across hits. Re-rank all stars at the new eye. Ties,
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
starting at the ordinary Sol insertion with seed 1. Time the separate
1,024 × 1,024 atlas chart and 512 × 256 galactic light requests at full
resolution. Hash complete ordered star records and both buffers outside
the timed intervals. The benchmark has no renderer or frame loop.

```sh
for engine in chromium webkit firefox; do
  node tools/perf/stars50/bench.mjs "$engine" 5
done
pnpm run build
node --input-type=module -e "import {readBuild} from './tools/host-build.ts'; console.log(readBuild('dist').size)"
node tests/m8-sky/startup.ts "$HOME/stars50/startup-plan"
```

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
```

The focused suite passed 240 tests in 30 files. Regressions cover exact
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

A separate Boat check compared the committed map and every emitted ID
against a fresh `1d4c8030` planner at 408 positions over two seeds and
two group sizes. This included signed grid edges, both sides of stencil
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
