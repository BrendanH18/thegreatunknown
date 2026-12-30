# G92 · First burn on laptop and tablet

## What the pilot lost

In a new guest flight at `/play`, start the tutorial, scan Earth and
collect orbital dust. Choose Open Orbit → Use 10 m/s → Add burn →
Review burn → Execute next burn. Keep the controls tray closed and the
lesson visible. Switch to cockpit, tap Inspect during alignment and
press `]` to request time warp. Repeat with `F` while waiting, then
tap Inspect and request warp again while the engine is firing. Let
the burn finish and read the gain before reopening Orbit.

On `36f2aca2`, all 18 active cockpit captures exceeded 15% across the
three main sizes. The [portrait tablet](before/burning-inspect-768x1024.png)
placed the lesson and log across the physical Earth and periapsis
readings. In [landscape](before/burning-inspect-1024x768.png) the log
reached the edge of the physical display. On the [laptop](before/burning-inspect-1280x720.png),
the tip covered the fuel unit. The [result](before/complete-1280x720.png) passed
the mask budget but covered the left edge of the reference reading.
In [chase at 800 × 540](chase-before/burning-inspect-800x540.png),
Hide tips crossed the sight and the HUD occupied 137,281 of 432,000
pixels.

## Layout

[Guidance styles](../../../../src/ui/guidance.css) in `8acc0d43` place
all four readings in one row with Abort beside them and the lesson
on the other side of the view. The log fits left of the instrument
housing on wide screens. On tablets it sits below the housing and to
the left of the sight. When guidance ends, the result takes the left
position and the sound choices return on the right.

The change applies to the live countdown, firing and comparison prompt
with the tray closed at widths of at least 761 CSS pixels and heights
above 510. Short windows use the existing dark outline around the type.
The lesson text, physical instruments, controls and simulation are unchanged.

## Chromium on the same flight ticks

All 21 paired touch cockpit frames passed after the change. The table
shows occupied pixels. The [full records](results.json) include each
warp refusal, the waiting phase, settings and which images were retained.
Each retained measurement has its transparent mask beside it with the
suffix `-mask.png`. The expanded sound menu and white backgrounds are
separate visual checks.

| View | Inspect during firing | Original → corrected | Corrected share |
| --- | ---: | ---: | ---: |
| [1280 × 720](after/burning-inspect-1280x720.png) | Tick 3850 | 165,758 → 113,556 | 12.32% |
| [1024 × 768](after/burning-inspect-1024x768.png) | Tick 3856 | 149,829 → 94,249 | 11.98% |
| [768 × 1024](after/burning-inspect-768x1024.png) | Tick 3862 | 138,420 → 88,850 | 11.30% |

At 1280 × 720 the lesson and log now leave the full reference and
fuel lines visible. At 768 × 1024 the log begins at y 471 below the
panel and ends at x 353 before the sight at x 358. Follow the
[alignment](after/aligning-inspect-768x1024.png), [warp refusal](after/waiting-warp-1024x768.png)
and [result](after/complete-768x1024.png). Once [the burn finished](after/complete-1280x720.png),
the pilot saw a 35.4 km gain and 0% throttle, with Open Orbit, Skip,
time warp and both sound choices available.

### Chase and sound

With the same Inspect message at full thrust and sound undecided, the
[800 × 540 view](chase-after/burning-inspect-800x540.png) used 58,579
pixels (13.56%) at tick 3850. The [laptop](chase-after/burning-inspect-1280x720.png)
used 102,526 (11.12%) at tick 3856, down from 154,728. On the smaller
view the ship and sight were clear. In a separate [expanded sound
check](chase-after/expanded.png) Enable sound and Fly silent fitted
below the lesson. Both sound actions, Hide tips and Abort remained
reachable with no overlap.

### Pointer and keyboard

A non-mobile Chromium run started at 800 × 540 with clicks and
keyboard input. Hover stayed over Inspect for each capture at this
size, 1440 × 900 and 1280 × 720. The [desktop firing view](pointer/burning-inspect-1440x900.png)
kept Pause · Escape and all four burn readings visible. On the
[shorter window](pointer/burning-inspect-800x540.png), the [result](pointer/complete-800x540.png)
also showed Maps → Orbit · M above the comparison instruction. It
used 63,389 pixels of the 64,800 allowed. A separate white backing
check shows the [outline](pointer/bright.png) and [tablet panels](after/bright.png).

## Checks and limits

Boat `bx_36ujxfsz` had the same source tree as the assigned checkout
`9688e054`. Only the guidance stylesheet changed in the production build.
`pnpm run bundle`, `pnpm exec prettier --check src/ui/guidance.css` and
`git diff --check` passed. The lead owns the permanent regression.
Disposable Playwright variants of the [cockpit journey](../../../../tests/m6-onboarding/lesson-view.pw.ts)
ran against the local Vite preview with the M6 onboarding configuration
and one worker. Touch runs opened at 320 × 480 and resized the flight
after the input. The pointer run used the larger sizes directly.

The corrected Chromium build passed 21 touch cockpit, two touch chase
and six pointer cockpit measurements. Linux WebKit passed eight touch
cockpit checks through firing and completion at 800 × 540 and all three
main sizes, including the [portrait cockpit](webkit/burning-inspect-768x1024.png).
The [live mask helper](../../../../tests/m6-onboarding/view.ts) held
the same presentation for each pair without pausing. ImageMagick
independently decoded all 23 original and 37 final masks. Their
dimensions and counts at alpha greater than zero matched the browser.

The checks covered the sight, the physical display area, all four
reading positions, flight log text, Autosave paused during firing,
centre and corner hit tests, and a minimum target size of 44 CSS pixels.
Fuel contrast against the brightest backing was 10.59 to 1. The runs
used software WebGL2, Low, DPR 1, standard colours, 14 px base text and
sound undecided. Native devices, larger text, additional safe-area
insets and the combined build remain outside these measurements.
Boat returned 404 for the assigned sandbox after deletion.
