# W2 · Black hole · 16 December 2026

Private branch `feat/w2/m7-release` starts at `a8f292ed23bba73a61055a9c9ce838753baadb15`.
First binding `6a3fdc69`, offline source `ebc95cf69122ce7bc1ea62547808c508663d8147`,
WebGL2 correction `5a2f80df`, curve filter `3b8b02a5`, tested source and tests
`a24f886a6c87f7c24e2c99290ff0c4fbe2febde0`. The last change records this handoff.

## What the player sees

Choose **Flights → Observatory → Black hole**. Sandbox 0 at TDB 0,
`gen/1/-11,-10,-11/2`. The selection must be current and admit a verified
unlit telescope station. The instrument resolves the exceptional route again
and compares it to the proof. No travel, save, progression or change to
the primary. Keep the selected eye at 200,000 Schwarzschild radii.
The default view places an illustrative tilted thin sheet there. **Dark sky**
removes it and shows only the lensed stellar sample with 64× display gain.
Zoom, pan and reset use the same station. Clocks advance only with playback.

The existing C1303 Schwarzschild solution supplies each ray, crossing and
frequency shift. The sheet spans 3 to 12 Schwarzschild radii. Additive
crossings, the orientation, temperature scale, outer taper, turbulent
structure and colour contrast are illustrative. No self-absorption,
spin or mass accretion rate is inferred. Each second of slow motion advances
two Schwarzschild light-crossing times. At 1× gain the display uses the
existing HDR bloom and channel response x/(1+x). Only resolved light enters
the curve filter. WebGL2 uses the analytic colour fit for extra antialiasing
samples, with the table on each ordinary crossing. The compact sky is a
finite-resolution angular Gaussian map, so dim star images can soften.

## Offline disc table

From `tools/bake/lens`, use the first compile command on Boat or the second
on the lead's CUDA 12.8 devel image. Run the same executable and verifier.
Write rehearsal output in ignored artifacts. No other inputs or dependencies.

```sh
g++ -O3 -std=c++17 -x c++ -DCPU_ONLY bake.cu -o bake
nvcc -O3 -std=c++17 bake.cu -o bake
./bake output.bin
python3 verify.py output.bin
```

One headerless little-endian row-major RGBA32F file, 512 × 128 × 16 =
1,048,576 bytes. Columns span q = 3 Rs/r from 0.25 to 1, rows span
g = observed/emitted frequency from 0.4 to 1.5, inclusive. The peak-normalized
zero-torque emissivity is proportional to q³(1−√q). Alpha stores this times
g⁴. The illustrative observed temperature is 4500 K times the fourth root of
alpha. Integrate Planck radiance over 80 nm bands centred on 660, 540 and
440 nm with 32 midpoint samples per band, white-balanced at 5600 K. Normalize
RGB to peak at alpha. Shared double precision avoids premature rounding
in the spectral ratios. Store f32 once, then use filterable f16 on the client.
All components are finite in [0, 5.0625]. The independent Python implementation
checks length and all 262,144 samples with relative tolerance 7e−8.

The CPU rehearsal produced peak 5.062493801116943 and SHA-256
`4bc093405fc8890534472aeda126db0f90f9d1632c71de1b5e2c09776109434e`.
NaN, truncated and trailing-byte fixtures failed verification. No binary
committed. The lead owns GPU execution, verification, attribution, serving
`/lens.bin` and replacing the rehearsal digest in
`src/observatory/holeTransfer.ts` if necessary. The optional request is
bounded to exact decoded length and eight seconds. Failure uses the same
emissivity and Doppler flux with approximate colours, labelled in the view.
An aborted selection cannot install the fallback. The separately authenticated
2,113,536-byte `/v1.r32f` remains mandatory. Its SHA-256 and solver are unchanged.

## Checks on bx_xssgn86s

Evidence is in `/home/user/tgu/artifacts/w2-m7/`. The install and final checks
are in `install.log` and `final-check.log`. Frozen install at the release base,
unchanged lockfile. All three strict TS projects, scoped ESLint and Prettier,
11 tests and Vite build passed at the tested source. Vite warned about a
large shared render chunk. The standalone branch lacks the W1 and W8 owners,
so the actual player checks used the coordinated build below.

```sh
sfw pnpm install --frozen-lockfile
files="src/observatory/hole*.ts src/planet/lens.ts shaders/planet/lens.ts src/render/telescope.ts tests/m7-hole/hole.test.ts"
sfw pnpm exec prettier --check $files
sfw pnpm exec eslint $files --max-warnings 0
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec vitest run tests/m7-hole src/planet/lens.test.ts src/planet/lensSky.test.ts
sfw pnpm exec vite build
```

At exact `16c6675384fd8ccccdeba59b46a4a4d3b148a44c` run the build and
the following Boat-only probe. It serves the production root on loopback
and fulfills only the missing lens bake from the CPU fixture. The unrelated
unpublished craft and Earth detail assets returned 404. Browser graphics
were Chromium SwiftShader on Linux, DPR 1, scale 0.5 for flight, reduced
motion requested. No native Apple or GPU performance evidence.

```sh
node artifacts/w2-m7/game.mjs prodGPU gpu desktop
node artifacts/w2-m7/game.mjs prodGPUtouch gpu phone
node artifacts/w2-m7/game.mjs prodGL gl desktop cancel
node artifacts/w2-m7/game.mjs prodGLtouch gl phone
node artifacts/w2-m7/game.mjs prodBad gl desktop bad
```

All five runs completed. Each prefix has a log and native PNGs ending in
`-hero`, `-dark`, `-pan` and `-reset`. The four main runs cover 1152 × 648
and 390 × 844 on both backends. Neither optical request ran before opening.
Dark sky, zoom, ArrowRight, Reset view and Escape returned to active flight.
The desktop WebGL2 run first closed during the pending table fetch and
reopened. The corrupt same-size fixture selected the labelled analytic view.
The instrument-only `curve-*.png` series includes 3× zoom, resize and motion.
Only `angle-hero.png` and `angle-phone.png` (823,472 bytes total) were copied
in the lead's slot to `artifacts/w2/m7-release/` on the Pi. These are earlier
WebGPU instrument frames at 1152 × 648 and 390 × 560 before the curve fix.

## First failures and corrections

- Vite watched old artifact trees and ran out of watchers. The probe ignores
  those trees. See `first.log.gz` and `second.log.gz`.
- WebGPU returned black frames with incomplete Vulkan flags. Explicit queue
  synchronization exposed instance loss. The original shader control had
  the same swap-chain failure. See `lutgpu.log`, `synced.log` and
  `controlfallback.log`. The project's explicit SwiftShader ANGLE and Vulkan
  flags from `tools/perf/flight.config.ts` produced real pixels.
- WebGL2 initially exceeded a 30 s screenshot timeout (`lut.log`). Sampling
  the spectrum inside the subpixel loop took about 41 s on software GL.
  Computing just those colours analytically reduced the first capture gap
  to about 3.5 s in the instrument probe. See `anglegl.log`, `central.log`
  and the production reruns. Prettier findings in `first-check.log` were fixed.
- Dots along the upper-left critical curve prompted a radial grid anchored
  to the first resolved escape impact with a tent filter. In the same
  instrument frames, mean adjacent variation along the curve in 8-bit red
  fell from 10.95 to 2.56 on desktop and from 11.53 to 3.90 on compact.
  See `shimmer.py`, `angle-*.png` and `curve-*.png`. Desktop dark frames
  matched byte for byte. This measures spatial aliasing, not native motion.

## Shutdown

`boat stop bx_xssgn86s --exact` completed unforced at 18:52:53 UTC.
`boat info` confirmed stopped with an available verified snapshot.
`boat snapshot latest` returned generation 2980, completed at
18:52:53.099 UTC, ID `597a618e-b28a-42f0-ab14-2521671b8795`.
