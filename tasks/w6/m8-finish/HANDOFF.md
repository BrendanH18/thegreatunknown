# W6 · Memory during ordinary flight

**The unchanged warmed control failed both heap limits.** The flight
does less repeated work, but sustained heap stability remains unverified.

The release base is `2757a7192dc9fb8e348e4d1ec111c96c0f136a6f`.
Use `19d87d827f80356a2867dd9017883722063fed16` on `feat/w6/m8-finish`.
The task card is on the coordination branch at `f589a803`. The lead
approved the internal physics and frame changes. The public interfaces
and the endurance test tree (`78ce0878b1d24e883a808741d970d3a7ca492aae`)
are unchanged.

## What changes in flight

The numerical stepper often requests the same body positions at the
accepted endpoint, the next tick and its first force evaluation. Each
ephemeris now reuses its last complete private result at exactly the same
time. It still writes the borrowed frame vectors on every request. A new
time invalidates the old result before the first solve, so a partial failure
cannot poison a retry. Simulation, presentation and prediction keep separate
storage. The gravity calculation now computes just the displacement of each
perturbing body. It uses the same ancestry checks and compensated sums.
The force order, velocities used for encounters, pilot inputs and tick
schedule are unchanged.

## Measurements and first failures

All evidence stays on `bx_b6jd96yv`. See the [original handoff](../m8-release/HANDOFF.md)
and `~/w6m8` for the invalid SwiftShader cadence, the Mesa run with 7.64%
growth, the interrupted control and the warmed control with 4.764% growth.
The original five-visit allocation sample showed mixed surviving stacks.
The separate V8 diagnostics showed growth in code and trusted space while
the retired Observatory owners became collectible. They do not explain
every byte of the ten-minute series.

New results are under `~/w6finish`. Each of `base`, `r1` and `r2` is a
clean detached clone prepared from the Boat's read-only `~/tgu` and its
read-only origin. Each used a frozen install and a production build.
For a focused diagnostic, a fresh Chrome Mesa session at 1280 × 800 flew
silent, burned, surveyed Earth and completed a visit using the existing
control driver. CDP sampled a 15 s coast and then one more complete visit
separately, with 4096-byte sampling, 32-frame stacks and objects collected
by both minor and major GC included. These are sampled allocation volumes.
The ten-minute acceptance test runs separately in a fresh browser.

| Revision | Coast bytes | Visit bytes |
| --- | ---: | ---: |
| base · `2757a719` | 40,196,252 | 132,974,244 |
| r1 · `ff5f50aa3338e026d14bf1727eb7ee39f95e29f8` | 51,435,120 | 178,514,580 |
| r2 · `19d87d82` | 31,191,664 | 135,442,044 |

The table sums `profile.samples[].size`. See `*-profile.log`, `*-coast.json`
and `*-visit.json`. The first change tried a separate scratch vector class.
The pilot's fixed-step stacks grew from about 27.7 MB to 39.3 MB. That
change was removed. With plain vectors and the position-only calculation,
those stacks measured 20.1 MB. The revised coast total fell about 22%.
The visit still allocates heavily in the stellar footprint, noise atlas
and half-float conversion. W2 received those findings. The other workers'
changes are outside this source pin.

## Correctness and reproduction

The three `*-track.log` files have the identical SHA-256
`ead12daf55d8aa9b90a5e69b897e3f420e930264740dec0a3102acfdeda161e0`.
Using Node and the existing physics probe loader on Boat, two independent
Sol steppers started in the same 400 km equatorial circular orbit. For
2,048 paired steps the first used numerical integration at 60 Hz from
800,000,000 s, with acceleration (0.4, 3 − elapsed, −1) m/s² on steps
64 through 123 inclusive. The other used five-second coasts on rails
from J2000. The hash covered the double-precision positions and velocities
of both ships, accepted intervals and results, and all 33 first-tree
body frames after two successive requests for each next epoch.

The first pin passed 26 focused tests. On the revised pin all 361 tests
passed, including nested flights during thrust, independent trees, exact
restamps, recovery after a failed solve, cancellation in position-only
transforms and rejection of cyclic and disconnected frames. Formatting,
scoped lint and all three strict TypeScript checks passed. Vite reported
the existing large-chunk warning. See `r2-*.log`.

```sh
sfw pnpm install --frozen-lockfile
files="src/physics/ephemeris.ts src/physics/ephemeris.test.ts src/physics/integration.ts src/core/frames.ts src/core/frames.test.ts tests/m8-endurance"
sfw pnpm exec prettier --check $files
sfw pnpm exec eslint --max-warnings 0 $files
sfw pnpm exec vitest run src/core/frames.test.ts src/physics/ src/flight/ tests/m8-endurance
sfw pnpm run build
out=$(mktemp -d "$HOME/w6-repeat.XXXXXXXX")
LIBGL_ALWAYS_SOFTWARE=1 ENDURANCE=control sfw pnpm exec playwright test -c tests/m8-endurance --output "$out/control"
sfw pnpm exec playwright test -c tests/m6-moon --project=desktop --project=phone --output "$out/drafts"
```

## Unchanged control on the revised source

See `control.log` and `control/*/flight.json`. The one run used Chrome
151.0.7922.108, Mesa llvmpipe WebGL2 on Linux, 1280 × 800, High. Three
visits in the original 90 s warm-up preceded the ten measured visits.
All 600 one-second bins were valid in 600.015 s. Maximum response latency
was 285.3 ms. The raw per-minute minima in bytes were

```text
15,328,740  15,390,832  15,178,468  15,222,512  15,380,036
15,693,884  15,932,136  16,100,440  15,850,548  16,037,220
```

The first two averaged 15,359,786 B and the last two 15,943,884 B.
The increase of 3.803% exceeds 2%. The least-squares slope of
100,890.38 B/min is 0.657%/min, above 0.2%/min. No forced collection,
deductions, threshold changes or repeat. Backing storage minima moved
from 14,936,925 B to 14,935,535 B.

All 13 returns showed two workers, 270 connected elements, one canvas,
315,104,978 B in renderer telemetry and unchanged live WebGL counts.
At the end there was one reachable context, 13 lost of 14 opened, 557
DOM nodes and 330 listeners. From the last warm return to the last
measured return the tick count rose from 3,727 to 37,927 and cumulative
dropped seconds from 1.900 to 3.017. No page errors. The failure was
the final heap assertion. Combined release evidence, long-term native
heap behaviour and GPU driver memory remain open.

## Browser regressions and shutdown

The Moon course regressions passed on Chromium desktop 1280 × 800 and
emulated touch at 390 × 844 rotating to 844 × 390, both on WebGL2. They
covered manual edits, cancelled drafts and existing burns. See `drafts.log`
and `drafts/*/draft.jsonl` beside the original captures. No files were
transferred. All three checkouts were clean with no live testing processes
or preview listeners. The exact stop completed on 16 December 2026 at
20:54:21 UTC. Boat verified completed snapshot generation 106.
