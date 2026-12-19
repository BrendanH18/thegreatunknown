# Flight graphics

These measurements isolate the renderer changes on top of `c9b0e492`.
The Boat sandbox was `bx_jdcb69sk`. Both production builds used the same
dependencies and Chromium 160.0.8195.19 with SwiftShader. They identify
the same revision in the page because the candidate was an uncommitted
patch. The integrated game includes other changes.

## Changes

- Limit the first hidden cockpit scene to an 8 × 8 scissor, bounded by
  the actual target. The camera, meshes, shaders, uploads, target size,
  sample count and presentation pass remain in use. The canvas must be
  connected, inert and hidden, with a full reservation awaiting adoption.
  Replacement previews and adopted flights always draw normally.
- Reset the scissor even on exceptions. A clipped cockpit cannot qualify
  the reservation for adoption. The complete chase must submit before the
  player receives the canvas. The flight scene uses no temporal history.
- Allow the backend to discard the multisample colour and depth attachments
  after resolving the single scene pass. Presentation still samples the
  resolved linear HDR colour. WebGPU traces confirmed both discard operations.
  At 960 × 600 and four samples this removes the requirement to preserve
  26.4 MiB of sample data per frame. Actual memory traffic depends on the
  device. The allocation budget still charges both attachments in full.

## Opening flight

Each row shows the median of three runs per build. Chromium WebGL2 timer
queries covered the actual draws and resolves. The probe reads the hidden
canvas to check the frame, so these times exclude parts of startup and
can include first-use driver work. The last column pair includes the
full chase and both presentation passes. The chase alone took longer
in these captures.

| Preset          | Cockpit scene before | Cockpit scene after | Both views before | Both views after |
| --------------- | -------------------: | ------------------: | ----------------: | ---------------: |
| High, 960 × 600 |             433.4 ms |            306.6 ms |          669.3 ms |         590.1 ms |
| Low, 390 × 844  |             330.9 ms |            271.6 ms |          460.4 ms |         429.4 ms |

The cockpit submitted 23 commands on High and 19 on Low in both versions.
Only the final presentation triangle was outside the cockpit scissor.
Each chase was fully unclipped. The six pairs of chase images matched
byte for byte, and all reported 7,152 stars submitted before readiness.

The ordinary journey used `tasks/ops/perf50/journey.mjs` with the scissor
change in isolation. It ran the burn, cutoff, camera changes, chart,
pause and resume. Three runs per version and setting all ended at 1×
and 0% thrust. Median elapsed time from navigation through resume varied
in both directions.

| Backend and preset |   Before |    After |
| ------------------ | -------: | -------: |
| WebGL2 High        | 2,364 ms | 2,664 ms |
| WebGL2 Low         | 3,318 ms | 3,128 ms |
| WebGPU High        | 4,924 ms | 4,814 ms |
| WebGPU Low         | 3,885 ms | 3,812 ms |

## Completed frames

Four WebGPU High pairs alternated run order. Each measurement waited
for all six baked Earth maps, closed diagnostics, warmed eight visible
draws, then timed 25 canvas submissions between queue completions.
The median across runs was 270.1 ms per completed frame before and
235.2 ms after. Two pairs improved. The other two slowed down, and
individual runs ranged from 219.6 to 370.8 ms per frame. This does
not establish a sustained speedup on physical GPUs or a 50× game gain.

The dominant WebGL2 operation was the Earth globe, measured separately
at 108.4 ms in the first ordinary High flight profile. I also tried
baking the vehicle rods into one geometry, changing the sky's unlit
material and volume sampling, and using nearest filtering on the
resolved colour. Those experiments did not justify changing the game.

## Checks and reproduction

The production build, TypeScript checks, ESLint, Prettier and all 159
tests in `src/render` and `tests/m8-craft` passed. The renderer tests
exercise both single-sample and four-sample targets, interruption,
refusal to adopt a partial frame, and an actual cockpit request after
the chase becomes eligible for adoption.

All eight fully loaded chase and cockpit PNG pairs matched byte for
byte. Chromium ran WebGL2 High and Low and WebGPU High. Linux WebKit
27.2 ran WebGL2 Low. The capture held simulation time fixed, kept the
network and GPU running until all six Earth maps were in use, and put
the flight canvas above the HUD to isolate the scene. Pressing V and
waiting for four more submissions exercised the visible cockpit.

The three Low phone Playwright tests passed at device scale 2,
including replacement, delayed catalogue delivery and recovery from a
corrupt craft asset. The upload limit and readiness checks stayed in place.

On the Pi, `artifacts/whole/gpu` contains the opening chase PNGs.
`base` is the stock renderer and `aa` is the candidate with both changes.
The `visible` directory contains the fully loaded scene comparisons.
The `evidence` directory contains the isolated patch, raw results,
logs and scripts. For an isolated comparison, use the same dependencies
and browser binaries for both builds on Boat. Run the following from
the project root for each build with a fresh output directory. The
probe scripts belong below the project root so Node can resolve Vite
and Playwright.

```sh
p=artifacts/whole/gpu/evidence
out=artifacts/renderer-check
mkdir -p "$out"
pnpm run build
node_modules/.bin/vitest run src/render tests/m8-craft --maxWorkers 2
node_modules/.bin/playwright test --config tests/m8-craft/playwright.config.ts
node "$p/hidden.mjs" dist "$out/high" high
node "$p/hidden.mjs" dist "$out/low" low
node "$p/gpuplay.mjs" dist "$out/completed.json" 25
node "$p/views.mjs" dist "$out/visible" gpu high
DIST=dist WARM=18 SAMPLES=11 node "$p/layers.mjs" > "$out/layers.json"
```

## Stamped integration comparison

Boat `bx_sabsz975` verified the full production page stamps for `c9b0e492`
and `2af85fdd`. At 1280 × 800 High and emulated touch 390 × 844 Low,
Chromium WebGL2 showed identical HUD masks and readings for coast, burn,
cockpit, Settings and Autopilot. Both builds reported six Earth maps with
full detail on High and compact on Low. Eight full PNG pairs matched
byte for byte. Coast differed by one level out of 255 at two High pixels
and one Low pixel.

Chrome 151 on Mesa llvmpipe matched all twelve Observatory PNG pairs
byte for byte across both sizes, including the return to the black hole
and reopening. The asset, focus, worker, context release and flight rate
checks passed. The exact probes, screenshots, readings and pair reports
are on the Pi in `artifacts/whole/stamped/`. The probes ran from
`artifacts/stamped/` in the Boat checkout.
