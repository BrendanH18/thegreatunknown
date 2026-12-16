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
