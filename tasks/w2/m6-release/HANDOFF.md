# W2 · M6 live survey instruments

Private branch `feat/w2/m6-release` starts at `4cc0372a387503c111174bea3b03befe1a33c7eb`.
The card and M6 interface came from `2089117b`. The lead also assigned normal
flight spacing and the primary alias. Only `flightSpace.css` needed changes
outside the original card.

## Integration

- `89211b9c` replaces the single target distance line with distance to centre,
  signed height above the selected body's mean radius, the next action's
  range and a progress bar alongside Cancel and its percentage. The measured
  height uses the target frame relative to the primary. Scan uses the journal
  scanner level. Collect always uses 0–500 km. Inspect retains the known
  temperature. The game still decides whether an action succeeds and why.
- `4dcb9fc6` uses the verified journal name for both primary and target,
  leaves the underlying body unchanged, and fits the target below the sound
  choices and the expanded control tray. `a9862ada` removes excess paint
  around idle instruments on short screens. `7e09e136` prevents a long alias
  from growing the selector over the sound controls. Short views ellipsize
  the displayed name. The picker, journal and accessible description retain
  the full name. The ship, camera, data model, controls and dispatch stay
  with their respective owners.
- The readout uses the existing HUD sample cadence and a single reusable
  relative-state scratch object. Only a changed percentage writes the bar
  transform. Reduced motion removes interpolation. Active commands still use
  the existing press guard. No layout read runs in the new production code.
- Source and tests through `d4611fdc87e1c05185aaab6e2e3b493e6c92a61a` are
  in the lead's `01892de1dbcc7ca59cd82ee545bc13322cf1b84d`. The three-view Boat
  composition `4b0087024bd989252da676a0020a6b4698a9cff7` was `98284f05`
  plus `cbabc96d 8afbea45 7e09e136 d4611fdc`. The only tree differences from
  the lead's pin were W10's handoff and an onboarding test. Git confirmed
  matching production sources, package manifest, lockfile and W2 tests.
- `f023a39a4251f9ef72538fa29792aa5afbd2fcb7` is the final compact correction.
  The verification build `dbcda3581b49d0de8f385134b9886c01a87c17d1` was
  `01892de1` plus this one change. While the live button
  already says Cancel, its duplicate reminder at the end of the flight log
  remains in the status announcement and is visually clipped on short phones.
  Other messages and the full target and range stay visible.

## Reproduction on Boat

One detached checkout on the assigned `bx_xssgn86s`. Evidence is under
`/home/user/m6-w2-evidence` on that VM. The scripts in `probes/` use the
installed Playwright and Vite modules. All servers bind to loopback.

```sh
cd ~/tgu
git fetch --no-tags origin feat/ops/m5-release
git worktree add --detach ~/m6-w2 4cc0372a387503c111174bea3b03befe1a33c7eb
cd ~/m6-w2
E="$HOME/m6-w2-evidence"
mkdir -p "$E"
sfw pnpm install --frozen-lockfile
git fetch --no-tags origin feat/w2/m6-release feat/ops/m6-release
git checkout --detach 98284f055780cc831825075ea3524a183a4e0015
git -c user.name='W2 private check' -c user.email=w2@localhost cherry-pick cbabc96d 8afbea45 7e09e136 d4611fdc
sfw pnpm run build
sfw pnpm exec eslint --max-warnings 0 src/ui/index.ts src/ui/glass.ts src/ui/surveyReadout.ts tests/m6-readout
sfw pnpm exec prettier --check src/ui/index.ts src/ui/glass.ts src/ui/flightSpace.css src/ui/surveyReadout.ts src/ui/surveyReadout.css tests/m6-readout
sfw pnpm exec vitest run tests/m6-readout/range.test.ts src/game/survey.test.ts src/game/campaignHint.test.ts --maxWorkers=1
sfw pnpm exec playwright test --workers=1 --project=chromium --project=webkit tests/e2e/compact-flight.spec.ts tests/e2e/target-view.spec.ts tests/e2e/touch-abort.spec.ts tests/e2e/pause-credits.spec.ts -g 'mass remains|entry source can be absent|framed Moon stay|paused replacement|pending survey|picker cancellation|framing releases|credits, lesson, sight' --output="$E/compact6"
sfw pnpm exec playwright test -c tests/m6-readout/playwright.config.ts --output="$E/live6"
out="$E/final-mask"
mkdir "$out"
OUT="$out" node --input-type=module < "$E/probes/final-mask.mjs" > "$out/probe.log" 2>&1
git checkout --detach 01892de1dbcc7ca59cd82ee545bc13322cf1b84d
git -c user.name='W2 private check' -c user.email=w2@localhost cherry-pick f023a39a4251f9ef72538fa29792aa5afbd2fcb7
sfw pnpm run build
sfw pnpm exec eslint --max-warnings 0 src/ui/index.ts src/ui/glass.ts src/ui/surveyReadout.ts tests/m6-readout
sfw pnpm exec prettier --check src/ui/index.ts src/ui/glass.ts src/ui/flightSpace.css src/ui/surveyReadout.ts src/ui/surveyReadout.css tests/m6-readout
sfw pnpm exec playwright test -c tests/m6-readout/playwright.config.ts --project=landscape --output="$E/live7"
```

The frozen install used pnpm 10.34.5. The build includes the app, worker
and Node TypeScript projects. Vite reported its existing chunk-size advisory.
Scoped ESLint with zero allowed warnings and Prettier passed. Logs are
`install.log`, `build6.log`, `lint6.log`, `format6.log`, `unit6.log`,
`compact6.log` and `live6.log`. The final correction has `build7.log`,
`lint7.log`, `format7.log` and `live7.log`. Earlier outputs are retained separately.

## Evidence and first failures

- The focused unit run passed all 29 tests. The new numeric case checks the
  selected Moon in Earth coordinates against real progression, including
  50% progress, rejection at 500,001 m, collection at 500,000 m, and clearing
  every stale reading on deselection. It uses a minimal progress element in
  Node. The Playwright runs use the actual buttons.
- The 16 focused Chromium and WebKit checks passed, one worker and no retries.
  Each browser covered all four compact flight tests, the credits rotation
  and swipe, picker cancellation, empty selection, framing, and stale pointer
  and keyboard survey commands. On production Chromium at 1280×800 the Moon
  rejected an out-of-range survey. Earth cancelled at 35%. Another press
  began at Cancel 35% and released over Collect without awarding dust. Enter
  awarded two resources once. Inspect reported an existing survey. A journal
  rename to Haven updated the primary and target, and selecting Moon cleared
  the known temperature without changing the primary. The 390×844 DPR 2 run
  cancelled at 25% by touch and checked the colour-safe palette and reduced
  motion with the cockpit active.
- The production run passed all three projects in 3.5 minutes. The 568×320
  touch scenario cancelled at 11%, then completed a scan and collection.
  The full alias survived the short selector and was selectable in the picker.
  The Great Unknown, seed 42, displayed World 1, centre 6,491 km, height
  400.0 km and 284 K after discovery. The same flight switched to Sandbox,
  where the scan limit was 4,000 km and the collect limit remained 500 km.
  The end-to-end screenshots are live. Their JSON text is read after capture
  and can advance from Cancel to Collect. Use `presses.json` for input timing.
- On `dbcda358` the build, scoped ESLint and Prettier passed again. The
  single 568×320 production route passed in 53 seconds. It cancelled by touch
  at 9%, checked the full scan status and that only the duplicate reminder
  was clipped, scanned to completion, collected, inspected, selected the
  alias and checked seed 42 and Sandbox. The status text and clipping were
  tested in the browser. There was no separate screen reader session.
- The first combined `95c80583` build hit a type error in survey guidance.
  W8 corrected it before `b43ce369`. The initial W2 test used `innerText` on
  a union including SVG elements. The typed HTML locator fixed that error.
- `compact-before.log` reproduces the two 480×320 expanded-tray failures on
  `b43ce369` with Entry absent and with a framed Moon. The selector overlapped
  Slide right and Back, and Frame overlapped Cut. At 568×320 the lower edge
  of Fly silent also intersected the first target row. The revised row starts
  at 204.81 CSS px under the sound buttons ending at 201.59 px. Touch targets
  remain at least 44×44. W9 owns the paused credits swipe correction.
- The first desktop cancellation assertion saw a resource award. The actual
  pointer trace in `live3.log` showed the second press arrived on Collect.
  The test now measures the centre before Scan and waits for the Cancel label
  without another layout query. A separate pointer held from Cancel through
  Collect must leave the sample unclaimed until a fresh activation. The
  preview server now runs the installed Vite executable directly so Playwright
  can stop it when done. The early orphaned loopback server was stopped.
- At `0a0a98af` the full powered offer occupied 27,297 of 181,760 pixels in
  short cockpit, above the 27,264 budget. At `fecde8a3` a real journal rename
  to “Vesper North Observation Station” grew the selector into 42.34 px of
  both sound choices. `powered3/`, `alias5/` and `alias-trial/` retain those
  failures. The styling trial was diagnostic only.

## Captures

The lead cleared one serial copy after the fresh quiet minute from 17:56:56
through 17:57:56 UTC on 16 December 2026. The one-minute load was 1.82–2.95,
mean I/O wait 5.5% and swap-out stayed at 1,133,621 pages. The slot was
released immediately after copying these two original PNGs, 649,716 bytes,
to `artifacts/w2/m6-release/` in the lead checkout.

- `scan-568x320.png` is 132,744 bytes. The cockpit shows Cancel and the
  percentage with the first-flight offer and sound choice.
- `discovery-390x844-dpr2.png` is 516,972 bytes at 780×1688 physical pixels.
  The colour-safe cockpit shows Collect, 288 K and the independent dust limit.

Both are actual game captures on `7421fd59` (`b43ce369` plus `4dcb9fc6`).
They predate the short-view idle border, long-alias and announcement
refinements. The later captures and masks remain on Boat. The early `mask-first/`
390 px CDP capture returned CSS resolution and was discarded for measurement.
`compact-mask-before/` and `compact-mask-second/` contain verified native
device-size coasting pairs with the lesson and sound offered. At 568×320
chase and cockpit respectively went from 42,127 and 42,130 occupied pixels
to 27,138 and 27,141. At 390×844 DPR 2 both went from 188,786 to 110,887 of
1,316,640. The first-pass desktop 1280×800 DPR 1 chase and cockpit values
were 65,314 and 69,231 of 1,024,000.

## Measured presentation on the three-view build

`final-mask/` holds native PNG pairs, JSON, and a probe log for `4b008702`.
These were captured on WebGL2 Chromium, default palette and 16 px root,
touch with keyboard thrust, fresh sound choice and lesson offered except
for the last returning state. The probe held the requestAnimationFrame queue
without Pause and saved the live frame. It hid only the scene canvas and
made the background transparent for the second image. After both writes,
the diagnostic display was requested at the same frame timestamp, with no
additional simulation steps, to read the accepted tick. FFmpeg extracted
the full-resolution alpha channel. Every pixel with alpha at least 1 counts.

| Flight presentation | Accepted tick | Occupied / total | Share |
| --- | ---: | ---: | ---: |
| 568×320 DPR 1 chase | 32 | 25,626 / 181,760 | 14.099% |
| Powered chase | 117 | 25,775 / 181,760 | 14.181% |
| Cockpit | 258 | 25,667 / 181,760 | 14.121% |
| Powered cockpit | 320 | 25,811 / 181,760 | 14.201% |
| Temporary scan feedback and offer | 461 | 28,555 / 181,760 | 15.710% |
| Collect with known temperature | 912 | 26,387 / 181,760 | 14.517% |
| Powered Collect | 985 | 26,534 / 181,760 | 14.598% |
| Long alias with Collect | 1,182 | 26,979 / 181,760 | 14.843% |
| Powered long alias with Collect | 1,250 | 27,113 / 181,760 | 14.917% |
| Lesson dismissed, replay available | 1,385 | 24,486 / 181,760 | 13.472% |
| 390×844 DPR 2 chase | 32 | 110,887 / 1,316,640 | 8.422% |
| Powered chase | 128 | 111,445 / 1,316,640 | 8.464% |
| Cockpit | 288 | 111,040 / 1,316,640 | 8.434% |
| Powered cockpit | 376 | 111,432 / 1,316,640 | 8.463% |

The four-second scan feedback exceeded 15% when the offer and duplicate
Cancel prompt were visible together. This prompted `f023a39a`. The lead
requested one correction and a functional recheck only. There is no
post-correction coverage claim for this transient state. These are focused
software-rendered checks. Native Apple and hardware verification, wider
release gates and independent approval remain with the lead.

## Shutdown

After the last route the checkout was clean and no test or preview port
was listening. `boat stop bx_xssgn86s --exact` completed without forcing
at 18:14:45 UTC on 16 December 2026. `boat info bx_xssgn86s` confirmed
stopped with a verified snapshot. `boat snapshot latest bx_xssgn86s`
reported generation 2962, `3ee9df56-db1b-4932-94a4-833cc2b5e96c`,
completed at 18:14:45.473 UTC. The transfer slot is released.
