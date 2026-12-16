# W7 · M8 compact flight and lesson consent

The card and interface came from `56ff043e`. Private `feat/w7/m8-release`
starts at `725f63f7c3dafdaba8b2f49cf81f1b0409d6786c`. The last W7 game
change is `aeb5c58e471ee3c89a415576ab36623f2a7acb3e`. The readout and
destination tests are final at `e9095eb2824d7e9eb9216d5f8c2b6d8dfe4cef1c`.

## What to try

Open ordinary Sol flight in a short landscape viewport. Leave the offer
up and scan Earth. Start and Skip stay available while the flight log
uses the invitation space. The complete invitation stays in the status
region. The Cancel button shows the action and percentage. The accessible
log keeps the full reminder. Collect, switch to the cockpit, hold Space,
release it, enable sound, choose the accessible palette and open credits
on pause. The cockpit invitation widens on pause to keep the controls
clear. Short flight drops redundant icons beside labels and keeps the
contrast outlines, warning surfaces, touch boxes and numerical precision.

On a fresh flight start the lesson, collect the sample and open Orbit.
Enter 10 m/s prograde, add the burn and compare Ap. Before execution the
lesson explains that the guided Moon course needs a fresh flight. The
480×320 capture shows 6771.01 and 6806.42 km, the warning, Return to
flight and Execute next burn. Declining leaves 18000 kg and no guidance.
Flight ownership, the armed witness, W9 input and sound, the camera and
the photo renderer have no W7 changes.

## Measurement

All runs used `bx_9z8rkn32`, checkout `~/tgu`. Logs and unscaled originals
are in `/home/user/m8-w7` there. The lead cleared one serial transfer of
`compact/` to `/home/pi/code/thegreatunknown/artifacts/w7/m8-release/compact`
after a quiet minute. These 17 PNGs total 1,371,952 bytes and come from
`short-2/` at `c2415d62`. I inspected the live frames at original size.
The chase ship, reticle and physical cockpit readout are clear. Expanded
credits use the existing scrollable paused layout. Sound options, pause
and Orbit are separate captures outside the normal flight budget.

The production entry uses a fresh profile. For paired frames only, the
existing lunar replay controls rAF timestamps. The mask hides the 3D
canvas and clears the page background. Every nonzero alpha pixel counts,
including sound outside the HUD root. Each JSON records matching ticks,
viewport, preset, palette, input, camera, sound and full integer counts.
The gate compares 100 × occupied against 15 × area before rounding.
Compact cases use touch plus Space for closed-drawer thrust. The desktop
uses pointer and keyboard. The natural-speed readout suite is separate.

## First failures and follow-up

- `base-hud.log`, `base-hud/` and `base-source/` retain the preliminary
  two-size probe on the starting build (64.961 s). Scanning covered
  25,824 of 153,600 pixels at 480×320 and 27,971 of 181,760 at 568×320.
  These samples differ from the historical M6 frames. The initial fix
  at `0a2864ca` left only five pixels of headroom at full power on the
  smaller screen. The final pass trims spacing around the fuel and scan
  readouts without altering the label text.
- `static-1.log` caught wrapping. `short-1/` and `short-1.log` on
  `37ba24c0` (147.229 s) show the blocked Start corner with expanded
  credits and a test edit before forecast readiness. The paused width
  fix and explicit editor stage waits passed both checks in `short-2.log`
  (101.978 s including Vite build). The lead found undeclared browser
  globals in the destination test at `c2415d62`, fixed in `4e1f642e`.
- The initial longer screenshot deadline in `destinations.log` was
  superseded. The destination test now defers only the next frame
  callbacks around the same-frame keyboard sequences and restores them
  in a finally block. Browser timers and screenshot deadlines stay native.
  A failed diagnostic screenshot cannot replace the original exception.
  Both modes and native dismissal passed at `c2415d62` in 102.320 s
  (`dest-native.log`).
- `readout/` and `readout.log` on `4e1f642e` (233.057 s) retain the first
  desktop failure. Cancellation was observed at 15%, then the second scan
  finished between runner queries for the label and progress bar. Phone
  and landscape passed. The revised in-page observer takes the percentage,
  visible bar width, full message and styles together, requests real
  pointer input and saves its evidence even if the runner times out.
- The lead's unchanged compact-flight test on `622d1555` reported an
  overlap at widths 480, 530 and 568. The clipped 1×1 status region sat
  inside Start during feedback. I stopped my superseded HUD run after
  the 50.857 s build (`release-build.log`, `release-short/`) and anchored
  the status in the gap above the buttons. On `aeb5c58e` all eight
  compact-flight tests passed unchanged in Chromium and WebKit
  (`compact-2.log`, 51.862 s). Both 480×320 production tests passed again
  (`short-final.log`, 106.931 s). Of the 17 images, 15 were byte-identical
  to the reviewed packet. The powered pair differed but the HUD still
  occupied 22,407 pixels.

## Reproduce

From the repository root on Boat, use a fresh output directory. The
frozen install at the starting revision took 1.996 s (`install.log`).
At `e9095eb2` the scoped checks and 36 tests passed in 9.194 s
(`static-final.log`), followed by strict browser, worker and Node types
and production build in 32.308 s (`build-2.log`). Vite warned about the
existing render chunk above 500 kB. No dependencies changed.

```sh
out=$HOME/m8-w7-replay
mkdir -p "$out"
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check src/ui/flightSpace.css src/ui/lesson.ts tests/m8-hud tests/m6-destinations tests/m6-readout
sfw pnpm exec eslint --max-warnings 0 src/ui/lesson.ts tests/m8-hud tests/m6-destinations tests/m6-readout
sfw pnpm exec vitest run tests/m6-readout tests/m6-destinations src/ui/readings.test.ts src/game/tutorial.test.ts src/game/survey.test.ts src/ui/orbitPlan.test.ts --maxWorkers=1
sfw pnpm run build
sfw pnpm exec playwright test -c tests/m6-readout/playwright.config.ts --output "$out/readout-2"
OUT="$out/dest-2" node tests/m6-destinations/journey.mjs
```

All three readout runs passed in 316.107 s (`readout-2.log`), including
the DPR 2 portrait phone with reduced motion and the 568×320 journal
alias “Vesper North Observation Station”. The destination checks passed in
109.690 s (`dest-2.log`) with all 13 PNGs, two receipts without page errors
and both exported saves. Unknown had three resources and Sandbox had two.
The desktop record shows pointer down and up on Cancel at 19%, then down
on Cancel at 16% and up on Collect. The live evidence is `cancel.json`,
`progress.json` and `presses.json`. On slow software rendering the text
sampled after the asynchronous desktop scanning PNG already said Collect.
Use the paired HUD frames for stationary visual comparison.

At `aeb5c58e` I ran the following unchanged regression and repeated the
scoped checks, 36 tests, strict types and build above (`fix-static.log`
8.391 s, `fix-build.log` 28.346 s). The 480×320 repeat used the short
command below with output `short-final`.

```sh
sfw pnpm exec vite build
sfw pnpm exec playwright test --project chromium --project webkit --workers=1 tests/e2e/compact-flight.spec.ts --output "$out/compact-2"
```

## Integrated checks

The lead's release `e6f5203b9b57ab7e03c82d3b23dccc0761f6cc9e` includes
the W7 game changes and W9 input. Use that detached revision in a clean
checkout for these checks. Run each command in sequence.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm run build
sfw pnpm exec playwright test -c tests/m8-hud/playwright.config.ts --project short --output "$out/combined-short"
sfw pnpm exec playwright test -c tests/m8-hud/playwright.config.ts --project landscape --project portrait --project desktop -g 'the first survey' --output "$out/release-hud"
sfw pnpm exec playwright test -c tests/m8-hud/playwright.config.ts --project desktop -g 'the first survey' --timeout 720000 --output "$out/desktop"
sfw pnpm exec playwright test --project chromium --workers=1 tests/e2e/transfers.spec.ts tests/e2e/pause-credits.spec.ts -g 'edits a real projection|credits, lesson, sight' --output "$out/armed"
sfw pnpm exec playwright test -c tests/m7-pilot/playwright.config.ts --project chromium -g 'settings change actual' --output "$out/photo"
sfw pnpm exec playwright test -c tests/m6-onboarding/playwright.config.ts --project chromium -g 'touch pilot aborts' --output "$out/burn"
```

The frozen install, strict types and production build passed
(`combined-build.log`, 30.991 s). The 480×320 survey and consent tests
passed (`combined-short.log`, 122.436 s). The next command passed both
568×320 and 390×844. Its 1280×800 case reached the original 240 s test
deadline during mask five (`release-hud.log`, 580.824 s total, first
failure and screenshot in `release-hud/`). The separate desktop command
keeps the full High preset, original actions and assertions. W7 test pin
`ddbe5cc7ad7a4b2f3ebc632ed3574c101715fbc6` sets this overall desktop
timeout in the project config. The complete desktop case passed in
266.891 s (`desktop.log`). All 28 measured states passed.

The table gives occupied pixels in each unscaled DPR 1 image. Ticks were
8, 216, 276, 284, 300, 576 and 576. The last two states have sound enabled
and the accessible palette. The first four are chase, the final three
cockpit. Only the powered state has 100% throttle.

| View | Offer | Scan | Discovery | Collected | Powered | Safe | Replay | Peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 480×320 | 21111 | 20740 | 20290 | 22278 | 22407 | 21968 | 20133 | 14.588% |
| 568×320 | 23804 | 23585 | 23075 | 25029 | 25158 | 24001 | 22179 | 13.841% |
| 390×844 | 29334 | 32855 | 31315 | 33657 | 33786 | 29474 | 27091 | 10.264% |
| 1280×800 | 65314 | 69401 | 67794 | 71662 | 72031 | 64711 | 62942 | 7.034% |

The integrated Chromium regressions passed. Rotation with credits and
the unchanged armed witness took 40.896 s (`armed.log`). Its `burn.json`
records both armed and cancelled with no error and the full “Burn aborted
by pilot · 24.000 m/s remaining” message. The 544,527-byte photo download
matched the inspected PNG by SHA-256 (`photo.log`, 20.777 s). The touch
pilot aborted before ignition and kept the plan (`burn.log`, 24.778 s).
Back at `ddbe5cc7` the same scoped checks and 36 tests passed in 9.647 s
(`last-static.log`), strict types and build in 40.473 s (`last-build.log`).

These are Linux Chromium software WebGL2 captures at 14 px, default Low
on compact and High on desktop. The separate compact fixture suite also
ran in WebKit. This evidence covers emitted pixels, hit areas, DOM
accessibility and input in emulation. It cannot establish native device
performance, physical touch ergonomics, screen reader speech or perceived
sound. No physical Apple device, GPU service or hosted preview was used.

## Shutdown

Boat was clean on `ddbe5cc7` with no browser, Vite or test jobs left.
`boat stop bx_9z8rkn32 --exact` completed without force at 20:16:01 UTC
on 16 December 2026. `boat snapshot latest bx_9z8rkn32` reported completed
generation 2856, `a01e77e6-31b6-43ee-8ede-caa21804caaf`.
`boat info bx_9z8rkn32` confirmed the stopped state and snapshot
verification at 20:16:01.463 UTC. Logs and originals remain in that
snapshot. Only this handoff was added after shutdown.
