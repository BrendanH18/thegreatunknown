# G90 · Burn complete in the cockpit

At 360 × 780, [Burn complete](before/chromium/complete-360x780.png)
crossed the overhead reference, attitude and fuel readings. Both
[Chromium](after/chromium/complete-360x780.png) and
[Linux WebKit](after/webkit/complete-360x780.png) now show the full
message above the instruments and **Apoapsis raised by 35.4 km**
below the sight. The old layout passed the HUD pixel budget and DOM
collision checks. The instruments are drawn in the scene.

At 320 × 640 the [lesson itself](before/chromium/complete-320x640.png)
covered the instruments and the HUD exceeded 15%. The
[corrected view](after/chromium/complete-320x640.png) keeps the full
explanation, sound choices and instrument readings. On the
[320 × 480 phone](after/webkit/complete-320x480.png) warp uses the
space below the sight. Both messages already fit above the readings
and the short layout stays in place.

## Reproduce

Start the tutorial as a fresh guest at `/play`. Scan Earth and collect
dust. Choose Open Orbit → Use 10 m/s → Add burn → Review burn →
Execute next burn. Change to cockpit. Tap Inspect during alignment,
press F while waiting and tap [Inspect at full thrust](after/chromium/burning-inspect-360x780.png).
After each inspection press `]` for the [warp refusal](after/webkit/burning-warp-360x780.png).
Stay in cockpit through cutoff. Check the remaining speed, the measured
gain, Open Orbit, Skip, sound and the return of the time controls.

The [regression](../../../../tests/m6-onboarding/lesson-view.pw.ts) uses
the existing simulation clock and real flight inputs. A first probe
advanced eight ticks per size and reached cutoff before the final
warp capture. Six ticks per capture now fit all eight firing frames
inside the one-second burn. The test checks the log for overflow,
the sight and instrument clearance, visible lesson result, fuel
contrast, 44 CSS pixel targets, hit testing and the full HUD mask.
The bright-background checks at [360 × 780](after/chromium/complete-daylight-360x780.png)
and [320 × 480](after/chromium/complete-daylight-320x480.png) show
the text outlines separately from the live views.

## Completion measurements

| Viewport | Tick | Chromium before → after | WebKit before → after | Limit |
| --- | ---: | ---: | ---: | ---: |
| [320 × 480](after/chromium/complete-320x480.png) | 4,014 | 22,182 → 22,182 | 22,120 → 22,120 | 23,040 |
| [360 × 780](after/chromium/complete-360x780.png) | 4,020 | 36,606 → 36,606 | 36,348 → 36,348 | 42,120 |
| [390 × 844](after/chromium/complete-390x844.png) | 4,026 | 40,329 → 40,329 | 39,932 → 39,932 | 49,374 |
| [320 × 640](after/chromium/complete-320x640.png) | 4,032 | 35,595 → 29,180 | 35,308 → 29,150 | 30,720 |

The [records](results.json) include each measured frame. Each retained
live image has a matching `-mask.png`. ImageMagick independently decoded
all 56 masks and reproduced the nonzero alpha counts. The original
completion probe failed the [15% limit](../../../../docs/ART_DIRECTION.md#how-to-measure-an-open-view)
at 320 × 640 on both engines. All 48 corrected frames passed. The
smallest margin was 391 pixels during [Inspect at full thrust](after/chromium/burning-inspect-320x480.png)
on 320 × 480 Chromium.

## Build and checks

Boat `bx_ncq63s9y` used the prepared dependencies and production build
inputs from `f5a1067b`. Only task assignments differed at the assigned
base `44dd7d61`. Commit `69f592df` moved completion feedback in the
[compact cockpit](../../../../src/ui/compact.css). Commit `cb0f9212`
kept the compact instrument styles for the full result on narrow
phones. The flight logic, controls and wording are unchanged.

An intermediate layout moved the log over the warp controls. Both
engines caught that collision. The final rule carries the sound strip's
reserved margin with the log. At 360 × 780 the log moves from y 234–272
to y 148–186, with the lesson starting at y 408.

The prepared checkout reported its base revision even with edited
files. The recorded runs use exported trees with the correct revision
in `GITHUB_SHA`. The original used the same inputs and ticks with a
temporary completion probe to record the overlaps. The corrected run
used the committed test. Type checking, scoped formatting and lint,
the production bundle and both browser cases passed. All 48 tick and
pixel counts matched the first run. Boat confirmed sandbox deletion at
10:54:49 UTC on 28 December 2026.

```sh
pnpm run typecheck
pnpm exec prettier --check src/ui/compact.css tests/m6-onboarding/lesson-view.pw.ts
pnpm exec eslint --max-warnings 0 tests/m6-onboarding/lesson-view.pw.ts
pnpm run bundle
pnpm exec playwright test --config=tests/m6-onboarding/playwright.config.ts lesson-view --grep 'cockpit feedback'
```

The runs resized a single guest flight per engine using touch emulation
and keyboard shortcuts, software WebGL2, Low, DPR 1, the standard
palette, 14 px base type and sound undecided. Physical phones, native
Safari, custom text sizes and the combined release remain unverified.
