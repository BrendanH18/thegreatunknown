# W2 · M8 flight GPU timing

Tested `ef54beffa494f7bfa55e082cb8884ed5b4e4b055` on
`feat/w2/m8-release`, based on `725f63f7c3dafdaba8b2f49cf81f1b0409d6786c`.
The coordination card and contract came from `56ff043e`. W1, W4 and W8
received the binding. W1 owns the separate v2 adapter integration.

## Binding and coverage

Import `frameTimer` from `src/render/frameTimer.ts` only in the opt-in lab.
Call `begin(frame)` immediately before one draw and `end()` in finally.
Read once per callback including drain, copy the borrowed scalars immediately
and dispose at the end of a run. Use increasing nonnegative frame IDs.
A missing timer or observation leaves both numbers at -1 in the adapter.
GL disjoint reports both -1 with gpuDisjoint true and retires the timer.
Skipped or repeated draws, overlapping intervals, stale IDs, exhaustion,
loss and invalid results cannot generate a duration.

- WebGPU uses the existing device and its advertised timestamp-query feature.
  Three r187's initTimestampQuery hook records both edges of each actual
  render pass during draw. Measure the earliest start through latest end
  including shadows, offscreen scene and output. This span includes gaps
  between passes. It excludes work before the first or after the last pass,
  CPU preparation, presentation and the asynchronous readback itself.
  Recheck the hook on Three upgrades. A single 64-query set and 512-byte
  resolve buffer feed eight 512-byte readback buffers in queue order.
  Over 32 passes drops the sample.
- WebGL2 brackets the submission with EXT_disjoint_timer_query_webgl2.
  Read only available results. The pool holds 32 elapsed queries.
  A foreign active query stays untouched. Neither backend waits for the GPU.
  A late head result can leave subsequent results pending and ultimately
  reduce coverage. The caller must count missing frames in its budget.
- No device request, change to TerminalRelease, draw instrumentation or
  query allocation on the ordinary route. The view registers a weak binding
  at creation and retires any live timer before renderer teardown.

## Reproduction on bx_xssgn86s

From `~/tgu` on the tested revision. No package changes. Frozen install
ran on the identical dependency tree at the base in 1.973 s.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check src/render/{index.ts,frameTimer.ts,timing} tests/m8-timing
sfw pnpm exec eslint src/render/{index.ts,frameTimer.ts,timing} tests/m8-timing --max-warnings 0
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec vitest run tests/m8-timing src/render tests/perf src/flight/device.test.ts
sfw pnpm exec vite build
node tests/m8-timing/probe.ts
```

Prettier and ESLint passed in 0.844 and 1.126 s. Strict Node, browser and
worker checks passed in 9.620, 9.780 and 1.053 s. All 158 tests passed in
23 files including seven focused timing tests (3.865 s). The ordinary
production build took 1.729 s with Vite's large chunk warning.

## Evidence

Original logs stay on Boat in `/home/user/m8w2`. Final logs are
`release-*.log`. The probe builds a separate loopback-only instrumented
production bundle, wrapping the real renderer after flight-ready. Each
case uses the ordinary root in Chromium at 1280×720 with software SwiftShader.
It brackets the first 12 active draws and polls during continuing flight.
Original PNGs and JSON are in `~/tgu/artifacts/w2/m8-timing/`.
The six hashes in `~/m8w2/release-sha256.txt` verified on Boat.
The probe took 66.375 s. All three cases showed Earth ready, 7,152 stars
and no page or console errors. ANGLE emitted queue-serial performance
warnings during GL flight. Frame numbers and observation callbacks start at zero.

| Case | Results on frames 0–11 | Observed on callbacks | GPU span in ms |
| --- | --- | --- | --- |
| WebGPU | 12 unique, 36 stamped passes | 3–14 | 349.932179–790.875724 |
| WebGL2 | 12 unique | 21–37 | 380.529166–630.281412 |
| WebGL2 with extension hidden by the probe | no timer, no results | none | unavailable |

This is a functional check of timestamps. Native GPU budgets, long-run
coverage, the assembled v2 test and Apple hardware remain separate checks.

### Corrections and retained evidence

- The first type check on `15d33b8c` found missing WebGPU constant namespaces
  in TypeScript 6. Local declarations fixed it. See `early-types.log`.
  Browser probe type fixes for the canvas context and GL extension overloads
  are recorded in `node-types.log` and `fd193049-node.log`. Formatting
  diagnostics are in `types2.log` and `scoped-prettier.log`.
- `98230a1a10e61f5d9b1e4524796d222a08707257` measured 12/12 WebGPU but only
  8/12 GL frames in 59.584 s. The first GL result arrived on callback 21,
  after all eight slots filled. See `early-probe.log` and `98230a1a/`.
  Increasing only the GL pool to 32 gave 12/12 on both backends at
  `a49e6eeea2e990b20f9acc235e8c50d9f1f15e32` in 63.772 s. See
  `second-probe.log` and `second/`. The final probe requires all 12 results
  when supported and also checks an explicitly masked GL extension.
