# M8 W1 · Production flight in the device test

The private branch `feat/w1/m8-release` starts at
`725f63f7c3dafdaba8b2f49cf81f1b0409d6786c`. The first usable binding was
`cdf7f30af47e67142acfed8d402eea4ebc7029d8`. The source under test is
`52338a9a6eb73315a7c5c178686083ca71f63c98`. Build the combined release
with W2's timer, W5's replay and terrain counters, and W8's v2 diagnostics.
The lead also assigned W1 the ship reference in play, the image decoder and
worker transfer reporting, and the obsolete standby regression.

## What runs

- The ordinary game retains its own voyage, archive, controls and launch
  path. Only `/?selftest` opens the lab. Its opening and each pass have a
  fresh seed 1 Sandbox at Sol. They share the real flight view, catalogue,
  stellar field, Earth decoder, ship, physics, camera, instruments and
  rendering with ordinary play. There is no Passage into the archive.
  Scripts ignore physical input. Manual flight keeps touch and keyboard.
- The opening is controllable before `flight-ready`. The checklist loads
  afterwards. Startup counts the document and page resources plus the
  decoder's map transfers, using the worker time origin. An 8192 promotion
  that starts before reveal counts even if it finishes later. Missing
  counters, incomplete loads, cached transfers or an interrupted navigation
  cannot prove cold delivery. The optional wait for worker counters is
  bounded at 2.5 s and does not change the mark.
- W8 calls end before calibration. End also cancels pending preparation.
  The next scene waits for graphics retirement. The lab disposes the
  view, timers, terrain, workers, decoder and voyage while leaving the
  checklist in place.
- High and heap require 2560×1440. Low requires 1920×1080. Scripted scale
  is 1. The first measured draw after 900 ticks must have the sky, baked
  craft and Earth detail, the correct map resolution and a live renderer.
  The 60 s route coasts for 20 s, scans Earth, pans out and back, uses the
  cockpit at 40 s and returns to chase at 50 s. Heap runs ten laps without
  replacing the flight or clearing caches. Dropped ticks invalidate the
  script and the failing callback remains visible.
- Simulation cost covers all ticks. Submission CPU covers the renderer
  draw. Synchronous work includes the rest of the callback up to sample
  publication. GPU reads retain their original frame IDs. Drain callbacks
  submit no draws. Missing timings use −1. Disjoint status is explicit.
- Terrain runs W5's controlled lunar camera at 2560×1440 from measured
  frame zero, holding the Earth flight at epoch zero. The HUD labels that
  distinction. The actual submitted cover supplies the globe baseline,
  direction and depth. This route does not simulate a lunar landing.

## Reproduction

On Boat `bx_5zmzfgae` the checkout is `/home/user/tgu`. Logs, first failures,
original screenshots and local exports stay under `/home/user/m8-w1` on
that VM. The frozen install on the base reported pnpm 10.34.5, already up
to date. There were no package changes, firewall blocks or additional
registries. Servers used loopback only. Use fresh output paths.

```sh
sfw pnpm install --frozen-lockfile
files=(src/flight/{boot,device,deviceScene,device.test,play,view,viewQuality,deviceNavigation}.ts tests/e2e/flight.spec.ts tests/perf/flight-bridge.test.ts src/core/images/{decoder,decode.worker}.ts tests/m8-device)
sfw pnpm exec eslint --max-warnings 0 "${files[@]}"
sfw pnpm exec prettier --check "${files[@]}"
sfw pnpm exec vitest run src/flight src/core/images tests/perf
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec vite build
OUT="$HOME/m8-w1/lab3" sfw pnpm exec playwright test --config=tests/m8-device/playwright.config.ts
sfw pnpm exec playwright test tests/e2e/flight.spec.ts tests/e2e/native.spec.ts tests/e2e/device.spec.ts --project=chromium --project=webkit --workers=1 --output=/home/user/m8-w1/browser3
OUT="$HOME/m8-w1/lab4" sfw pnpm exec playwright test --config=tests/m8-device/playwright.config.ts --project=phone
```

## Revisions and evidence

- The first combined check at `190c4579627243a4532e8f5fb5a40f533b0efa13`
  caught readonly sample assignments. See `first.log`. W1 fixed these
  before `180c9fabdea8d0e24a69b6f1abe10378a0c67822`, which passed strict
  checks, build and all five Chromium flight and startup checks in 50.8 s.
  A separate node type error in W2's probe at
  `36c1e854f97a3f43213718e26df696e2ad4e278d` is recorded in `worker.log`.
  W2 corrected it in the combined branch.
- `8c7e76f96010542bc1f60a8b1f512e7fe0c976f2` combined `5e4f0763` with W1
  through `307c9924`. Both production journeys passed in 72.8 s in
  `lab1.log`. The desktop observer saw 7,152 stars submitted before ready.
  The 390×844 touch journey exercised thrust, fuel use, cockpit, scan,
  map, settings, pause, resume and confirmation. Storage access was trapped.
- At `3361b98db21a1680007d7262ab1f4e96a1459d65` the added open-ended
  desktop inspection timed out at 45 s with 210,665,475 map bytes written
  and uploads still active. The phone attempt stopped on an invalid frame
  or gap. Preserve both screenshots and error contexts in `lab2/lab`.
  Only the separate manual inspection's wait for full Earth was increased.
  The 15 s warm-up and interruption limits did not change.
- Local composition `c9766d8ec3556c1d6603b932ee469c3f6f87b54b` is
  `3e52bdc0ecc7ee842255718d4a9be578b4b3c68c` plus the W1 change after
  `8afa67ee` through `08fd659f7a09cbb97f14c3740c95d6e53386637b`.
  The stable patch ID is
  `cae6488c7e822e8adfe334eb038fa37f73d488cb`. Scoped ESLint and Prettier
  passed in 1.5 and 1.0 s. All 165 tests in 18 files passed in 4.35 s,
  including the 36,900-tick real simulation on a test clock. See
  `checks3.log`, `unit3.log` and `lab3-build.log`. All strict type checks
  passed in 10.2, 1.0 and 9.6 s. Vite built in 2.0 s including command startup, with a warning
  for chunks above 500 kB.
- On that composition the desktop subscriber in `lab3/lab` passed in
  2.3 minutes. The test replaces only the lazy checklist, leaving live
  callbacks, device preparation and real renders intact. The 1280×800
  opening in Chromium 160.0.8195.19 on SwiftShader WebGPU submitted 7,152
  stars at 1,078.06 ms, then became controllable at 1,130.26 ms. Page and
  decoder reported 3,519,233 bytes. The separate open-ended inspection
  reached full Earth, detail 1 and baked craft at 223 draws. See `warm.txt`
  and `warm.png`. Frame zero's delayed GPU result appeared once in each
  of the four scripted probes. High, Low and heap lost 2.717, 1.617 and
  2.667 s of ticks respectively during warm-up. Those attempts are invalid.
  The terrain probe stopped after four real baseline submissions. It
  verifies the binding, leaving the full crossing trace to W5.
- The phone run in `lab3` stopped on another invalid frame. W8's separate
  observer found identical initial animation timestamps during a failing
  Chromium launch. W1 aligned manual activation with a refresh after hidden
  preparation. The first submission still has frame number zero. No
  intervals are discarded, synthesized or adjusted.
- The same composition passed 32/32 Chromium and WebKit tests in
  99.2 s. See `browser3.log` and `browser3` for recovery, archive isolation,
  startup download and validation, interrupted loads, and W8 checklist,
  calibration and interruption fixtures.
- `d0953e5913344496d5eb6a9d363da1fbf3c6ac13` adds `52338a9a` to the
  previous local composition. Scoped lint and format passed in 1.2
  and 0.8 s. The three strict checks passed in 9.2, 1.0 and 9.2 s.
  The production build passed in 1.5 s with the same chunk warning.
  See `checks4.log`, `lab4-build.log`, `lab4.log` and `lab4/lab`. The full
  390×844 touch journey passed in 37.5 s, including local export and final
  retirement. The report has 153 real callbacks over 24.316 s. Calibration
  was unavailable on that run. The test selected Boat, Linux, Chromium
  and left normal power unconfirmed. Its automated confirmation exercises
  the UI and does not attest to a physical device or human review.
- The lead's pushed composition
  `622d15557721913c04584e4519c484633b4f9007` has identical W1 source
  and tests. The focused 165 tests passed again in 4.07 s, Vite built
  in 1.56 s and the phone command above using `OUT="$HOME/m8-w1/lab5"`
  passed in 40.8 s. See `unit5.log`, `lab5-build.log`, `lab5.log` and
  `lab5/lab/*phone/{manual-chase.png,manual-cockpit.png,touch.json,flight-native-1.json}`.
  Unloaded calibration measured 301 intervals over 5,016.47 ms. The
  WebGL2 flight recorded 144 frames in 23.699 s and a 583.31 ms longest
  interval. Both workers and the HUD retired. No storage or external
  traffic was observed.

## Limits

The browser runs use Linux software rendering and loopback. The measured
frame gaps and dropped ticks are real. A completed manual checklist only
establishes the tested interactions and local report path. Native High,
Low, ten-minute heap stability, hardware timing, full terrain coverage,
uncached owner delivery and physical iPhone or iPad use remain unverified
by W1. Keep these gates open for the corresponding evidence.
