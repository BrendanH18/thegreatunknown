# Orbital light · beyond Earth

The flight and Observatory materials share the giant circulation model and
stellar granulation. Each resolved world owns one seeded 16 KiB RGBA8
volume. Terrain borrows it on approach and replaces only the opaque
sphere, leaving the atmosphere in place. The Mars, Titan and Venus shells
each add one transparent draw and reuse the globe geometry.

The basins, craters, winds, ring depths, plasma and haze are procedural
illustrations. Orbital inputs, sunlight direction, the physical surface,
contacts and instrument calibration are unchanged.

## Verification

Boat `bx_rpa839z4` ran this slice on `5b9eecbe`. TypeScript, the production
build, focused ESLint, Prettier and 308 tests in 51 files passed. Vite
still warns about large chunks. The M5 browser replay passed the binary
star, bearing, chart and return checks.

The original and candidate production builds passed the Sun, pulsar
and Jupiter controls at 1440 × 900 High WebGPU and 390 × 844 Low WebGL2.
Receipts matched for the captions, masked view, beams and flight state.
Motion, pause, zoom, reset and return checks passed. Linux WebKit also
drew nine isolated views at 390 × 844.

A fixed camera at 1.389 body radii compared the last orbital sphere and
the first settled terrain cut. Full-frame normalized mean absolute error
fell from 10.05% to 0.25% on Mars, 7.68% to 0.02% on Venus and 13.60% to
0.02% on Titan. On the Moon it fell from 0.36% to 0.32% after a first
pass at 0.43%. Body-fixed normals removed the early lunar shimmer.
Opus caught streaks in the close view. Rotating the fine grain without
stretching it and shading the sunlit crater walls restored detail.
A one-pixel pan at three scales gave at most 2/255 grayscale error after
reprojection on either Chromium backend. The revised Moon passed
typechecking, focused lint, formatting and another 12 tests in 3 files.

The initial WebGL2 fixture stopped some lower views with work pending.
Yielding to the frame scheduler between draws let the same jobs complete.
The settled Moon, Mars, Titan and Venus views had no failed jobs and a
peak terrain upload of 1,038,872 bytes within the 1 MiB allowance.

Thirteen High WebGPU flight poses reproduced the same eye, spin, sun
and time on the two builds. Nine Low WebGL2 poses used a portrait buffer.
Neither candidate run recorded an admission denial or upload miss.
High peaked at 1,233,144 bytes per frame after startup, 16 KiB over the
original. Low peaked at 745,976 bytes within its 1 MiB cap.

## Production terrain replay

Run the stock test on Boat after `pnpm run build`. Use a fresh output
directory for each run. Still capture stalls readback, so use this run
only for visual, coverage and retirement checks.

```sh
OUT=artifacts/stock-terrain STILLS=1 node tests/m8-terrain/capture.mjs
```

The first remote command ended with SIGTERM on the climb. Its retained
partial output is in `stock-interrupted/`. A detached rerun of the same
build before the lunar grain correction completed 411 measured frames
and 33 transitions at 2560 × 1440 High WebGL2. It reached level 18 at
10 m and returned to orbit. Every drawn patch was painted. Interruption,
drain and both retirements passed with no browser errors.

A clean integrated build of `bb15148d` repeated the same stock replay.
It passed all 411 measured frames and 33 transitions. The peak terrain
allocation was 6,392,540 bytes. Both sessions retired with zero tracked
resources and no browser errors. The stills and raw reports are in
`integrated-bb15148dc0/`. Frame 0 shows the revised orbital craters.
At 10 m, frame 212 looks straight down at the existing soft soil material.

## Cost and evidence

Nine matched body poses used the live world factory, common HDR output
and High 4× MSAA at 960 × 720. A first draw and two warmups preceded six
completed frames per pose, fenced by a one-pixel read or queue completion.
Before the lunar correction, the mean of pose medians fell from 484.48
to 237.78 ms on WebGL2 and 538.80 to 244.79 ms on WebGPU. A new pair
against the same original for the revised Moon used wide, full and close
poses. Their mean fell from 585.05 to 291.78 ms on WebGL2 and 639.73
to 322.64 ms on WebGPU. Submission cost alone sometimes rose slightly.
These are isolated Chromium 160 SwiftShader measurements.
Full-flight and native device performance require separate measurements.

Local evidence under `artifacts/orbital-light/worlds/` includes
`receipts/matched.json`, `receipts/verification.json`, `matched-*`,
`{original,finished}-observatory-*`, `companions/`, `gallery-*`, `flight-*`,
`pan3-*`, `pan-final-*`, `base-terrain-*`, `terrain-final-*`,
`terrain-settled-*` and `stock-terrain/`. The lunar correction is in
`lunar-*` and `receipts/lunar-*`. Early fixture errors are in `early/`.
The fixed views use scripted cameras. The terrain comparisons run the
real tile writer inline. The flight fixture in `probes/` uses the Sol
ephemerides, the live viewport and a ship on a circular orbit.

## Saved Sandbox flights

On Boat `bx_3ajuh3jg`, the production menu on `dcbbe703` with the
starting-orbit changes launched Moon, Mars, Jupiter and Saturn on desktop
WebGPU and portrait WebGL2. Each flight had the requested primary and
target, a single HUD and a full tank. The selector also fit a 320 px
wide phone and 844 × 390 landscape. The `sandbox-desktop/` and
`sandbox-mobile/` stills show the initial, sometimes temporary view
before the camera revision.

`tests/e2e/sandbox-orbits.spec.ts` checks the Earth default, cancels a
Mars launch, starts Saturn with seed 42 and selects Titan. It saves
through Flights and closes the page. A fresh 390 × 844 touch context
receives the browser storage snapshot including IndexedDB. Loading the
Sandbox slot restores the Saturn orbit, Titan target, 18,000 kg of fuel
and normal flight controls. Chromium, Chrome and WebKit passed on both
production builds. Focused ESLint and Prettier passed. Initial receipts
are in `sandbox-checks/`. The revised opening camera run and exact
input hashes are in `sandbox-camera/`.
