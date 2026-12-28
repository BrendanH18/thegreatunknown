# G79 · Flight messages and the first lesson in cockpit

## Reproduction

On `86a51146`, start a fresh guest at `/play?mode=sol`. Leave the invitation
open and choose Maps → Autopilot → Moon → Engage. Switch to cockpit on the
coast and tap «. At 320 × 480 the [warp message](before/warp-320.png) ran
from y 256 to 274 inside the invitation at y 254 to 298. It crossed the
welcome and the Start lesson touch area. At [375 × 600](before/warp-375.png)
the message started at y 316 and the invitation at y 314.

Tap » to restore warp. At the first 100% firing, tap Scan with the Moon
selected. The [range response](before/scan-power-320.png) ran into the
armed-burn reminder. A [terrain warning fixture](before/terrain-320.png)
covered it. Chromium counted 23,411 pixels on the first warp change and
24,672 on the range response. Both exceeded the 23,040-pixel limit.

## Correction

[Compact cockpit styles](../../../../src/ui/compact.css) place the coast
message above the sight and the invitation below. During firing, the
vacant warp row fits the wrapped reward above the overhead instruments.
The [sound choices](chromium/cockpit-dust-sound.png) leave the message,
Hide tips and Start lesson clear.

On the shortest phones the action underlines, smaller navigation icons and
compact type keep the targets at least 44 × 44 CSS px. While a log message
is visible for a surveyed target during a burn, the target shows height and
the survey action. Centre distance and temperature stay in the action's
accessible description and return to the screen when the log clears.
Warnings keep their own styling. [Daylight check](chromium/daylight.png).

## Verification

Build `26378003` with `pnpm run bundle`, then run
`pnpm exec playwright test --config=tests/m6-onboarding/playwright.config.ts guided-view`.
The [test](../../../../tests/m6-onboarding/guided-view.pw.ts) follows the
route above, selects Earth while still firing, scans and collects dust.
It checks the two lesson buttons and live controls, feedback bounds,
unsaved rewards, the return of the readings, 100% thrust after Hide tips
and 0% after Disengage.

The stock Moon departure is safe. For the critical layout check the test
temporarily replaces the status node with a copy using the game's terrain
warning and warning classes, then restores the live node. It checks contrast
and separation at [320 × 480](chromium/cockpit-terrain-320.png) and
[375 × 600](chromium/cockpit-terrain-375.png), including a separate
[sound check](chromium/cockpit-sound.png). This fixture exercises layout
only. G81 owns warning selection.

## Normal flight

All eight production cases passed. [Frame records](results.json) cover
50 frames using the [existing alpha counter](../../../../tests/m6-onboarding/view.ts).
Each count includes the speaker, text outlines, shadows and all other
nonzero alpha pixels at the same held tick. The limits are 23,040 at
320 × 480 and 33,750 at 375 × 600. The closest frame in the suite was
WebKit alignment in chase view, with 64 pixels to spare. Critical alerts,
daylight checks and expanded sound choices are separate visual checks
under the [art direction](../../../../docs/ART_DIRECTION.md#how-to-measure-an-open-view).

| Cockpit state | Tick | Chromium | Linux WebKit |
| --- | ---: | ---: | ---: |
| Warp at 320 × 480 | 344 | [21,939](chromium/warp-320.png) | [21,914](webkit/warp-320.png) |
| Warp at 375 × 600 | 344 | [24,322](chromium/warp-375.png) | 24,276 |
| Out of range at 320 × 480 | 6,600 | [21,697](chromium/cockpit-range.png) | [21,626](webkit/cockpit-range.png) |
| Scanning at 320 × 480 | 6,616 | [22,206](chromium/cockpit-scan.png) | 22,147 |
| Survey reward at 320 × 480 | 6,896 | [20,954](chromium/cockpit-survey.png) | 20,885 |
| Dust reward at 320 × 480 | 6,904 | [22,869](chromium/cockpit-dust-320.png) | [22,797](webkit/cockpit-dust-320.png) |
| Dust reward at 375 × 600 | 6,904 | [27,639](chromium/cockpit-dust-375.png) | 27,639 |

The matching masks sit beside the linked frames with a `-mask.png`
suffix. The [coast with sound](chromium/coast-cockpit-sound.png) and
[powered warning in WebKit](webkit/cockpit-terrain-320.png) show the other
two layouts.

## Environment and limits

Boat `bx_v7m9xkw6` used the `9d04003c` dependency snapshot. The earlier
captures carry that snapshot's build stamp with the source diff through
`86a51146` applied. For the final production run the source, tests,
tools and public Git trees matched `26378003`. The exported build used
that revision in `GITHUB_SHA`. Both engines used software WebGL2, Low,
emulated touch, DPR 1, standard palette, 14 px base type and sound
undecided. Other fonts, display scales and native devices remain
unverified. Type checking and scoped ESLint and Prettier passed.
The compact-flight and autopilot-hud suites passed all 22 Chromium and
WebKit cases, including the real dry-ship and impact scenarios on their
separate flight fixtures. The sandbox was deleted and its lookup returned
404.
