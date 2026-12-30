# G98 · The overhead display on split screens

At 600 × 800, Inspect and the lesson obscured the reference, target
and periapsis readings during the first burn. At 720 × 540 the log
also reached the sight. Earlier in the tutorial, the survey receipt
and sound choices covered the display at 471 × 511. The result
after returning from Orbit crossed the display even with the log closed.

[Guidance styles](../../../../src/ui/guidance.css) in `a9bb8a11` and
`f7b73307` keep the readings and Abort together above the physical
panel. Feedback sits left of the sight, sound on its right. The full
lesson appears below them while the burn is active and uses the top
row again after cutoff. Short windows use outlined text and underlined
actions. The change applies to the closed cockpit during the survey,
plan invitation, countdown, firing, abort, comparison and completion at
471–760 CSS pixels wide and over 510 high. The 3D scene, wording and
flight controls are unchanged.

## Flight on Boat

Start the tutorial as a guest at `/play` and switch to cockpit. Scan
Earth and collect dust. Choose Open Orbit → Use 10 m/s → Add burn →
Review burn → Execute next burn. Tap Inspect while aligning, press F
while waiting, then tap Inspect during thrust. After each inspection
press `]` for the warp refusal. Expand sound and check both choices.
After cutoff, read the 35.4 km gain, open Orbit and return to flight.
On a second flight, abort during alignment and review the saved burn.

## Chromium captures

The table gives occupied HUD pixels and the subset over the projected
instrument face. Each linked frame has its original transparent mask
beside it, with the suffix `-mask.png`. [Frame records](frames.csv)
include the other measured states. The final column is the maximum
permitted count, rounded down. The asynchronous survey write was still
pending in the second Collect frame, so the receipt includes Unsaved.

| View | Tick | Before · HUD / face | After · HUD / face | Limit |
| --- | ---: | ---: | ---: | ---: |
| Collect · 471 × 511 | 286 | [64,235 / 3,533](before/collect-471x511.png) | [28,142 / 0](after/collect-471x511.png) | 36,102 |
| Waiting · warp refusal · 540 × 720 | 1,856 | [86,905 / 9,266](before/waiting-warp-540x720.png) | [35,235 / 0](after/waiting-warp-540x720.png) | 58,320 |
| Full thrust · Inspect · 600 × 800 | 3,846 | [113,380 / 7,312](before/burning-inspect-600x800.png) | [48,177 / 0](after/burning-inspect-600x800.png) | 72,000 |
| Cutoff · 720 × 540 | 4,008 | [81,800 / 460](before/complete-720x540.png) | [52,600 / 0](after/complete-720x540.png) | 58,320 |
| Return from Orbit · 720 × 540 | 3,942 | [98,011 / 5,303](before/done-720x540.png) | [51,772 / 0](after/done-720x540.png) | 58,320 |
| Full thrust · Inspect hovered · 471 × 511 | 3,846 | [37,237 / 0](hover-before/burning-inspect-471x511.png) | [34,804 / 0](hover-after/burning-inspect-471x511.png) | 36,102 |

## Verification and limits

All five Playwright cases passed in both Chromium and Linux WebKit.
Each engine recorded 47 touch and four mouse frames. All 102 kept
the instrument face clear and stayed within the 15% limit. The
largest share in each engine was Inspect under the pointer at full
thrust at 471 × 511, with 34,804 pixels in Chromium and 34,752 in
WebKit. The expanded sound checks kept both choices, Hide tips,
Abort and Pause reachable. The layout checks require targets at
least 44 CSS pixels wide and high.

The build, scoped formatting and `git diff --check` passed. ImageMagick
independently reproduced the nonzero alpha counts for all 140 masks,
including the earlier failures. The exported captures and CSV matched
their Boat originals by Git blob ID. Boat returned 404 for the sandbox
after deletion on 28 December at 11:48 UTC.

Boat `bx_ce7y96wc` kept the assigned checkout. Its build stamp
remained `47db2704`, with the prepared G90–G92 UI and projection
helpers. I checked the relevant styles, lesson source and test helpers
against `b568a403`. The baseline survey run used the first CSS draft,
whose selectors excluded all three survey stages. On `f7b73307`,
a mouse left over Inspect at full thrust filled the whole button and
exceeded 15% at 471 × 511. The follow-up `bae26cd7` keeps the hover
outline while leaving the interior clear. WebKit also reported overflow
on the three-line Inspect message and one-line warp refusal.
The final build used the stylesheet from `f301ff3c`, with the same
feedback line height as on short landscape phones. The lead owns the
permanent tests and combined build.

Disposable variants of the [lesson journey](../../../../tests/m6-onboarding/lesson-view.pw.ts)
used the [projected instrument face](../../../../tests/m6-onboarding/cockpit.ts),
[mask counter](../../../../tests/m6-onboarding/view.ts) and
[layout checks](../../../../tools/compact-flight/layout.ts).
`midview` used 600 × 800, 720 × 540 and 540 × 720. `g98before`
collected all the original frames by continuing after layout failures.
`g98adj` covered the dust receipt, stopped burn and return from Orbit.
`g98scan` covered the scan and collection prompt. `g98edge` checked
471 × 511 throughout the burn and also 600 × 511 and 720 × 540
during Inspect at full thrust and after cutoff. `g98pointer` used
clicks and hovered over Inspect at 471 × 511 and 720 × 540.

The following commands used the disposable probes on Boat, with a
separate output directory per engine.

```sh
pnpm exec prettier --check src/ui/guidance.css
pnpm run bundle
for engine in webkit chromium; do
  xvfb-run -a pnpm exec playwright test -c tests/m6-onboarding/playwright.config.ts \
    --workers=1 --project="$engine" --output="artifacts/check/g98-final-$engine" \
    midview.pw.ts g98adj.pw.ts g98pointer.pw.ts g98edge.pw.ts g98scan.pw.ts \
    --grep 'cockpit feedback.*landscape|G98 adjacent|G98 survey'
done
```

The runs used emulated touch or mouse, keyboard shortcuts, software WebGL2,
Low detail, DPR 1, the standard palette, 14 px base type and the
initial sound choice. [Expanded sound in WebKit](webkit-expanded-471.png)
and the [white backing in Chromium](chromium-feedback-daylight.png)
are separate checks. Native hardware, other font settings, display
cutouts and physical input devices remain unverified.
