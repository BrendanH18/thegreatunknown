# M7 W5 · Remote worlds

Private source `dd09f866513d35d816b63485fc0900b017bc5dc6` on
`a8f292ed23bba73a61055a9c9ce838753baadb15`. W1, W10 and the lead received
the first implementation at `3010cb2bf77b2471a587960a2d8060423eec3155`.
The final flight rehearsal used `16c6675384fd8ccccdeba59b46a4a4d3b148a44c`
with the three W5 runtime files and one test file from the private source.
The build label reports the integration base. The runtime files compare
cleanly against the private source and the test blob matches.

## Pilot route

Pause at Earth, open Flights → Observatory, then select the named target.
Try Pause motion, Zoom in twice, arrows, Reset view and Play motion where
available. Escape returns to the previous flight. No saves, journeys,
arrival rights, physical models or discovery awards are changed.

- **Eyeball world** uses the generated Sandbox 0 synchronous ocean. Its
  273.15 K isotherm comes from the survey's energy balance. The guided
  camera follows rotation and sweeps in phase as model time advances at
  3,600×. Broken ice varies the visible fraction within 0.045 of the
  computed melt cosine. The diagnostic mask retains the original boundary.
- **Ringed world** uses the Sandbox 1 rocky source at 1,200× with a proposed
  silicate ring from 12,694 to 26,062 km from centre. The outer edge lies
  at 90% of the fluid Roche distance. The viewing angle, grain reflectance
  and filtered optical depth distinguish the bands. The planet blocks
  starlight with a finite stellar penumbra and pixel filter. The dark
  umbra is intentional. The reverse shadow uses the same ring density.
- **Rogue planet** uses a Sandbox 0 detached analogue fixed at J2000.
  Simulated altimetry shows illustrative relative relief. Visible light
  removes the scan entirely. The 34 K object obscures the sampled star
  field and has zero direct visible emission. No inherited planetary spin.

The owner checks current selection. The instrument verifies the record
and resolves the existing survey independently. All geometry, seeded
relief, spectral bands and catalogue projection use existing project code.
The surface pass uses display gains of 10, 24 and 2.5 respectively, with
ACES exposure 0.75 for reflected views and 1 for the rogue. These are
illustrative exposures. The star field is exposed separately. No new
payloads, external sources or package changes.

## Verification on bx_6j8bdc23

The frozen install in `~/tgu` found the pinned dependency tree up to date.
All three TypeScript projects, scoped ESLint and Prettier, nine focused
tests and the production build passed. Tests include exact survey lookup,
replacing a selection during sampling, repeated draws, renderer failure
and restoration, and one-time release of the meshes on abort.

```sh
sfw pnpm install --frozen-lockfile
files="src/observatory/worlds.ts src/planet/anomaly.ts shaders/planet/anomaly.ts tests/m7-worlds"
sfw pnpm exec prettier --check $files
sfw pnpm exec eslint $files --max-warnings 0
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec vitest run tests/m7-worlds src/planet/anomaly.test.ts
sfw pnpm exec vite build
```

The lazy worlds chunk was 10,560 bytes (4.98 kB gzip). Vite warned about
large shared chunks. Local rehearsal used verified CPU outputs only.
For each of craft, lens and earth, compile the integration source with
`g++ -x c++ -DCPU_ONLY -O2 tools/bake/$i/bake.cu -o ~/m7w5/cpu/$i`,
run `~/m7w5/cpu/$i ~/m7w5/cpu/$i.bin` and check with
`python3 tools/bake/$i/verify.py ~/m7w5/cpu/$i.bin`. Place the resulting
files in the local dist directory as craft.bin, lens.bin and earth-detail.bin.

## Flight evidence

Preserved in `/home/user/m7w5` on the W5 disk. Each final run has the
unscaled PNG sequence, receipt and its local probe. Copy that run's
live.mjs into the Boat checkout as w5-live.mjs. From that directory run
`sfw pnpm exec node w5-live.mjs "$OUT" gpu 1280 800 reduce` with a fresh
output directory. Use `gl 390 844 reduce` for touch portrait and
`gl 844 390 reduce` for landscape. The probe uses Vite preview on loopback
and Playwright Chromium 160.0.8195.19, DPR 1 and software graphics.

- `refined/` holds 1280 × 800 High WebGPU. `refinedphone/` and
  `landscape/` hold 390 × 844 and 844 × 390 touch Low WebGL2 runs with
  Reduce motion selected in Settings. All three passed rapid retargeting,
  the three views, playback, pause, aim,
  zoom, reset, the visible-light comparison, reopening the ocean and
  returning to the same paused Earth flight with 18,000 kg, then resuming.
- `compare.py` measures mean absolute RGB differences around the subject.
  On desktop, motion changed the ocean by 23.87 and the ring by 4.93
  on the 0–255 scale. Switching the rogue channel changed it by 48.81.
  Portrait differences were 14.78, 1.02 and 40.36. Landscape differences
  were 15.36, 3.01 and 41.55. In all runs reset
  reproduced the paused crops exactly and the optical rogue centre was black.
- `refined/contrast.log` records the revised ring separation. Along the
  illuminated major axis from 248 to 314 px, intensity standard deviation
  rose from 0.3 to 10.9. The broad divisions remain dark. The planet's
  shadow now runs obliquely across the outer rings.

## First findings and limits

The first Prettier run flagged two files (`fmt1.log`). Formatting was
corrected. On `7086fd59` plus the first W5 source, `first/` and
`compact1/` passed. The single approved 144,175-byte derived sheet,
`artifacts/w5/m7-release/review.jpg` in the main Pi checkout, shows that
earlier version. It exposed a smooth warm ice edge and nearly horizontal
ring shadow. The revisions above address both. Final native captures stay
on Boat. Their pixel and route checks supplement the initial visual review.
The lead should inspect the revised pictures in the integrated preview.

On `28a97a20` the shared receipt had a type error (`initialtests/`), reported
to W10. The incomplete build also returned a 404 for craft.bin
(`integrated1/`, confirmed in `bounded/`). The type error cleared on
`16c66753` and local CPU assets resolved the missing file. WebGL2 logged
adapter and software driver performance warnings. No native GPU timing,
Apple device results, paid render verification or milestone sign-off
is claimed here.
