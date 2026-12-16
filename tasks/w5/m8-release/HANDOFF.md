# W5 · M8 lunar graphics pass

Private branch `feat/w5/m8-release` starts at `725f63f7c3dafdaba8b2f49cf81f1b0409d6786c`.
Production code ends at `3355e824c57adf55fe94ee28353f136d6413da9a`.
Test and evidence tools end at `5171a504a3640bd2549c5bac8210ccf19de21c6c`.

## What the pass measures

W1 opens one `terrainReplay()` and one `createFlightTerrain(seed, random, true)`
per terrain scene. Every measured display callback pairs `prepare(session)`
with exactly one flight renderer draw and then `submitted(renderer.stats())`.
The latter returns borrowed scalars. W1 copies them immediately. W8's
v2 record uses the crossing flag, direction, level, maximum, validity
and completion. Paint, draw, clearance and storage counters remain local
to the borrowed lab sample.

The ship stays in the prepared Sandbox orbit at Earth, seed 1, J2000.
Only the render copy points at the Moon. No physics tick, landing, save
or journal operation is part of the traverse. Settings are High, scale 1,
51° vertical field, 2560 × 1440 physical pixels. The camera looks down
the sunlit lunar radial proportional to (−1, −0.283, −0.178) in body axes.
Its range includes seeded relief from the flight surface. Each leg has
192 logarithmic steps between 1,200 km and 10 m above that ground.
Worker waits, handoffs and dissolves run on the measured clock, starting
with the first globe frame. The turnaround waits for the current cut at
10 m. The route requires three final globe frames, has a 3,600-frame
safety bound and never advances from an invalid reading.

The flight selector keeps its normal 144 splits, queues, upload allowance,
frustum, terrain material and stitching. Level 18 is the observed maximum
for this site and projection. Level 22 is a tile format limit. An opt-in
Three `onAfterRender` callback counts visible ground meshes, excluding
staging writes. For each contributing cover it checks the actual tile
address under the body-fixed eye. During the complementary dither, the
finest contributing patch wins. These are render submissions, with no
claim of per-pixel hardware visibility. The result must agree with the
draw list, body, seed, surface clearance, physical frame size and new
submission count. Level −1 means globe. Direction is the sign of each
observed level change, so jumps and reversals create no synthetic levels.
Ordinary gameplay leaves this instrumentation disabled.

## Reproduction

All commands ran in `~/tgu` on Boat `bx_6j8bdc23`. Git bundles supplied
the pushes. Originals and logs remain in `~/m8-evidence` on that sandbox.
The frozen install used pnpm 10.34.5 and completed in 843 ms. No package
changes. For a source checkout with the W1 and W5 pins integrated, run

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec tsc -p tsconfig.node.json
files="src/planet/flightTerrain.ts src/planet/ground/mesh.ts src/planet/ground/view.ts src/render/surfacePass.ts src/flight/terrainReplay.ts tests/m8-terrain"
sfw pnpm exec eslint --max-warnings 0 $files
sfw pnpm exec prettier --check $files
sfw pnpm exec vitest run tests/m8-terrain src/planet/ground src/render/surfacePass.test.ts tests/m4-worlds/flightTerrain.test.ts tests/m4-landing tests/m4-return
sfw pnpm exec vite build
OUT="$HOME/raw-lunar" sfw pnpm exec node tests/m8-terrain/capture.mjs
STILLS=1 OUT="$HOME/visual-lunar" sfw pnpm exec node tests/m8-terrain/capture.mjs
```

Choose fresh output directories. The test runner serves the production
build on loopback only. In the Playwright page it replaces the optional
diagnostics panel with a bridge to the real adapter. This allows raw
samples to survive a failed refresh calibration. The production route,
renderer, clock, HUD, jobs and device lifecycle run as built. The runner
interrupts after two frames, opens another terrain session in the same
document, records each measured frame and ends on the first drain.
This gives no validated device report or complete delayed GPU counter
drain. A separate stills run reads the canvas within selected callbacks.
Exclude that entire run from timing.

## Focused and regression evidence

- `profile.log` and `lodMeasure.test.ts` contain the initial projection
  check with flight budgets. The production camera pass verifies the
  depth again via submitted covers.
- `private/build.log` at `3355e824` records the three strict TypeScript
  commands (11.89, 1.30 and 14.25 s) and production build (2.61 s,
  chunk-size warning). `private/first-test.log` records the new tests.
- `private/checks.log` covers the source and tests in `4ca25e00`. Node
  type check, scoped lint and Prettier passed. Vitest passed 85 tests
  in 16 files (44.97 s). The two-lane route test executes real tile jobs
  locally and drives render callbacks manually. It checks staging,
  coverage, ascent, descent, closure and disposal. Separate Earth Return
  regressions use actual physics from ten orbital starts, with sustained
  support and powered departures.

## Browser evidence and failures

Chromium 160.0.8195.19 used the WebGL2 fallback on Linux SwiftShader.
None of this establishes a native hardware target.

- `initial/` retains the early renderer harness and all original 2560 × 1440
  screenshots. At `4cfe5b8ec43511ef803c4e881523e70c5b6754a5`, copy
  `probe.js` and `driver.mjs` to `tests/m8-terrain/` and use
  `OUT=<existing-directory> sfw pnpm exec node tests/m8-terrain/driver.mjs captures measure`.
  This Vite test entry exercised the production renderer before the W1
  adapter was available. The 33-frame capture crossed from globe to
  level 2 at frame 18 (36 visible meshes) and level 3 at frame 24
  (51 meshes). Graphics reservations fell to zero on disposal. The
  separate timing attempt showed multi-second intervals. It was stopped
  after frame 40 to prioritize the integrated route. The partial log
  remains alongside the screenshots and `captures.json`.
- `ui/` retains the unmodified production `/?selftest` run at
  `a5ae05206bf6952b295d35a95503a5271fa03961`. Build with Vite,
  copy `ui.mjs` to `tests/m8-terrain/` and run
  `OUT=<existing-directory> sfw pnpm exec node tests/m8-terrain/ui.mjs`.
  In a 1200 × 800 window, the terrain test stopped during refresh
  calibration (14.89 s overall). The report records incomplete, workload
  unknown and power unconfirmed. Keep `report.json`, `ui.txt` and `ui.png`.
- `combined/` uses the same base as `ui/` plus
  `git diff 4cfe5b8e 4ca25e00 | git apply` before building. The raw
  page's SHA identifies the base. `combined/revision` and
  `combined/delta.patch` identify the two pushed revisions and the
  extra paint counters and test code exactly. The interruption's
  first frame took 931 ms of synchronous work. The next session
  began after the scene retired. At frame 27 its renderer submission
  alone took 6.62 s. The WebGL driver warned of render pass queue
  exhaustion. A separate 2.26 s formatting and lint command ran on
  the same Boat around 19:37:08 UTC. No calibrated pass is claimed.

### Raw timing result

The integrated software run took 10 min 46.61 s including the opening,
interruption, fresh preparation, retirement and shutdown. The 406 measured
callbacks span 550.16 s from first to last timestamp. One drain callback
followed. `raw/interrupted.json`, `raw/raw.json`, `raw/crossings.json`
and `combined/run.log` retain the exact frames, inputs, long tasks and
driver diagnostics.

- All frames were valid at the required physical size. All expected
  ground meshes reported paint, with a peak of 77. The first handoff
  was directly from globe to level 2 on frame 21. Level 18 began at
  frame 196. The first 10 m frame was 204 (34 of 34). On the climb,
  level 3 returned directly to globe at frame 401. Frames 401–405
  were globe, including the final 1,200 km frame. No loop or tick
  advanced. All 33 level changes are retained.
- Terrain storage peaked at 6,392,540 bytes and fell to 1,432,292
  bytes in the final globe frame while the visit was still live.
  Both retirements reported zero resource bytes, map layers, reserved
  and resident map bytes and CPU sky bytes. No page or WebGL errors
  were recorded.
- **The software timing failed.** The synchronous frame median was
  7.65 ms and p95 was 20.40 ms. The displayed interval median was
  816.63 ms. Across the crossing callback and its two neighbours,
  32 of 33 changes included an interval above 50 ms. Worst adjacent
  interval was 10,066.26 ms. One crossing window exceeded 50 ms in
  synchronous work (6,620.64 ms, frame 27), with an overlapping
  6,628 ms long task. The observer captured seven long tasks and
  reported no dropped entries.
- The 379 delayed GPU observations available within the measured
  callbacks ranged from 530.28 to 5,472.17 ms, median 851.70 ms.
  Even the globe had multi-second software GPU times. The stall
  was inside renderer submission, with a saturated software graphics
  queue. There is no evidence here for a native timing value or a
  timing fix from changing quadtree levels. Preserve the real flight
  workload. Native GPU timing, calibrated refresh, thermal state,
  three-pass device scoring and physical Apple hardware remain unverified.

## Combined verification

On clean `5c6d10999d3435725af624944717e513715088df`,
`candidate/checks.log` records strict app, worker and Node checks
(11.87, 0.93 and 11.05 s), the same 85 tests passing in 16 files
(43.43 s) and production build (2.77 s). On clean
`3e52bdc0ecc7ee842255718d4a9be578b4b3c68c`, which includes the
stills option, `candidate/visual-build.log` records scoped ESLint
(1.95 s), Prettier (1.16 s) and production build (2.89 s).

The separate visual run on `3e52bdc0` took 12 min 43.32 s, including
readback. See `candidate/visual.log`, `visual/raw.json`,
`visual/interrupted.json` and `visual/visual-crossings.json`. The full
repeat completed 422 measured frames and one drain. An additional
16 frames of worker waits shifted the frame numbers while retaining
the same 33 changes and peak storage. Retired resources were zero
after both sessions. The four original canvas PNGs in `visual/` are
2560 × 1440. They show the opening globe (`0.png`), first ground
cover (`37.png`), 10 m at level 18 (`220.png`) and the globe again
(`417.png`). Image dimensions and nonuniform output were checked on
Boat. Visual sign-off remains with the reviewer.

## Evidence retention

All 50 files in `/home/user/m8-evidence/SHA256SUMS` verified on Boat.
The manifest digest is
`59fcf7e0826600e558ba7130cad09d2867cabdf0a3e4af48ccde43b6eb9da96e`.
The checkout there was clean at `3e52bdc0` and the browser and Node
processes had exited. Originals have stayed on the assigned sandbox.

`boat stop bx_6j8bdc23 --exact` completed without force at
2026-12-16 20:00:44.980 UTC. `boat snapshot latest bx_6j8bdc23`
returned generation 120, `dac0b570-7740-404a-89f0-1251efd4a618`,
completed. `boat info bx_6j8bdc23` confirmed snapshot verification
at 20:00:44.933 UTC, stop completed and sandbox stopped.
