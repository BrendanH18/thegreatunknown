# W4 · Earth Return meadow and sunset

The private branch `feat/w4/m8-finish` started at
`2757a7192dc9fb8e348e4d1ec111c96c0f136a6f`. The assignment is at
`2f367f28`. The lead approved the chart, low relief, preview binding and
opt-in flight capture changes. I inspected the original 1280 × 720
landed, gold, ridge, after and dusk images under `artifacts/ops/m8-earth/`.

## What changed

The old meadow faded out 3.5 km from each of three historic gates. The
ordinary M7 supported tick 29000 projected to (+36031, −26145) m, about
21 km from the nearest gate. It received only the broad orbital pigment
and relief noise. One fixed east/north chart now covers the corridor,
including all three older sites. The projection subtracts a constant
origin in doubles. Moving the chase arm or replacing a tile leaves a
given surface point at the same coordinates. The regional weight tapers
between 90 and 135 km from the new origin.

The foliage uses metre-scale tufts, stretched clumps and larger patches
of exposed soil. The shorter dimension determines the filter for clumps.
The meadow fades with range from 850 to 3100 m. A broad directional
response for thin leaves uses the existing shadowed grazing beam. The
vegetation and its sheen are procedural reflectance approximations.
There is no change to registered heights, terrain normals, gas, clouds,
light sources, contacts, camera, simulation or control.

The slow view has only about 6.6 samples across the Sun. A mostly
uncovered pixel could still saturate when the integrated beam passed
through the shoulder. During Sunset the atmosphere writes the uncovered
fraction of its existing rays into spare RGBA16F alpha. Planet hits
exclude those rays. RGB retains the complete transmitted HDR result.
The existing presentation pass estimates the local air on the same row
outside the disc, excludes ground and bounds the estimate by the actual
received light. It separates covered and uncovered contributions,
applies the same shoulder to each and combines them in linear display
light. The registered ridge still occludes the disc. Back resets the
alpha binding before restoring the flight view. No added target,
texture, pass, asset, streaming request or resolution change.

## Revisions and checks

- `05428366151e1ba059dc5f96a43f826230ef5d3f` was the first player source.
  Prettier flagged wraps in earthReliefLight.ts and shoulder.mjs. The
  frozen install, lint, three TypeScript projects, build and 114 focused
  tests passed. The original format log stays with this run.
- `2b0a5f685ba62412d801867257c28ee0ab234ea0` contains those wraps and
  tests. Frozen install, lint, formatting, types, build and 116 tests in
  22 files passed. The production build warned about existing large chunks.
  The focused shader control used Chromium SwiftShader with WebGL2 and
  WebGPU. Both returned 34.34 covered pixels against 34.14 projected,
  26 partial pixels, zero behind Earth and unchanged HDR RGB across the
  preview toggle. The control isolates the beam with black source tables.
- Combined `824fc10e49ce2b9e553aadad06073cd786223ba9` includes exactly
  the same W4 source and tests. The integration merge `984128e1` matches
  its tree. The only diff from that game at
  `a5c950c8fdad6781eb245b7f63e1c402215318c1` is the optional
  `SURFACE=1` route in tests/m7-earth/flight.mjs. Original assertions,
  deadlines and default captures remain.

## Reproduction on bx_958myym6

Both clean detached clones came from the existing read-only `~/tgu`.
The runner is in `~/w4-surface`, the exact combined game in `~/w4-verify`.
The output directory for each build is `~/w4-results/<short SHA>/`.
The test logs, full native PNGs, state JSON and any failures stay there.
Only loopback served the game, one preview at a time. From a source checkout
run the following commands. Include the opt-in flight script in scope on
the runner revision.

```sh
sfw pnpm install --frozen-lockfile
files="shaders/planet/sunset.ts src/planet/ground/earthReliefLight.ts src/planet/sunset.ts
tools/worlds/gate-relief/chart.mjs tools/worlds/low-relief/index.mjs
tools/worlds/surface-sunset/index.mjs tools/worlds/surface-sunset/shoulder.mjs
tests/m8-surface/ tests/m7-earth/flight.mjs"
sfw pnpm exec eslint --max-warnings 0 $files
sfw pnpm exec prettier --check $files
sfw pnpm run typecheck
sfw pnpm exec vite build
EARTH_DETAIL=public/earth-detail.bin sfw pnpm exec vitest run --maxWorkers=2 \
  tests/m8-surface/ tests/m7-earth/ src/planet/scattering/ src/planet/ground/ \
  src/planet/atmospherePass.test.ts src/planet/sunset.test.ts src/render/uploads/ \
  tests/m4-return/ tests/m4-worlds/
node tests/m8-surface/run.mjs
```

The first source ran `OUT="$HOME/w4-results/05428366/flight" node tests/m7-earth/flight.mjs`.
Desktop Chromium WebGL2 used 8192 maps and the slow 446 × 250 buffer
at 1280 × 720. Upload peak was 1,048,576 bytes with zero denials. Frame
650 reached supported tick 28970 with 120 consecutive support ticks and
departure permitted. The 36 m preview showed +06:41:52, +06:48:52,
+06:51:52 and +07:00:42 from landing. Back restored the identical active
picture at frame 651. The detail request was unique. There were zero
late requests or browser errors.

The extended check runs against the untouched combined production output.
Use a fresh OUT directory on repeat. The stage deadline is 550 seconds,
capture deadline 120 seconds and sunset slider deadline 45 seconds.

```sh
cd ~/w4-surface
DIST_PATH="$HOME/w4-verify/dist" OUT="$HOME/w4-results/824fc10e/flight" \
  SURFACE=1 node tests/m7-earth/flight.mjs
```

Both the exact combined build and the runner passed frozen installation,
scoped lint and formatting, strict type checking, production build and
all 116 focused tests. The first combined flight selected High at
1280 × 720 and reached brake at frame 107. The local stream returned
130. Boat recorded command `cmd_prnmeix7yaxw` killed by SIGTERM at
21:04:47 UTC, 506 seconds after launch. The cause is unknown. There
is no assertion verdict or final receipt. The original `flight.log`,
`flight/orbit.*` and `flight/return.*` remain under `824fc10e/`.

After checking that the browser and port had closed, I repeated the same
route in a detached Boat command. Boat rejects merging its own timeout
and detach flags, so the detached runner used `timeout 2000 node`. All
browser timings and the original game were unchanged. The new log is
`824fc10e/repeat.log` with outputs in `824fc10e/repeat/`.

## Combined flight

The repeat served exactly `824fc10e49ce2b9e553aadad06073cd786223ba9`.
The ordinary desktop flight selected Slow with 446 × 250 internal pixels
at 1280 × 720, DPR 1, WebGL2 and SwiftShader. It used the baked detail and
8192 maps. The one detail request started at 2492.93 ms, after flight-ready
at 2444.13 ms. Peak upload was 1,048,576 bytes, with zero denied loans,
browser errors or requests after Transfer.

Approach reached frame 324, offer 388, checkpoint 453, gate 477 and
supported 554. At tick 29136 the ship had 120 support ticks and permission
to depart. The 36 m preview showed +06:40:58, +06:47:58, +06:50:28,
+06:50:58, +06:52:48 and +06:59:48 from landing. Back restored the same
active picture at frame 555. The powered departure reached frame 566 at
tick 29224 with the same generation. Fuel fell from 4781.314 to 4734.750 kg,
upward speed was 4.750 m/s and pad clearance reached 5.004 m. The complete
14-frame sequence is under `824fc10e/repeat/` on Boat. Full hashes are in
`824fc10e/SHA256SUMS-all`.

## Native inspection and limits

The sole approved transfer ended at 21:16:27 UTC. The two preceding
minutes averaged 6.08% and 4.53% I/O wait with zero swap-out. The lead
accepted isolated swap reads and the pre-transfer load was 1.21. All
five checksums passed in the 1,439,803-byte directory
`/home/pi/code/thegreatunknown/artifacts/ops/m8-surface-824fc10e/`.
I inspected landed.png, ridge.png, crossing.png and departure.png
at native size. There were no other evidence transfers.

The ship now stands over green clumps and warm ochre patches that lose
detail toward the horizon. The same field is visible under the burning
engines with a displaced shadow on departure. I saw no terrain cracks in
these images. The solar edge appears rounder and the ridge occludes the
lower part of the disc at crossing. The ridge is almost level and the
twilight foreground stays dark. The slow tier remains soft and the
spacecraft shadow is very dark. The sky estimate at the rim can be less
accurate across sharp cloud gradients. The desktop stills cannot rule
out shimmer during motion. The interrupted High run, native performance,
mobile sunset and a complete WebGPU landing remain unverified.

## Shutdown

Both detached checkouts were clean, port 4176 closed, and no Node,
Chromium or timeout processes remained. `boat stop bx_958myym6 --exact`
completed unforced at 21:17:00.968 UTC on 16 December 2026. Boat reported
stopped. Latest snapshot `684d8cc7-05d1-449c-a772-556c3242346a`,
generation 105, completed and verified at 21:17:00.927 UTC.
