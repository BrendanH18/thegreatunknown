# M6 flight sound

Private branch `feat/w9/m6-release` starts at `4cc0372a387503c111174bea3b03befe1a33c7eb`.
The first usable source was `acfbc271`. The last production change was
`9c68882a` and the focused tests are complete at `8d9cb862`.
The composed game at `61880f05a64c9c86c97e3b3756b779d8fa9dc24e` has the
same three production files. Use the complete `tests/m6-sound` directory
from this branch with that game.

## Player behavior

- Every ordinary journey, including `?sound=choice`, gives each candidate
  a ticket before opening the scene. The active canvas adopts it only
  after activation. Prewarm and ordinary flight gestures cannot unlock
  sound. The journey owns one gate and disposes it on exit.
- Restored the compact deck controls from the earlier W9 implementation
  at `134130de`. Kept the existing narrow speaker disclosure and matched
  press and release handling. On pause the choice shares the scrollable
  deck with credits. No camera strip, assets, save changes or new hooks.
- Reused the existing accepted scan cue, scan ambience, discovery chime,
  collection confirmation and rejection cue. The chime follows the
  committed discovery. Collection uses the existing short confirmation.
  No translation matching or second reward calculation. No changes to
  the engine, atmospheric, music or Earth Return mixers.

## Evidence

All execution used `bx_b4q2mtk9`. Paths below are relative to
`/home/user/m6-w9` on that Boat. Checks used the installed locked tools.

- `8d9cb862/final` passed the frozen install, all TypeScript targets, scoped
  ESLint and Prettier, 62 tests across 12 files and the production build.
  Vite reported the existing chunk size warning. The corresponding checks
  also passed on the composed game under `61880f05/{initial,checks1}`.
- `61880f05/initial` has four Chromium passes with tests through
  `39b3dbca`. `61880f05/exchange1` has three more with `8d9cb862`.
  `61880f05/webkit1` has five WebKit passes. Two Chromium protocol tests
  were skipped on WebKit. The test source is preserved in
  `61880f05/tests-8d9cb862`.
- On ordinary Sol, a scripted click, Fly silent, view and pause opened
  zero devices. A trusted tap opened one. The analyser measures the
  master in parallel with the actual destination. Chromium orbit, paid
  cockpit thrust and pause had peaks 0.00242, 0.06368 and 0. WebKit had
  0.00186, 0.05822 and 0. Volume zero closed the device. Raising the
  slider stayed silent until the next explicit Enable. Mute closed it.
- A rejected collection reported invalid. Starting and cancelling a scan
  left zero discoveries. Finishing the next scan logged one Earth
  discovery, collection reported +2 resources and confirm, then a repeat
  reported already sampled and invalid. The log and backtick audio stats
  were read directly during play.
- One running context and the same sound control survived four actual
  canvas replacements. Sandbox seed 0 began with 18,000 kg, cancelling
  the binary quote kept the old canvas and produced digital zero while
  paused, the confirmed jump left 17,833 kg, service restored 18,000 kg
  and Load returned to the saved flight. There was a nonzero signal
  after each exchange. Earth Return closed the orbit context, opened
  silent and required its own Enable. Dedicated sound check, graphics
  and self-test entries had no flight gate.
- `61880f05/native-tab2` launched Chromium 160 under Xvfb with a direct
  debugging pipe, ANGLE SwiftShader and WebGL2. Trusted visibility changes
  showed hidden and unfocused with the device closed, then visible and
  focused with it still closed. Resume opened a second device and Mute
  closed it. The separate cancelled startup test delayed an actual
  resume promise, cancelled it, then settled it without creating a graph.
- `b43ce369/preflight` includes the existing offline mixer probe on
  Chromium, WebKit and Firefox and the M4 playback probe using synthetic
  published readings. The M4 probe measured 0 unpaid vacuum, 0.03612 paid
  hull, 0 pause, 0.01192 atmosphere and 0 held decision. The physical
  vacuum check excludes the separately opt-in score and UI.

## Touch checks and first failures

- The original unchanged pause rotation test stopped at scroll offset
  76 on `acfbc271`. The sound status passed that swipe through to the
  canvas. `f4f42adb` fixed the row and passed eight pause checks.
  The lead then observed offset 96 on `b43ce369`. Six ordinary repeats
  passed, but a fixed start at 96 reproduced the failure. The gap
  between y132 and y140 hit the canvas with touch action disabled.
  `9c68882a` lets the paused scroll container receive gaps with credits
  expanded. Both offsets now return to zero. See `probes/offset-*.log`,
  `acfbc271/pause`, `b43ce369/scrollfix` and the new deterministic drag test.
- With W2's compact target fix in `61880f05`, the unchanged compact
  cases at lines 103 and 108 and pause rotation at line 34 passed in
  both browsers, six checks in `61880f05/compact-pause`. The real Orbit
  test armed a 24 m/s burn and opened the lesson while guidance owned
  the plan. The speaker and Abort had separate 44 px or larger targets
  at 320×430, 360×400, 387×479 and 480×320. Only the deliberate Abort
  ended guidance. The open 390×844 deck retained its full canvas height.
- The first test draft needed a button type annotation and Prettier
  wrapping. Playwright also kept the background tab visible even while
  it lost focus. The tracked test separates real blur from an injected
  visibility event. The independent direct Chromium run above verified
  both real visibility changes. The first direct launch did not reach
  flight until the software renderer was selected explicitly.

## Reproduction

Run from `~/tgu` in the assigned sandbox. Set `dir` to a fresh evidence
directory for each run. The first two Chromium commands below used
separate directories. The WebKit command covered all three test files.

```sh
sfw pnpm install --frozen-lockfile
pnpm run typecheck
sfw pnpm exec eslint --max-warnings 0 src/audio/flightSound.ts src/flight/journey.ts tests/m6-sound
sfw pnpm exec prettier --check src/audio/flightSound.ts src/audio/flightSound.css src/flight/journey.ts tests/m6-sound
sfw pnpm exec vitest run src/audio src/flight/actions.test.ts
sfw pnpm exec vite build
xvfb-run -a sfw pnpm exec playwright test -c tests/m6-sound/playwright.config.ts --output="$dir/results" --project=chromium tests/m6-sound/guidance.pw.ts tests/m6-sound/flight.pw.ts
xvfb-run -a sfw pnpm exec playwright test -c tests/m6-sound/playwright.config.ts --output="$dir/results" --project=chromium tests/m6-sound/journey.pw.ts
xvfb-run -a sfw pnpm exec playwright test -c tests/m6-sound/playwright.config.ts --output="$dir/results" --project=webkit tests/m6-sound/flight.pw.ts tests/m6-sound/guidance.pw.ts tests/m6-sound/journey.pw.ts
PAUSE_CAPTURE="$dir" sfw pnpm exec playwright test --workers=1 --project=chromium --project=webkit --output="$dir/results" tests/e2e/pause-credits.spec.ts
PAUSE_CAPTURE="$dir" sfw pnpm exec playwright test --workers=1 --project=chromium --project=webkit --output="$dir/results" tests/e2e/compact-flight.spec.ts:103 tests/e2e/compact-flight.spec.ts:108 tests/e2e/pause-credits.spec.ts:34
xvfb-run -a node --input-type=module < "$HOME/m6-w9/61880f05/native-tab2/native.mjs"
xvfb-run -a node tests/m4-audio/playback.mjs
node src/audio/probe.mjs
```

## Review packet and limits

Six native Chromium PNGs (899,214 bytes) and verified checksums remain
at `61880f05/initial/native/` and `61880f05/initial/native.sha256`.
The phone shots show first arrival, armed guidance and paused cockpit.
The others show 320×430 expanded and 480×320 armed and expanded.
These are touch emulations at device pixel ratio 1, default high preset,
scale 0.5, standard palette, on Boat software graphics. The direct tab
probe reported WebGL2. The individual screenshots did not record a
backend tag. Jump and Earth Return frames are in `exchange1/results`.
Pi load rose above four before the approved transfer. No files moved.
The lead released the packet requirement and will use W2 and hosted
captures for visual review. No local visual sign-off, physical speaker
listening, native Apple run, full release suite, public host or
independent review was performed here.
