# G91 · A clear cockpit in landscape

## Pilot journey

From a fresh guest at `/play`, start the tutorial, scan Earth and collect
dust. Choose Open Orbit → Use 10 m/s → Add burn → Review burn → Execute
next burn. Switch to cockpit and rotate the phone. Tap Inspect during
alignment and firing. Press F while waiting and ] after each inspection.
The warp request explains the 1× limit. When thrust stops, compare the
35.4 km gain in Orbit and return to flight.

Before the repair the lesson and the burn readings covered the built-in
display, even though their HTML rectangles missed each other. During
firing on the shortest phone, Inspect and the rest of the HUD covered
38.53% of the frame. On the wider phone the two panels hid the same
physical readings.

## What changed

[Landscape styles](../../../../src/ui/compact.css) keep guidance and the
lesson left of the overhead display. The flight log sits to the right of
the sight below the display. After the burn, the log moves left where
sound choices need the right side. A squarer cockpit centres its display
and uses the row above it for guidance or the result. Expanded sound
choices fit beside Controls, clear of the log.

[Lesson text](../../../../src/ui/lesson.ts) uses the existing short
reminder and firing explanation at 471–599 px wide and up to 380 px high.
The steering warning and full survey instructions remain. As in G79,
during ordinary Autopilot burn feedback on these short phones, height
and the survey action stay in view. For a surveyed target, centre distance
and temperature remain in the accessible description and return when
the message clears. This does not apply to Inspect during the tutorial
burn. The save warning keeps its backing.

## Captures

The paired Chromium frames below use identical clock ticks and settings
on `36f2aca2` and `14d99a33`. The baseline had the same game source as
the assignment at `9688e054`. All captures used software WebGL2, Low,
emulated touch at DPR 1, standard palette, 14 px base type and the initial
sound choice. The [HUD counter](../../../../tests/m6-onboarding/view.ts)
includes every nonzero alpha pixel. Each linked frame has its native
resolution mask beside it with a `-mask.png` suffix.

| Cockpit view | Tick | Thrust | Before | After | 15% limit |
| --- | ---: | ---: | ---: | ---: | ---: |
| Aligning · Inspect · 480 × 320 | 290 | 0% | [54,524](before/aligning-inspect-480x320.png) | [22,344](after/aligning-inspect-480x320.png) | 23,040 |
| Waiting · warp · 568 × 320 | 1,853 | 0% | [61,093](before/waiting-warp-568x320.png) | [23,024](after/waiting-warp-568x320.png) | 27,264 |
| Firing · Inspect · 480 × 320 | 3,850 | 100% | [59,176](before/burning-inspect-480x320.png) | [22,268](after/burning-inspect-480x320.png) | 23,040 |
| Firing · Inspect · 844 × 390 | 3,862 | 100% | [95,985](before/burning-inspect-844x390.png) | [36,152](after/burning-inspect-844x390.png) | 49,374 |
| Burn complete · 480 × 320 | 4,008 | 0% | [55,941](before/complete-480x320.png) | [19,620](after/complete-480x320.png) | 23,040 |
| Burn complete · 844 × 390 | 4,020 | 0% | [69,249](before/complete-844x390.png) | [38,503](after/complete-844x390.png) | 49,374 |

In a second guest flight use `/play?mode=sol`. Leave the invitation
open, choose Maps → Autopilot → Moon → Engage, switch to cockpit and
reduce warp. Restore the cap and wait for the first firing. Scan the
distant Moon, then select Earth, scan and collect. Confirm Reload loses
rewards stays legible. Hide tips and Disengage.

| Other live frames | Tick | Thrust | Occupied | 15% limit |
| --- | ---: | ---: | ---: | ---: |
| [First tutorial scan · chase · 480 × 320](after/scan-480x320.png) | 6 | 0% | 16,539 | 23,040 |
| [Moon departure · chase · 568 × 320](after/coast-568x320.png) | 348 | 0% | 21,750 | 27,264 |
| [Warp reduced · cockpit · 480 × 320](after/auto-warp-480x320.png) | 378 | 0% | 21,398 | 23,040 |
| [Unsaved dust · cockpit · 480 × 320](after/auto-dust-480x320.png) | 6,962 | 100% | 22,380 | 23,040 |
| [Return from Orbit · cockpit · 480 × 360](after/done-480x360.png) | 4,038 | 0% | 21,146 | 25,920 |

The initial fix let the expanded sound choices cover Inspect during
firing. The correction keeps both buttons and the log readable in the
[lesson](burning-inspect-480x320-sound.png) and during an
[Autopilot collection](auto-dust-480x320-sound.png). The expanded menus
and [white backdrop](burning-inspect-480x320-daylight.png) are separate
checks outside the normal coverage limit.

## Verification and limits

Boat `bx_kpfpq8j9` used the prepared dependencies. The source, tests,
tools, public files and shaders in the clean verification export matched
the Git trees at `14d99a33`. The production build used the full revision
in `GITHUB_SHA`. The lead owns the permanent landscape regression.
The disposable Boat probes exercised the journeys above using the
[lunar clock](../../../../tests/lunar/clock.ts), the existing counter
and [flight layout checks](../../../../tools/compact-flight/layout.ts).
No probe or change to a test threshold is part of this branch.

The rotation probe checked Inspect and the warp refusal at each stage
of the burn, followed by the result. Those 21 captures per engine
include explicit feedback text checks. The other 28 per engine cover
the survey, lesson and Moon departure, including the coast and first
firing. All 49 Chromium and 49 Linux WebKit frames passed. The largest
shares came from the 480 × 320 dust receipt at 22,380 pixels in Chromium
and 22,375 in WebKit. All 12 frames on a further 480 × 360 Chromium
run passed. An independent count of nonzero alpha using ImageMagick
matched all 110 results. The [terrain alert](critical.png) uses a
temporary copy of the status node during the safe burn to check
contrast and placement only.

Type checking, scoped ESLint and Prettier, and all 169 unit tests for
the tutorial, guidance, survey and flight actions passed. Both engines
passed the first tutorial survey and all six compact-flight tests. Both
short landscape sizes passed the M8 first survey. Its Moon course check
ran and passed at 480 × 320 and skips 568 × 320 by design.

```sh
pnpm run bundle
pnpm exec playwright test -c tests/m6-onboarding/playwright.config.ts guided-view.pw.ts --grep 'first tutorial survey'
pnpm exec playwright test --project=chromium --project=webkit --workers=1 compact-flight.spec.ts
pnpm exec playwright test -c tests/m8-hud/playwright.config.ts --project=short --project=landscape
```

These results cover the recorded states and default text settings on
emulated phones. Native mobile hardware, other fonts, zoom and the
combined release still need independent checks.

The retained PNGs matched the Boat originals and all 26 links resolved.
I deleted the sandbox and confirmed its ID returned HTTP 404.
