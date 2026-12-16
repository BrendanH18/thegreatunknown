# W9 · Orbit planner legibility

The assignment is at `f8d0ae51:tasks/w9/m8-finish.md`. The private branch
`feat/w9/m8-finish` starts at `2757a7192dc9fb8e348e4d1ec111c96c0f136a6f`.
All product changes are in `78b2a337cc0ef9b975b8495507642082cb6a28d3`,
confined to [orbit.css](../../../src/ui/orbit.css).

At 1280 × 800 the original M6 standard image shows the forecast cutting
through the Paused line after the first prograde edit. The new sidebar
reclaims 36 CSS pixels from vertical padding and margins. T+ can grow
across the row, including when editing a saved burn. At narrow widths
the timeline wraps below it. Compact panels still scroll. The number
inputs, slider targets, offsets, forecast, simulation and save paths are
unchanged. Close-up uses a cool fill, inset outline and bold text when
pressed. The Orbit lesson defines its missing standard action colour,
retains the colour-safe override and uses the active palette for the
compact header rule.

## Reproduction

Use a clean detached checkout on Boat. The new config uses one local
production server and one worker. Both suites use the real controls.
The Moon suite selection excludes the full lunar journey.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec eslint tests/m8-planner --max-warnings 0
sfw pnpm exec prettier --check src/ui/orbit.css tests/m8-planner
sfw pnpm run build
sfw pnpm exec vitest run src/ui/orbitPlan.test.ts
sfw pnpm exec playwright test -c tests/m6-moon/playwright.config.ts --project=desktop --project=phone --output=../draft
sfw pnpm exec playwright test -c tests/m8-planner/playwright.config.ts --output=../planner
```

The logs, raw captures and first failures live under
`/home/user/w9-evidence` on `bx_b4q2mtk9`. The builds used locked pnpm
10.34.5 and the existing package cache. Vite warned about large chunks.
The browser evidence is Linux software WebGL2 with simulated touch.
Native Apple devices, virtual keyboards and zoomed text remain unverified.

## Original stills

The two unscaled PNGs under `m8-planner/` are from passing Chromium
cases on `498c58e12a16df6b8fcd51970aaceb9f15139d51`. Both used the
standard palette, DPR 1 and default sound and quality settings.

- `first-edit.png` (251,829 B). At 1280 × 800 press M, enter 10 in
  Prograde and expose Add burn. The editor stayed at scroll position 0.
- `suggestion.png` (57,112 B). At 568 × 320 use Select target → Moon →
  Open map → Orbit → Moon course → Fill draft. The native T+ value
  `5603.066666666418` used 152.25 of 187 CSS pixels before and after
  focus. Its offset plus the paused reference equalled 21,079,830 s.

## Checks and failure history

- `78b2a337` passed the frozen install, CSS formatting, strict production
  build, six Orbit tests and the unmodified desktop and touch Moon draft
  cases in 2.9 minutes. Both cases cover editing, cancellation and adding
  a burn. The touch case also rotates to 844 × 390.
- `f83ce739` passed all four original colour cases. The first focused
  tests tried Close-up on an already fitted circular orbit and read
  rendered text from the collapsed units note. The corrected checks
  preview a 3100 m/s burn without executing it and read the actual note
  text, preserving the exact departure assertion. The lesson step shows
  Return to flight in the heading. It has no additional shortcut, so the
  test checks the heading and the cue element's computed colour separately.
- `498c58e1` had one Chromium colour-safe timeout with Add burn disabled.
  The cause is unconfirmed. The same unchanged test passed before and
  after. WebKit reported fractional intersection ratios on full-width
  controls. The final test compares all four unrounded DOM edges with
  both the viewport and the editor, requiring zero overhang.
- `20dfb2370cc981d8db88a3c46eedac9afb8ff6ad` passed frozen install,
  scoped ESLint, Prettier, all three strict TypeScript projects, Vite,
  six unit tests and all 12 Chromium and WebKit checks in the planner
  config. Both palettes showed all four rows, the live status, validation
  and enabled Add burn at 1280 × 800 without scrolling. Each slider and
  spinbutton measured at least 44 × 44. At 390 × 844 and 568 × 320 the
  suggested T+ and the longer manual edit had zero horizontal overflow
  or scroll before and during focus. Compact vertical scrolling remains
  available. See `20dfb237.log` for values and widths.
  The same detached revision passed both unchanged draft cases in 2.5
  minutes (`20dfb237-draft.log`). A final Git comparison confirmed no
  changes under `src/` since `78b2a337`.

## Visual inspection and close

I inspected the original desktop and landscape frames. The complete
paused line now sits below the forecast with visible separation. The
time field has room on both sides of the full fractional offset in the
landscape frame. The narrow panel scrolls vertically to later controls.
The lead cleared one serial copy to `artifacts/ops/m8-planner/` in the
primary checkout. The two original files total 308,941 bytes.

Both detached clones were clean. The browser and build processes had
exited and no preview port was listening before the exact stop.
Boat completed and verified generation 101
(`fa08900f-e77d-43f6-ab42-56160ab309e7`) at 21:07:17.195 UTC on
16 December 2026. The exact stop completed at 21:07:17.235 UTC.
