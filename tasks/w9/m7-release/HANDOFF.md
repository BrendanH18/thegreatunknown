# W9 · Flight sound, photography and pilot controls

Private branch `feat/w9/m7-release` starts at
`a8f292ed23bba73a61055a9c9ce838753baadb15`. The task and M7 interfaces
were read at `6840e89b` before branching. The three source pins are

- `0952f07a5264667de099dddaf2d518ca787b5e1f` shapes new phrases by
  flight state and eases the previous harmony out over three seconds.
  Escape and landed passages leave space between quieter trios. Flight
  requires an explicit Resume after an interrupted audio clock, even
  when the clock restarts between two gate polls.
- `cba89697e40c2adb4dbe737923e16bce572d358d` adds inspection of the
  original PNG at 1:1, keyboard and touch scrolling, current backing
  dimensions in Settings and Photograph, and a download request notice.
  Settings respects the OS motion preference when a saved choice is
  missing. Gamepad shows the standard mapping and neutral state without
  driving flight. Closing Settings restores canvas focus after the modal
  releases it. No speech was added.
- `f6bfe1988dcf7701302eff21d5b87cb1c98f199f` adds two resonant hull
  modes excited by the existing seeded noise. Rising dynamic pressure
  above 8 kPa after a sample below 4 kPa gives one brief cockpit creak.
  These are artistic thresholds. A cooldown limits repetition. Pausing,
  leaving the cabin or unloading cancels the sound.

The combined `e16c427eb62e64e6c6598337a9a8f2eff207c67e` has the same
W9 source and tests. The local functional rehearsal below used
`16c6675384fd8ccccdeba59b46a4a4d3b148a44c` with the W9 delta from
`0952f07a` through `f6bfe198` applied. All project execution and native
evidence stayed on Boat `bx_b4q2mtk9` under `/home/user/w9-m7`.
The exact stop completed on 2026-12-16 at 18:59:04 UTC. Boat reported
the VM stopped and verified final snapshot generation 64,
`9cb152d6-ed68-4ff5-b10d-c9fe845e87a9`. No evidence transfer was made.

## Reproduction

Run from the integrated production root. Use a fresh evidence directory
for each attempt. The W9 branch alone predates the Observatory bindings.

```bash
export OUT="$HOME/w9-m7/rehearsal"
mkdir -p "$OUT"
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check src/audio/{ambience.ts,flightSound.ts,index.ts,probe.mjs,lifecycle.test.ts,flight.ts} src/core/settings.ts src/ui/{photo,settings}.{ts,css} src/flight/photos.ts tests/m7-pilot
sfw pnpm exec eslint --max-warnings 0 src/audio src/core/settings.ts src/ui/{photo,settings}.ts src/flight/photos.ts tests/m7-pilot
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec vitest run src/audio src/core/settings.test.ts src/core/input-pads.test.ts src/render/photograph.test.ts src/flight/actions.test.ts
sfw pnpm exec vite build
```

For the pre-GPU rehearsal only, these checks ran with local CPU outputs
copied into the temporary production build. No baked files were committed.
Build, install and verification receipts are under `cpu/`.

```bash
set -e
CPU="$HOME/w9-m7/cpu"
mkdir -p "$CPU"
for d in craft earth lens; do
  out=$d.bin
  if [ "$d" = earth ]; then out=earth-detail.bin; fi
  g++ -x c++ -std=c++17 -O2 -DCPU_ONLY tools/bake/$d/bake.cu -o "$CPU/$d"
  "$CPU/$d" "$CPU/$out"
  python3 tools/bake/$d/verify.py "$CPU/$out"
  cp "$CPU/$out" "dist/$out"
done
sfw pnpm exec playwright test -c tests/m7-pilot/playwright.config.ts --output="$OUT/results"
xvfb-run -a sfw pnpm exec playwright test -c tests/m6-sound/playwright.config.ts --project=chromium --output="$OUT/sound-results" tests/m6-sound/flight.pw.ts
sfw pnpm exec playwright test -c tests/m6-sound/playwright.config.ts --project=webkit --output="$OUT/webkit-results" tests/m6-sound/flight.pw.ts
sfw pnpm exec playwright test --workers=1 --project=chromium --project=webkit --output="$OUT/e2e-results" tests/e2e/shutter.spec.ts tests/e2e/flight-options.spec.ts tests/e2e/gamepad.spec.ts
OUT="$HOME/w9-m7/flex" node src/audio/probe.mjs
xvfb-run -a node tests/m4-audio/playback.mjs
```

## Results and evidence

The frozen lock, three TypeScript projects, scoped lint and format,
85 unit tests and production build passed. Vite reported the existing
large chunk warning. All three CPU outputs passed their verifiers.

All six production journeys passed in Chromium and WebKit. The
`rehearsal/browser` log records DPR 1, WebGL2, canvas dimensions, saved
preferences, audio states and measurements. The 20 original PNG files
in `rehearsal/results/` are indexed by `rehearsal/pilot-sha256.txt`.

- At 1024 × 640, high preset and 0.5 scale, use Enter on Enable sound,
  pause with Escape, then Flights → Observatory → Black hole. Escape
  restores the paused flight. Escape again resumes. See `before.png`,
  `observatory.png`, `after.png`. The real master measured zero through
  manual pause, the remote view and paused return. The resumed peaks
  were 0.004224 and 0.003609. A device restart by itself measured zero.
  Resume restored output and Mute closed the one device.
- At 1024 × 640, open Settings with comma. Select medium, step scale to
  1.05 and FOV to 52°, close, then Flights → Photograph → Capture →
  Actual size → Home → Download PNG. See `resolution.png`, `fit.png`,
  `original.png` and `clean.png`. The downloaded 1075 × 672 originals
  matched the preview SHA-256 in each engine, 368014 and 245141 bytes
  respectively. Resizing to 960 × 600 invalidated the prior preview and
  reported 1008 × 630 for the next photograph.
- At 390 × 844 with emulated touch and OS reduced motion, use Settings
  to override motion, select the colour-safe palette and turn off speech
  subtitles. Cancel then accept the F/V swap. Check Gamepad with the
  right trigger held, exit and release before applying thrust again.
  Telemetry showed 0%, 100%, then 0%. After reload, F switched to
  cockpit and the choices persisted. See `preferences.png`,
  `bindings.png` and `pad.png`.

The audio probes used the same W9 source over `28a97a204941fafd97605b2d61b324a62636d92a`.
Chromium 160, WebKit 27.2 and Firefox 162 passed. See `flex/probe`,
`flex/flight.wav`, `flex/spectrum.png` and `flex/return`. In Chromium the
isolated escape, orbit and approach RMS levels were 0.003239, 0.005762 and
0.006208. The 26-second stereo mix peaked at 0.18323 full scale. The
isolated creak peaked at 0.02941, occurred once and cancelled to zero
after exit. The physical vacuum chase and photo channels, muted signal
and paused passage also measured zero. The separate headed return-flight
test measured 0.03722 paid hull peak, 0.01227 atmosphere and zero for
unpowered vacuum, pause and held decision. All five contexts closed.

All three headed Chromium sound cases passed, including startup
cancellation, real tab focus loss and explicit restart. WebKit passed
the ordinary flight, survey, cockpit thrust, volume and mute journey.
Two Chromium-only cases skipped in the standalone WebKit run.
All 22 existing flight options, gamepad and shutter cases passed in
Chromium and WebKit, including stale previews, keyboard repeats, held
throttle and touch layouts from 320 × 568 through 1440 × 900. See
`rehearsal/e2e`. All 20 production PNG checksums were rechecked on Boat.

## First failures retained

- `first/pcm` recorded an approach RMS of 0.005556 below orbit. A
  1.5-second rise kept more of the approach in the measurement window.
  The first passing three-engine run is under `sound/`.
- `pilot1/ts-node` caught an incompatible promise result in W10's
  `tests/m7-flight/receipt.ts` on `28a97a20`. Reported to the lead and
  fixed upstream in `6a07dec7`. The integrated typecheck now passes.
- `pilot1/results/` and `pilot1/browser` preserve both engines losing
  canvas focus after a touch exit and the test's blocked blob fetch.
  The UI now focuses after close. The test hashes the original PNG at
  object URL publication, checks that URL against the displayed image
  and compares the saved file without weakening the production CSP.
- `pilot2/browser` records a busy preview port while the first run's
  nested package runner was still listening. The installed local Vite
  child now shares Playwright's process group. The same four UI cases
  passed in `pilot3/` and the listener closed on teardown.
- `rehearsal/sound` retains the first combined M6 run. It used the
  Chromium command above without the project filter. After the four
  applicable cases passed, MiniBrowser crashed in `browser.newContext`
  under Xvfb before a Chromium-only case could skip. No page had loaded
  for that case. Running WebKit separately without Xvfb completed with
  one pass and two intended skips, logged in `rehearsal/webkit`. The
  underlying browser crash is unexplained.

## Limits

Linux software WebGL2 and emulated touch and gamepad input cover
functionality. No physical controller, Apple hardware, WebGPU, GPU-baked
release data, hosted preview, human listening or independent visual
approval was assessed here. The device interruption is a real context
suspend and resume issued by the test. The 1:1 mode uses one CSS pixel
per source pixel. A browser download request cannot guarantee the OS
saved a particular file. No automatic upload or external service is used.
