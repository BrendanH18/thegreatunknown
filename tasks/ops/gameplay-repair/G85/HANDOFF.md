# G85 · Feedback during the cockpit lesson

## Reproduction

Start tutorial at `/play` in a fresh guest browser. Scan Earth, collect
dust and choose Open Orbit → Use 10 m/s → Add burn → Review burn →
Execute next burn. Switch to cockpit with the lesson still active.
Tap Inspect during alignment, press `F` while waiting and tap Inspect
again at 100% thrust. Press `]` after each inspection to request warp.
The time controls give way to Abort during the burn. The keyboard
shortcut still gives the reason for the 1× limit.

On `5e3da064` at 320 × 480, the [Inspect message](before/aligning-inspect-320x480.png)
occupied y 256–286 inside the lesson at y 254–298. It crossed the brief
and the Hide tips target. The [warp refusal](before/waiting-warp-320x480.png)
also crossed the lesson. [Firing](before/burning-inspect-320x480.png)
reached 25,194 occupied pixels against the 23,040 limit. At
[390 × 844](before/burning-inspect-390x844.png), the overlays cleared
each other but covered the cockpit's physical instruments.

## Repair

[Compact cockpit styles](../../../../src/ui/compact.css) place the log
between guidance and the overhead display, with the lesson below the
sight. On taller phones the four readings share a row beside Abort.
The shortest phones share the compact instrument sizing used for the
Autopilot invitation. The active lesson keeps the full feedback, centre
distance, temperature, survey action and save status visible.

The first layout pass let Hide tips run into Controls at 390 × 480.
At 320 × 640 the longer lesson and Inspect exceeded 15%. Both sizes
now keep the full explanation with compact readings and have a firing
check in the [regression](../../../../tests/m6-onboarding/lesson-view.pw.ts).
The lesson text, flight actions and save behaviour are unchanged.

## Measurements

The [records](results.json) compare the original and `95f2fdd2` at
matching ticks, with the same camera, throttle and settings. Each count
includes every nonzero alpha pixel from the [HUD mask](../../../../tests/m6-onboarding/view.ts).
The [limit](../../../../docs/ART_DIRECTION.md#how-to-measure-an-open-view)
applies to each frame before rounding. Independently decoding the 56
PNG masks and recounting their alpha bytes reproduced every count.
Sixteen original frames exceeded 15%. All 28 corrected frames passed.
Among these, the smallest margin was 395 pixels during Inspect at full thrust.

| Size | Input | Tick | Chromium before → after | Linux WebKit before → after | Larger final share |
| --- | --- | ---: | ---: | ---: | ---: |
| 320 × 480 | [Aligning · Inspect](after/aligning-inspect-320x480.png) | 292 | 24,167 → 21,760 | 24,177 → 21,704 | 14.17% |
| 320 × 480 | [Aligning · warp](after/aligning-warp-320x480.png) | 308 | 23,120 → 20,485 | 23,128 → 20,433 | 13.34% |
| 320 × 480 | [Waiting · F](after/waiting-inspect-320x480.png) | 1,824 | 24,126 → 21,714 | 24,134 → 21,661 | 14.14% |
| 320 × 480 | [Waiting · warp](after/waiting-warp-320x480.png) | 1,840 | 23,574 → 20,905 | 23,602 → 20,837 | 13.61% |
| 320 × 480 | [Firing · Inspect](after/burning-inspect-320x480.png) | 3,848 | 25,194 → 22,645 | 25,183 → 22,603 | 14.74% |
| 320 × 480 | [Firing · warp](after/burning-warp-320x480.png) | 3,880 | 24,019 → 21,272 | 24,008 → 21,224 | 13.85% |
| 390 × 844 | Aligning · Inspect | 300 | 37,216 → 37,013 | 36,918 → 36,711 | 11.24% |
| 390 × 844 | Aligning · warp | 316 | 35,328 → 35,130 | 35,031 → 34,829 | 10.67% |
| 390 × 844 | Waiting · F | 1,832 | 37,190 → 36,992 | 36,879 → 36,680 | 11.24% |
| 390 × 844 | Waiting · warp | 1,848 | 36,037 → 35,839 | 35,728 → 35,529 | 10.89% |
| 390 × 844 | [Firing · Inspect](after/burning-inspect-390x844.png) | 3,856 | 38,795 → 38,601 | 38,496 → 38,298 | 11.73% |
| 390 × 844 | Firing · warp | 3,888 | 36,909 → 36,715 | 36,607 → 36,409 | 11.15% |
| 390 × 480 | [Firing · Inspect](after/burning-inspect-390x480.png) | 3,864 | 36,281 → 27,162 | 36,181 → 27,103 | 14.51% |
| 320 × 640 | [Firing · Inspect](after/burning-inspect-320x640.png) | 3,872 | 33,993 → 28,845 | 33,786 → 28,850 | 14.09% |

Each linked flight frame has a matching mask with the `-mask.png`
suffix. The [closest mask](after/burning-inspect-320x480-mask.png)
includes the speaker and Autosave paused. The [white backdrop](daylight.png)
is a separate legibility check. The test checks the message text and
bounds, sight clearance, fuel contrast, 44 CSS pixel touch targets,
Abort, Pause, Inspect, sound and Hide tips. Guidance finished normally,
throttle returned to 0% and the lesson credited a 35.4 km gain.

## Verification and limits

Boat `bx_523mwtyj` used prepared dependencies from `9d04003c`. The Git
trees for source, shaders, tests, tools and public files matched the
implementation commit. The production builds used exported files with
the corresponding full revision in `GITHUB_SHA`. The baseline used the
same journey and clock with a temporary probe to keep capturing through
the failures. The final run used the committed checks.

```sh
pnpm run typecheck
pnpm exec eslint --max-warnings 0 tests/m6-onboarding/lesson-view.pw.ts
pnpm exec prettier --check src/ui/compact.css tests/m6-onboarding/lesson-view.pw.ts
pnpm exec vitest run src/game/tutorial.test.ts src/game/survey.test.ts src/ship/guidance.test.ts src/ui/guidance.test.ts src/flight/actions.test.ts --maxWorkers=1
pnpm run bundle
pnpm exec playwright test --config=tests/m6-onboarding/playwright.config.ts lesson-view --grep 'cockpit feedback'
pnpm exec playwright test --config=tests/m6-onboarding/playwright.config.ts lesson-view guided-view --grep-invert 'cockpit feedback'
```

Type checking, scoped ESLint and Prettier passed. All 169 unit tests
covering the tutorial, survey, guidance and flight actions passed.
Both new browser cases and all 12 existing G79/G80 cases passed.
I also decoded all 92 G79/G80 masks from this run. All stayed within
15%, with a 64-pixel margin at the closest point during WebKit
Autopilot alignment with the tutorial offered. Frame metadata matched
the prior records apart from the build revision. Boat confirmed the
sandbox deletion was complete and the sandbox ID returned HTTP 404.

Both engines used software WebGL2, Low, touch emulation, DPR 1, standard
palette, 14 px base type and sound undecided. The test resizes one
flight and uses the real keyboard bindings alongside taps. The clock
holds the presentation for each pair of captures, including the short
firing interval. These results cover the recorded states and sizes.
Native phone hardware, other font settings and the combined build
with later repairs require separate verification.
