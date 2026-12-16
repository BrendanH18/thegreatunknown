# W4 · Earth transport and sunset

Private branch `feat/w4/m7-release` starts at
`a8f292ed23bba73a61055a9c9ce838753baadb15`. The assignment and M7 contract
were read at `6840e89b`. The source and verifier are fixed at
`18e0c592a3df9d08003437129e39dfa6bf608192`. The first production binding
was `01918c97`, followed by the fixed-site horizon at `448dba56`.
The production source is at `71da6df42869a401299a5716caa039471b78424a`.
Only the browser test changed at `224f72c32f54b37a82b2f98e7ec5e10aab72987b`.

## Release inputs

The job is `tgu-earth-transport-v1`. From `tools/bake/earth`, the lead's
offline CUDA recipe is `nvcc -O3 -std=c++17 bake.cu -o bake` followed by
`./bake output.bin`. Run `python3 verify.py output.bin` on the retrieved
file and pin the exact accepted hash in `src/planet/earthBake.ts`. The
lead owns the release bytes at `/earth-detail.bin` and the host manifest.
This branch contains the CPU hash only. It has no generated binary.
The lead reported that the RTX 4090 output verified byte for byte
against the CPU rehearsal and passed verification again on Boat.
CUDA operation, release acceptance and deployment remain with the lead.

Boat `bx_958myym6`, under `~/w4-m7`, used the following CPU recipe.

```sh
sfw pnpm install --frozen-lockfile
mkdir -p artifacts/m7
cd tools/bake/earth
g++ -O3 -std=c++17 -x c++ -DCPU_ONLY bake.cu -o ../../../artifacts/m7/bake
cd ../../../artifacts/m7
./bake output.bin
python3 ../../tools/bake/earth/verify.py output.bin
```

The CPU run took 6.83 seconds. The exact file is 426,008 bytes, SHA-256
`7f44a5a06992d66742b0afec9a8112dbfefa039fe250c2232530e912a5b74de7`.
TGUE v1 is little-endian. It contains a 20-byte header, 192 × 96 direct
RGB and 64 × 32 diffuse RGB in RGBA16F with zero padding, a 256 × 256
RGBA8 extinction field and a trailing four-byte CRC32. The verifier
checks the dimensions, size, CRC, finite ranges, 25 independent
4,096-sample optical integrals, five diffuse probes, layer variation and
both periodic seams. The measured diffuse maximum was 0.0325927734375.
Removing one byte failed size validation. Changing one byte at offset
18,000 failed CRC validation. GPU rounding may change the file hash.

## What reaches the player

All new data comes from the existing Earth profile, independent ray
integrals and deterministic periodic noise. No new external assets.
The first pass integrates spherical columns in double precision for
Rayleigh, aerosol and ozone extinction. Two angular solves split at
the geometric horizon, using the direct table, phase functions and the
first solve's mean field. Multiple scattering is approximate and omits
ground bounce. Four sheared layers each integrate twelve condensate
samples. They modulate the registered cloud mosaic and move with it.
They do not represent measured cloud heights or current weather.

The adopted Sol view schedules a same-origin, time-limited fetch after
two display turns. The exact length and SHA-256 must pass before the
three textures enter orbital rendering. A short blend retains glint,
night lights and cloud parallax. The orbital air source uses an equivalent
column and a low-light display floor. The return view marches the
actual rays and samples altitude-dependent extinction along view and
shadow paths. The optional payload is captured at preparation, never
awaited by Transfer. A missing, late or rejected payload keeps the
original orbital material, procedural return tables and mapped clouds.
The full and compact base images keep their own integrity checks.

Return charges the original 163,840-byte pair to its existing sky queue,
with no table worker on a verified loan. The packet and cloud copy are
charged during loading. The cloud texture gets a separate 262,144-byte
upload turn. Retirement releases maps, packet references and textures.
At the fixed 36 m sunset eye a long, shallow crest previously crossed
a single raster row in the 446 × 250 slow buffer. The resulting step
became several pixels tall after presentation. The registered floor at
the M4 fixture gives a vertical span of only 473.56–474.26 pixels
at 720p. The recorded desktop landing below yielded 473.57–473.77 pixels
with the same calculation, taking 36.8 ms once on Boat. A 32-column
spherical solve reconstructs partial coverage only
across adjacent sky and terrain samples in linear HDR. It runs once
per preview and releases its 64-byte R16F texture on exit. The solve
changes no ground, camera, collision, flight clock or mission state.

## Checks and evidence

All runs use Boat. The secondary combined build used `~/w4-combined`
with a separate frozen install. Each production build used
`sfw pnpm exec vite build`, then a local copy of the reference file at
the output root. The original comparison build had no reference file.
Chromium used software rendering and loopback previews only.

```sh
files=$(git diff --name-only a8f292ed HEAD | grep -E '[.]m?[tj]s$')
sfw pnpm exec eslint --max-warnings 0 $files
sfw pnpm exec prettier --check $files
EARTH_DETAIL=artifacts/m7/output.bin sfw pnpm exec vitest run --maxWorkers=2 tests/m7-earth/ src/planet/scattering/ src/planet/index.test.ts src/planet/atmospherePass.test.ts src/planet/sunset.test.ts src/render/uploads/ tests/m4-return/ tests/m4-worlds/
sfw pnpm run typecheck
```

The original ESLint run reported three missing `console` declarations
in the test. Prettier initially flagged thirteen files. Logs remain in
`artifacts/m7/lint-1.log` and `format-1.log`. The old comparison run
(`18e0c592`, `before/`) reached the offer before the shell's 600-second
limit killed it. Its partial log and captures remain on Boat. The first
orbital binding lost shadow definition over the night side. The revised
shader restores the low-light cloud response and keeps the atmospheric
fill proportional to path extinction.

On `71da6df4` all 65 tests in twelve files passed, including the optional
real file test. Scoped ESLint and Prettier, TypeScript and Vite passed.
Logs are under `~/w4-m7/artifacts/m7/*-5.log`. Vite reports large
existing chunks. The optional file is outside the startup bundle.

### Production route

The [flight check](../../../tests/m7-earth/flight.mjs) starts at the
ordinary root. It waits for the active flight and records the first
detail mark, enters Flights → Earth Return → Prepare return, denies
all loopback traffic before Transfer, then drives the pilot controls.
Capture folders include native PNGs, browser readings and a receipt
with errors and late requests. The following runs used the CPU file.
Build IDs in the recordings name the base checkout whenever a diff
was applied on top to test integration.

* `~/w4-combined/artifacts/m7/first` ran `28a97a204941fafd97605b2d61b324a62636d92a`
  plus the W4 diff `18e0c592..448dba56` and a second preview port, 4177.
  WebGL2 opened the 8192 return with the verified packet. The first
  approach assertion expired after 300 s on a contended software renderer.
  The recorded report at frame 574 showed descent in progress, no held
  frames, no late requests and no browser errors. The retry increased
  the assertion timeout to 550 s and kept the simulation unchanged.
* `~/w4-m7/artifacts/m7/corrupt` used `16c6675384fd8ccccdeba59b46a4a4d3b148a44c`
  with the `7029b365` check, `COMPACT=1` and
  `CORRUPT=artifacts/m7/corrupt.bin`. With WebGL2 MAX_TEXTURE_SIZE capped
  to 4096, the single substituted request led to fallback in orbit and
  a working 4096 return with `committed.detail=false`. The 1,048,576-byte
  maximum held, with zero denied uploads, errors or requests after Transfer.
* `~/w4-m7/artifacts/m7/webgpu` ran `bb9258f4` with `WEBGPU=1 READY_ONLY=1`.
  Software WebGPU and 8192 maps reached Return ready with verified
  detail, one request, no late traffic or errors and the same upload cap.
* `~/w4-m7/artifacts/m7/final` is the combined build at
  `e16c427eb62e64e6c6598337a9a8f2eff207c67e` with the W4 diff
  `7029b365..71da6df4`. The desktop 1280 × 720 WebGL2 capture started
  the detail request 86.8 ms after `flight-ready` and entered 8192
  Return at 446 × 250 internal resolution with zero denied uploads.
  At frame 906 the ship landed and held for 120 ticks, with permission
  to depart and no client errors or late requests. Playwright's first
  screenshot of the landing exceeded its 30-second deadline while the
  software renderer drained. The catch captured the landing. See
  `desktop.log`, `desktop/failure.png`, `desktop/failure.json` and
  `desktop/receipt.json`. The final retry raised the capture deadline
  to 120 s at `224f72c3`. The changed script passed ESLint and Prettier.

```sh
DIST_PATH=artifacts/m7/final OUT=artifacts/m7/landing node tests/m7-earth/flight.mjs
```

The final retry passed on the same desktop build. The request started
37.86 ms after interactivity. The ship reached supported at frame 958
and tick 29,000 with 120 consecutive support ticks and departure permitted.
The 36 m preview displayed +06:41:41, +06:48:41, +06:51:41 and +07:00:31
from landing. Back to ship restored the identical active picture at
frame 959. There was one detail request, zero HTTP requests after
Transfer, zero denied uploads and zero page or console errors.

The full PNG and JSON sequence remains on Boat in
`~/w4-m7/artifacts/m7/landing/`. The selected packet in
`~/w4-m7/artifacts/m7/m7-release/` contains two original 1280 × 720
images, `orbit.png` (452,538 bytes) and `ridge.png` (124,772 bytes),
and `receipt.json` with hashes and readings. Total 579,185 bytes.
One authorized copy went to `artifacts/w4/m7-release/` in the lead's
checkout after a fresh quiet minute. Both originals were inspected.
The orbital view shows a thin blue upper limb over a warm lower band,
lit settlements, dark textured cloud and a readable ship silhouette.
The sunset has a continuous, nearly level crest without the earlier
abrupt step. The sky is clear at this station and the solar disc is
visibly coarse on the 446 × 250 slow tier. This capture does not show
dramatic cloud formations or a mountainous skyline.

Only the full desktop WebGL2 route ran to sunset. Compact fallback
and software WebGPU were exercised to Return ready. Native Apple,
mobile sunset, hardware frame times and the final hosted build were
outside this run. The shallow horizon remains nearly level by design.
