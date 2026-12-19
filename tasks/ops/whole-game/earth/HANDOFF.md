# Orbital Earth

This comparison isolates the changes to `shaders/planet/earth.ts`,
`shaders/planet/earthBake.ts` and `src/planet/earthMaps.test.ts` on top of
`c9b0e492`. The candidate is an uncommitted production build and therefore
reports that same revision. The exact patch is in the review files.
The three files match the lead's integration at `15aaad06`. Its other
changes were absent from this comparison.

## Rendering changes

- Read the polar texel only inside the existing reconstruction band.
  Keep the level-zero sample, wrap-corrected longitude gradients,
  anisotropic filtering and the original interpolation within the band.
- Skip city lights where their weight is zero. Sample the cloud shadow
  when the fitted model or the finite solar disc can illuminate the ground.
  Clear columns need no cloud strata. Preserve all noise octaves, cloud
  motion and parallax, shadow geometry, ocean glint and atmospheric colours.
- Skip the transport lookups before the optional packet contributes.
  Once the fade finishes, skip the old scattering fit. Both shells retain
  the same program throughout the transition and the same texture leases.
- Three r187 moved derivatives inside a conditional sample during
  development. An explicit assignment keeps them on complete pixel quads.
  The new tests generate GLSL and WGSL offline, verify this placement and
  check that the resource ledger sees all six textures before compilation.

## Visual checks

The production `tools/perf/flight50/still.mjs` holds the clock at one pose
and waits for all six maps. It isolates the canvas for comparison. The
paired play runs below also capture the live HUD with input and a moving
ship. All images are at native drawing-buffer size, scale 1 with 4× MSAA.

| Fixed production view | Differing pixels | Largest 8-bit channel change |
| --- | ---: | ---: |
| Chromium WebGL2 High, 960 × 600 | 0 | 0 |
| Chromium WebGPU High, 960 × 600 | 0 | 0 |
| Chromium WebGL2 Low, 390 × 844 | 1 | 1 |
| Chromium WebGPU Low, 390 × 844 | 0 | 0 |
| Linux WebKit WebGL2 Low, 390 × 844 | 57 | 1 |

Reported storage matched in each pair. High used 285,598,146 bytes across
170 allocations and Low used 94,083,081 bytes across 174. Peak texture
bytes were 293,623,121 and 69,348,001 respectively. No new maps, assets,
geometry, dependencies or network requests were added.

An additional Boat fixture rendered the original and changed materials
with the same textures at 640 × 384. It covered both poles, the date
line, night, day, ocean reflection, the limb, full and distant discs,
fallback and a 47% blend. Across the 33 comparisons the largest change
was 1/255 per channel. The first limb camera missed Earth, so both sides
were repeated with the planet in frame. The fixture isolates the shaders
and uses a transparent canvas on the browser's default page background.
Use production captures to judge composition and space blacks.
An additional upright horizon on a black background gave an exact match
in Chromium WebGL2. Chromium WebGPU and Linux WebKit differed in one
and 52 pixels respectively, each by at most 1/255.

## Live flight methodology

All measurements used Boat `bx_ft5vvpx4` and Chromium 160.0.8195.19
with ANGLE SwiftShader on WebGL2. The stock play probe waits for full
or compact promotion, hides telemetry, warms eight presentations and
synchronizes once. It then counts 30 presented draws through the last
completion fence, including any queue delay. The game clock advances.
Each run also selects the Moon, checks the Jupiter refusal and returns
to the Moon, plans a burn and measures a real Space press through the
first completed draw showing full thrust.

The numbered pairs ran sequentially, reversing the build order in
pair two. Each build ran High then Low. The unnumbered exploratory run
of `c9b0e492` overlapped other work and is excluded. A single earlier
route on a separately rebuilt `1d4c8030` gave 2.396 fps High and 5.589
fps Low. It predates the entire previous performance pass and was not
interleaved, so it provides historical context only.

| Completed flight fps | High stock | High Earth | Low stock | Low Earth |
| --- | ---: | ---: | ---: | ---: |
| Pair 1 | 3.725 | 4.155 | 9.281 | 9.531 |
| Pair 2 | 3.415 | 3.672 | 8.152 | 7.904 |
| Pair 3 | 3.449 | 3.052 | 6.882 | 7.274 |
| Median | 3.449 | 3.672 | 8.152 | 7.904 |
| All 90 frames / total seconds | 3.524 | 3.569 | 7.985 | 8.132 |

The median moved +6.5% on High and −3.0% on Low. Across all timed
frames the gains were 1.3% and 1.8%. Both presets had a slower pair.
All 12 runs completed the route. The table below reports medians across
the same three trials per build and preset, in milliseconds. The
completion times include the delay until the next successful fence poll.

| Event | High stock | High Earth | Low stock | Low Earth |
| --- | ---: | ---: | ---: | ---: |
| Flight ready | 1536.5 | 1314.2 | 2149.4 | 2196.7 |
| Completion p50 | 283.7 | 281.9 | 315.2 | 232.7 |
| Completion p95 | 782.1 | 764.9 | 353.0 | 366.8 |
| Moon quote | 239.5 | 234.7 | 245.4 | 252.8 |
| Repeat Moon quote | 0.62 | 0.60 | 0.61 | 0.74 |
| Plan accepted | 7.75 | 9.01 | 8.65 | 8.91 |
| Space to completed thrust | 896.2 | 860.8 | 713.2 | 709.6 |

These small samples show substantial variation even for unchanged
work. They do not establish a consistent route improvement or a 50×
speedup. Timing is specific to this software renderer. Physical GPU
and Apple device performance remain unmeasured.

## Repeating the GPU builder's opening profile

I rebuilt `c9b0e492` from a clean archive with the original dependencies
and verified a byte-for-byte recursive match with the saved baseline from
`~/tgu/dist`. The Earth build also matched its saved copy. The stock
script ran against each production build in `~/tgu/dist` in both orders.

```sh
WARM=18 SAMPLES=11 node tools/perf/render50/draws.mjs
```

The globe was the dominant draw in all four runs. Its linked source
was 32,253 bytes on stock and 34,635 bytes with the patch. The medians
below pool 22 samples per build, summing draw times per frame first.

| Opening High, 960 × 600 | Stock ms | Earth ms | Earth / stock |
| --- | ---: | ---: | ---: |
| Globe | 141.69 | 135.78 | 0.958 |
| Atmospheric shell | 11.74 | 13.14 | 1.119 |
| Both | 154.19 | 150.13 | 0.974 |
| All draws and resolves | 254.38 | 254.35 | 1.000 |

The first pair's globe medians were 124.25 → 135.76 ms. Reversing
the order gave 147.39 → 136.21 ms. This confirms which program was
expensive. The earlier 108.4 ms measurement did not repeat here.
All 44 opening samples drew 6,912 globe indices. The full-promotion
runs below drew 17,664–18,432. The opening probe starts at flight
activation and has no readiness check for the promoted maps. Keep
these two measurement windows separate.

## Draw timings

The separate High diagnostic uses `EXT_disjoint_timer_query_webgl2`
after full promotion. It warms six frames, times 21 and repeats in
reverse build order. It records the GLSL so that the surface and
atmosphere can be identified independently of the program number.
Reading back one pixel per presentation serializes the workload. Use the
play runs above for throughput. These 42-frame distributions include
draws and resolves only, excluding clears, resource uploads, CPU work
and browser compositing.

| Milliseconds | Stock p50 | Earth p50 | Stock p95 | Earth p95 |
| --- | ---: | ---: | ---: | ---: |
| Surface | 221.49 | 211.41 | 286.23 | 231.38 |
| Atmospheric shell | 16.57 | 18.73 | 27.69 | 28.71 |
| Both, summed per frame | 238.55 | 232.81 | 312.95 | 253.55 |
| All draws and resolves | 331.41 | 334.43 | 436.04 | 376.29 |

Both runs showed a slower atmospheric shell with fully baked optics.
Its median rose 13.1%, and its p95 rose 3.7%. The surface accounts for
most of the timed draw work, and its median fell 4.5%. For both Earth
draws together the first pair measured 240.47 → 242.47 ms and the
second 234.49 → 215.55 ms. Treat the combined 2.4% decrease as a small
observation with substantial uncertainty. The median for all draws
rose 0.9%.

## Optional data in production

To separate the initial scattering approximation from fully baked
transport, a supplemental production probe forced an HTTP 503 for
`/earth-detail.bin` on the fallback runs. It waited for the named
performance mark and the corresponding active map count. Three base
maps stayed active and three slots remained reserved on fallback.
Normal runs waited for all six maps and the end of the fade. Both
presets used their ordinary geographic texture sizes and 4× MSAA.

The High baked row uses the 42 timed frames above. Each other row
uses two runs in opposite build order with six warm frames followed by
15 measured frames, for 30 samples per build. Ratios are candidate
time divided by stock time, so smaller is faster. These are separate
draw queries on ANGLE using SwiftShader through Vulkan. No native GPU
was profiled. Fallback timings apply only while the packet is unavailable.

| Preset and packet | Surface ratio | Shell ratio | Both ms, stock → Earth | Both ratio | All draws ratio |
| --- | ---: | ---: | ---: | ---: | ---: |
| High baked | 0.955 | 1.131 | 238.55 → 232.81 | 0.976 | 1.009 |
| High fallback | 0.836 | 0.800 | 231.76 → 193.17 | 0.834 | 0.875 |
| Low baked | 0.810 | 0.928 | 95.62 → 77.16 | 0.807 | 0.850 |
| Low fallback | 0.781 | 0.670 | 90.30 → 69.99 | 0.775 | 0.810 |

The following ratios compare fallback to fully baked time within the
same build. Both tables use pooled medians. Different runs contribute
to numerator and denominator, so system load can also affect the ratio.

| Fallback / baked | Surface | Shell | Both | All draws |
| --- | ---: | ---: | ---: | ---: |
| High stock | 0.976 | 0.931 | 0.972 | 0.972 |
| High Earth | 0.855 | 0.659 | 0.830 | 0.843 |
| Low stock | 0.961 | 0.938 | 0.944 | 0.984 |
| Low Earth | 0.927 | 0.677 | 0.907 | 0.938 |

The two Low production samples with fully baked optics showed a smaller
shell time than stock, in contrast to the compact isolated fixture
below. They also show considerable load variation. For example, the
stock Low surface alone took 109.13 and 84.73 ms in the two runs.
The separate completed-frame measurements remain the best indication
of sustained gameplay on this system.

## Same-camera diagnostic

To reduce timing drift, the 640 × 384 fixture switched materials on the
same geometry and textures within a single WebGL2 session. Each camera
had two warm pairs then ten measured pairs in alternating order, with
the optical packet fully active. This uses a complete 512 × 256 sphere,
unlike the flight renderer's clipped geometry. It is useful for isolating
the shaders, while its absolute timings do not represent game frames.

| Map size and view | Surface ms, stock → Earth | Shell ms, stock → Earth | Both ms, stock → Earth |
| --- | ---: | ---: | ---: |
| Full, day | 212.0 → 188.2 | 93.8 → 102.0 | 302.1 → 291.8 |
| Full, night | 201.0 → 181.5 | 115.1 → 112.4 | 308.9 → 296.8 |
| Full, horizon | 217.9 → 200.3 | 67.6 → 59.8 | 294.3 → 260.1 |
| Full, dawn | 172.7 → 156.5 | 70.5 → 74.3 | 242.7 → 228.0 |
| Compact, day | 173.1 → 162.0 | 75.0 → 81.8 | 242.3 → 245.6 |
| Compact, night | 154.5 → 151.3 | 76.1 → 81.3 | 234.7 → 237.9 |
| Compact, horizon | 146.3 → 146.7 | 45.6 → 51.3 | 190.5 → 202.4 |
| Compact, dawn | 173.4 → 163.7 | 77.9 → 82.9 | 251.6 → 246.9 |

The table reports medians, summing both draws per frame before taking
the last median. The full-map surface won 38/40 paired comparisons,
the shell 20/40 and the two draws together 33/40. With compact maps the
counts were 27/40, 7/40 and 13/40. The compact shell regression offset
the surface saving in three of four poses. The conditional scattering
and sunlight code merit hardware measurement before drawing conclusions
about the cost of branching on other drivers.

## Checks and review files

The production build including typechecking passed with Vite's existing
chunk-size advisory. All 130 tests in 26 files passed with
`EARTH_DETAIL=public/earth-detail.bin pnpm exec vitest run src/planet tests/m7-earth`.
ESLint and Prettier passed on the three edited files.
The WebGPU and WebGL2 runs of `node tools/admission/probe.mjs` passed
the switch, promotion, eviction, admission denial and stable return
checks. Both released all 12 Earth loads and ended with zero tracked
resource bytes and zero Three allocations.

The Pi checkout holds ignored review files under
`artifacts/whole-game/earth/`. These are outside the shipped app.

- `shader/files.patch`, `shader/build.log` and `shader/unit.log` preserve
  the exact code and checks. `shader/pixel-checks.log` covers the fixture.
  In each `shader/final-*` directory the suffix `-0.png` identifies the
  reference and `-1.png` the candidate. The generated shader sources are
  also retained.
- `stills/c9b-*/earth.png` and `stills/final-*/earth.png` are the five
  fixed-pose production pairs with telemetry and browser error logs.
  See `stills/metrics.txt` for the counts and graphics budgets.
- `play/run-1-final-high/orbit.png` and `play/run-1-final-low/burn.png`
  show live desktop and compact flight. The paired controls are in
  `play/run-1-ref-high/` and `play/run-1-ref-low/`. Each run includes
  the original timing data and telemetry.
- `measurements/` contains pairs two and three, four High draw profiles,
  shader sources, captures, run logs, the auxiliary scripts and raw
  summaries `summary.txt` and `results.txt`. Ignore the exploratory
  variant timings under `experiments/` for production comparisons.
- `earth-18x11/` contains all four unmodified opening profiles,
  `builds.txt` with the comparison record, and `results.txt` with
  the per-run shader sizes, timings and index counts.
- `measurements/fixture-perf/joint.txt` summarizes the interleaved
  samples. `measurements/horizon/horizon-gl-full/limb-1.png` shows
  the additional upright view. The release traces are
  `measurements/webgl2.json` and `measurements/webgpu.json`.
- `optics/` holds the supplemental production profiles, including
  telemetry, generated programs, screenshots and timing queries.
  `optics/report.txt` gives per-run results as well as the ratios.
  The logs for forced fallback include the intentional 503 response.
  `optics/missed/` preserves an initial probe which incorrectly waited
  for six active maps after the packet was refused. It timed out before
  timing any draws. The corrected guard checks for three active maps,
  detail zero and the fallback mark.

## Reproduction

Use the same prepared Boat checkout and frozen dependencies for each
build. Save the stock production output before applying the Earth patch.
Use the stock `c9b0e492` probes for both sides. The following commands
take separate output directories for each run.

```sh
node tools/perf/flight50/play.mjs "$dist" "$playDir" high 30
node tools/perf/flight50/play.mjs "$dist" "$phoneDir" low 30
node tools/perf/flight50/still.mjs "$dist" "$stillDir" gl high
```

For the remaining stills use `gpu high`, `gl low`, `gpu low` and
`webkit low`. ImageMagick `compare -metric AE` counts differing pixels
and `-metric PAE` reports the largest absolute channel difference. The
normalized value multiplied by 255 gives the change in 8-bit units.

The supplementary scripts use a disposable checkout. Copy
`measurements/scripts/promoted.mjs` to the repo root, put the stock
build in `/tmp/c9b` and the candidate in `dist`, and run the saved
`draws.sh` with Bash after creating `/tmp/earth`. For the shader fixture,
put the two stock shader files in `shaders/planet/reference/`, adjust
the relative `cloudMotion` import to `../cloudMotion`, and copy
`earth-check.html`, `earth-check.js` and `check.mjs` to the root. Run
`node check.mjs final gl full`, then repeat with `gpu full` and
`webkit compact`. Remove the temporary files after the probes.

For the extra production runs, use the same builds, copy
`optics/optics.mjs` to the repo root, create `/tmp/earth/optics` and
run `optics/optics.sh` with Bash. Run `python3 optics/report.py` after
both sets of draws. For the same-camera diagnostic, use the three
files in `measurements/fixture-perf/` named `earth-check.html`,
`earth-check.js` and `fixture-perf.mjs` with the same reference shader
directory. Run `node fixture-perf.mjs`, then `python3 joint.py` using
the saved script in that directory.
