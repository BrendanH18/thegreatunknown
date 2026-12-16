# M4 flight lifetime

Production source `50aa5e3bacc856e6c66054a945cf0eeeb336d98a` on foundation
`10f2deb1caaed0ec067d9010688fb12f6063972c`. The game shares a map decoder
and charges replacement views to the journey budget. Hidden first-orbit
uploads use the I207 transfer allowance. A paused crossing gets one draw
when an unseen Earth preview reaches five seconds. The draw checks the
camera again before eviction. WebGPU teardown retains its owner until the
queue retires or a terminal pagehide destroys the device. Calibration
stays outside the journey. No change to orbit capture, withdrawal, terrain
payloads or Earth loan signatures.

## Focused checks

Clean detached source on Boat `bx_5zmzfgae`. The following passed, with
261 tests in 34 files. Vite warned about large chunks.

```sh
sfw pnpm install --frozen-lockfile
pnpm run typecheck
files=$(git diff --name-only 10f2deb1 HEAD -- '*.ts')
sfw pnpm exec eslint $files --max-warnings 0
sfw pnpm exec prettier --check $files
sfw pnpm exec vitest run src/flight src/render --maxWorkers=1
sfw pnpm exec vite build
```

Boat evidence in `~/captures/m4-flight-50aa5e3b/` includes `checks.log`
with commands, exit codes, measurements and the browser scripts and PNGs
in each case directory. Run from the built checkout using
`node artifacts/m4/desktop1.mjs "$out" desktop` with a fresh output folder,
or substitute the matching script and use `mobile` for `mobile1`. The
scripts start a loopback preview and close it after each run.

Chromium 160 software WebGL2, Low at half scale. Both desktop 960×600 and
touch 390×844 exercised pause and withdrawal of the return offer, cockpit,
orbit planner, save and reload through Flights, photo download and 1×
resume. A new canvas replaced the old one. Both settled with one device,
zero retiring, 18,000 kg displayed and no tick change through pause.

- Desktop coasted at 1000× before saving at 21075756.433 s from J2000.
  Reload facing away reduced three preview layers and 4,194,307 bytes to
  zero. Draws went from 12 to 13 and stayed at 13 as skips rose to 444.
- Mobile faced Earth. The preview refined to compact detail with
  67,108,867 resident bytes and zero reserved. Draws settled at 84.
  PNG downloads were 480×300 and 195×422 respectively.

Chromium software WebGPU `gpu1` forced GPU process loss, reached Retry,
reopened one canvas and one device, prepared, cancelled and transferred
into the opening display. A fresh `gpu2` run waited for publication after
transfer. The old canvas and offer were gone. The new Earth view reached
`ready` at 399.7 km AGL with 18,000 kg and enabled controls including
Begin return. Descent and landing were outside this check.

I207 uses a timer during initial preparation. Charges are per transfer
opportunity. Two wakes can fall in one browser frame. This work makes no
physical frame cap or hardware timing claim. Integrated gates and
independent review remain with the release lead.

## R1 · Terrain in ordinary flight

W1 source `f2faea5464a964341c32e719de8a060101bbf4cf` from `1efbc024`
requires W5's flight terrain module. The active game loads it on approach
to a supported non-Earth primary within two radii. The adopted, promoted
view owns one two-lane queue across visits. The viewport releases the old
terrain before selecting its successor and disposes before the queue.
The chase eye can rise above relief without moving the simulated ship.
Hidden candidates and Earth opening do not wait for terrain.

Clean detached Boat integration `bc24aee91f80e7a54dbe6ce64ee45c38bbe6b3bd`
combined W1 with W5 `54c9df7971a62fef02d2947c40b15624d94a5315` and W4
`84560d92cc9abf914c36b22c0107ef40c9f5cb56`. All checks below passed.
The first Vitest run covered 522 tests in 59 files including eight physics
terrain cases. The separate W5 run covered nine tests at the actual path,
including all six solid kinds. Vite warned about chunk size.

```sh
sfw pnpm install --frozen-lockfile
pnpm run typecheck
sfw pnpm exec vite build
files=$(git diff --name-only 1efbc024 f2faea54 -- '*.ts')
sfw pnpm exec prettier --check $files
sfw pnpm exec eslint $files --max-warnings 0
sfw pnpm exec vitest run src/render src/flight src/physics src/planet/ground src/planet/flightTerrain.test.ts --maxWorkers=1
sfw pnpm exec vitest run tests/m4-worlds/flightTerrain.test.ts --maxWorkers=1
```

The built gameplay captures used `619f1d4768c06e630fb62401a16bd0d0f7929416`
(W1 `8441f9d5`, W5 `258fe2f8`, W4 `13ceddd4`) before W4's later orbital
relief search and W1's tests and formatting. Open Flights, New & saved
flights, New flight, seed 1, The Great Unknown. At 400 km above the
daylit ocean of `gen/1/10,-1,1/0/start/p0`, seed 4288394966, both Chromium
software runs recorded 78 jobs, 60 active tiles, zero admission denials,
failed tiles and upload misses. Desktop WebGPU 1024×660 drew 24 chase
and 21 cockpit tiles. Touch WebGL2 390×844 drew 14 and 15 respectively,
with 15,773,972 geometry bytes. Save, reload and pause preserved 18,000 kg.
New Sol returned to one device, no retiring devices and no terrain workers.

Inspected original chase and Sol captures at both sizes and the phone
cockpit. The ocean coast looks angular at this height. The forward cockpit
shows mostly sky with the limb below the instruments. No Moon flight,
physical device performance or touchdown claim. Earlier W5 geometry
exceeded the Low ticket by 65,044 bytes and timed out without starting
workers. The revised 144-split cover passed with unchanged tickets.

Pi packet `artifacts/w1/m4-terrain/8441f9d5/` includes screenshots, readings,
drivers and checks.log. From the built tree run each driver as
`node artifacts/m4/mobile.mjs "$out" mobile` or
`node artifacts/m4/desktop.mjs "$out" desktop` with separate fresh output
directories. Boat `~/captures/m4-terrain/` retains the original compact
miss under `25b987ff/terrain2`, both corrected runs under `8441f9d5`,
the earlier formatting failure under `c02cf88c` and final focused results
under `f2faea54/checks.log`.
