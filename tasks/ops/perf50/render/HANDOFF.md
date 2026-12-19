# Flight renderer

The comparison starts at `1d4c8030` and applies only the renderer changes.
The lead's Earth mesh, atmosphere, pacing and scheduler work is separate.
Both versions used the frozen project dependencies in Boat `bx_kfghj6by`.

## Changes

- Draw stellar and asteroid sprites as triangle streams. Each stream reads
  the original physical data from nearest-sampled float tables. The six
  corners keep the original order, footprint and fragment equations.
- Keep the whole catalogue and its anchored double-precision sources.
  Submit an ordered list of potential contributors to the current view,
  including off-axis camera shifts and the full 16-pixel footprint. The
  padding covers up to 0.06 radians of camera motion and displacement below
  1/32 of the nearest range. Widening the frustum or rebasing forces a new
  check. Panning can change the 64 KiB index table independently of the rays.
- Let opaque depth reject the distant sky before the dust shader runs.
  The opaque background and additive stars project to the far endpoint.
  Keep the multisample depth attachment and resolve only the colour used
  for presentation. The target budget still reserves the full depth cost.
- Allocate the belt's immutable prefix by preset, keeping the largest one
  used. Two Low tables use 65,536 bytes and Ultra uses 524,288. The sky
  holds 1,376,396 CPU array bytes, up from 1,310,952, including its new list.
  GPU admission charges the tables as textures. If a late catalogue lands
  with other large transfers, prewarm visible data tables within the
  allowance and request the remaining draw even when paused.

## GPU command timings

Chromium 160.0.8195.19 ran WebGL2 through ANGLE SwiftShader at 960 × 600
on High. Each scenario alternated runs in the order baseline, candidate,
candidate, baseline, baseline, candidate. The table pools 15 measured
frames per run, giving 45 per build. Flight warmed for 72 presented frames
and each deterministic fixture warmed for six. The Earth globe and limb
each submitted 783,360 indices throughout the ordinary flight comparison.

| Timed commands | Base median ms | Candidate median ms | Ratio | Base p95 ms | Candidate p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Flight stars | 35.81 | 1.83 | 19.57× | 55.87 | 2.49 |
| Flight Milky Way | 30.36 | 14.12 | 2.15× | 35.98 | 17.13 |
| Flight stars and Milky Way together | 67.73 | 15.85 | 4.27× | 85.71 | 19.24 |
| Flight colour resolve | 19.42 | 18.15 | 1.07× | 22.25 | 21.21 |
| Flight presentation | 6.13 | 6.33 | 0.97× | 7.68 | 7.61 |
| Flight draws and resolves | 388.58 | 362.81 | 1.07× | 477.51 | 400.68 |
| Belt seen from outside, tracers | 70.14 | 15.79 | 4.44× | 85.35 | 25.37 |
| Belt seen from outside, draws and resolves | 215.57 | 83.16 | 2.59× | 272.30 | 95.86 |
| From inside the belt, tracers | 46.73 | 4.98 | 9.38× | 65.78 | 5.80 |
| From inside the belt, draws and resolves | 211.32 | 72.75 | 2.90× | 252.81 | 84.39 |

Totals are summed within each frame before taking percentiles. The
ordinary flight kept all 7,152 catalogue sources and submitted 921 in
the measured camera. Presentation code was unchanged and its median
was slightly slower. The Earth draws dominate this scene. A preliminary
three-pair run with just the sky and resolve changes gave a 1.14× ratio
for all timed commands, showing the variability on software graphics.
There is no evidence of a 50× whole-app gain from this change.

Both belt workloads kept all 8,192 tracers. Of the 16,384 stars the
outside view submitted 3,243, and the inside view submitted 3,105.
With most of the background visible, both Milky Way medians rose a
little, from 29.38 to 30.03 ms and from 29.21 to 30.69 ms. The inside
view's presentation pass also rose from 6.47 to 7.28 ms.

## Running the checks

Use each checkout on Boat with the same frozen dependencies and browser
binaries. Copy the candidate's `tools/perf/render50/draws.mjs` to the
baseline for the same measurements. Ordinary flight uses the production
build. The two belt views use the existing deterministic sky fixture.

```sh
pnpm run build
node tools/perf/render50/draws.mjs > flight.json
VIEW=belt node tools/perf/render50/draws.mjs > belt.json
VIEW=inside node tools/perf/render50/draws.mjs > inside.json
pnpm exec vitest run src/render tests/m8-craft
pnpm exec playwright test --config tests/m8-craft/playwright.config.ts
node tools/admission/probe.mjs
node tools/sky/probe.mjs
```

The profiler groups draws by linked program and reports counts, submitted
vertices, median and p95 query time. It checks the GL timer and reads one
pixel after warmup and at each measured frame boundary to drain the queue.
Use a separate uninstrumented run for display FPS or input latency. The
totals exclude CPU work, clears, uploads, readback and browser composition.
The label heuristics use current generated shader text. Aggregation uses
the actual GL program even if a label changes.

## Visual and budget checks

With the same seed and camera, all 69 PNG files matched byte for byte
against the baseline across Chromium WebGL2 and WebGPU at 960 × 600
and Linux WebKit at 390 × 844. The comparison includes dawn, daylight,
night, roll, cockpit, nearby and distant views of the belt, a remote
star, a bare field, quarter-pixel translations and foreground masks.
The 16,384-source dawn view submitted 1,448 stars on desktop and 655 on
the phone viewport. Both builds transferred zero sky bytes during the
12 sampled cruise frames on every backend. This corrects the probe's
stale 262,144-byte expectation for the already anchored baseline.

Another 18 same-camera captures exercised a live belt through Low, Medium,
High, Ultra, Low and Ultra in each backend at 960 × 600. All matched stock.
The first Low belt frame transferred 133,312 bytes in this test, compared
with 526,620 on the baseline. Growing the tables costs an additional
131,072, 262,144 and 524,288 bytes on the first use of each larger preset.
Stock had already transferred the whole population on Low. The final two
switches made no further transfers in either build.

The same fixture's separate 12-frame moving sky timing includes the
backend fence. Median intervals went from 172.65 to 66.65 ms on Chromium
WebGL2 and 157.05 to 64.90 ms on Chromium WebGPU. Linux WebKit stayed at
16 ms. The ordinary flight resource ledger returned to zero on all three.
These results cover software rendering. Native Apple devices and physical
GPU drivers remain unmeasured here.

All 140 focused unit tests passed, including preset changes through Ultra,
overlapping Low transfers, a paused redraw, conservative camera culling,
source ordering, invalid publications and disposal. The normal, delayed
catalogue and corrupt-atlas phone cases passed. Peak metered uploads reached
1,035,084 bytes against the 1,048,576-byte Low cap, with zero misses.
Cold startup has its own existing accounting. The WebGPU and WebGL2
admission probes also passed repeated transitions and release checks,
as did all five sky probes. Production build, typecheck, focused lint
and formatting checks passed. Vite retained its large-chunk advisory.

The ordinary flight timing series preceded the final adjustment allowing
the prepared cockpit to use the full Low ticket when map streaming can
yield. The change affects admission when transfers approach the cap.
Surface visits still reserve 64 KiB. The phone checks and unit tests above
include the adjustment. A further 15 measured ordinary flight frames on the
rebuilt production bundle gave 1.96 ms for the median star draw and 14.58 ms
for the Milky Way, with the same submitted counts.

The lead has local screenshots, timing samples and comparison records
under `artifacts/perf50/render/`. These are excluded from the app build.
