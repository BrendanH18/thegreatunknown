# R01 · Phone and layout repair

Findings M03.1, M03.2, M03.3, M06.1, M06.3 and M06.5, plus everything the
independent reviews of `b9e47b78` and `727985f1` found.

- **Base:** `891ea1cc`
- **Branch:** `t3/r01-opus-more-hint`, on top of `727985f1`
- **Builders:** Gemini Neon (`b9e47b78`, `727985f1`), Claude Opus 5.6 (the
  "More ↓" hint and chart ink)
- **Boat:** `bx_a3tsujk8`, stopped after the checks

## What the repair does now

### Maps label and directions (M03.1, M06.5)

- The toolbar button is named and labelled **Maps** at every size. Its
  target stays 44 × 44 px. Phones under 360 px wide show the word alone.
- Directions start with **Maps → Autopilot** whenever the toolbar has no
  labelled Autopilot button (up to 1319 px wide or 510 px high), and with
  **Autopilot** otherwise. `adaptAutopilotPath` in `src/ui/readings.ts` does
  this when the text is shown. It covers the HUD, lesson, missions, survey
  guide and the high-orbit tug quote. Open panels follow a resize.
- One shared media query serves all of them. Nothing is allocated per frame.

### "More ↓" hint (M03.2)

One floating tag serves the landing deck, Orbit, the Flights menu, missions
and upgrades. It replaces five separate rows that each took space.

- `src/ui/scrollCue.css` pins the tag to the bottom right of the panel with
  `position: sticky`. A negative margin equal to its height cancels the
  space it would take, so showing or hiding it moves nothing. It cannot
  squeeze a button, create overflow or change a size inside a
  ResizeObserver.
- It is 14 px high. In the landing deck it sits in the empty strip under a
  button's label. Presses go through to whatever is beneath.
- `attachScrollCue` only compares the scroll position with the content. The
  height correction for the old row is gone.
- Orbit's forecast row and compact lesson rules are back to their original
  form, because the hint no longer lives there.

The hints in Autopilot, the pickers and the station panel are unchanged.

### Disengage (M03.3)

The button fits its label at 370 px and below (`src/ui/flightSpace.css`).

### Forced colours (M06.1)

- HUD buttons, the speaker, settings switches and presets, and the Orbit
  sliders use system colours.
- The Orbit scale and the body's outline use the page's text colour. The
  body's name is light ink on its own dark plate, like the Ship and Closest
  callouts, so it reads on a pale chart as well.
- `src/ui/chartSurface.ts` marks the chart for a redraw when forced colours
  or the light or dark preference changes. Nothing runs between changes.
- Ordinary colours draw exactly as before.

### Orbit after skipping the lesson (M06.3)

The heading stays, and **Return to flight** keeps its primary style.

## Before and after

"Before" is `727985f1`.

![The landing deck at 320×480 and 320×568. Before, the hint is missing or cuts the mode buttons to 31 px. After, both fit.](landing-short-phones.jpg)

![At 1024×610 the old hint created its own overflow. After, everything fits and no hint is shown.](landing-1024x610.jpg)

![Orbit at 880×540. The old hint wrapped the forecast onto a second line. The new one floats over the editor.](orbit-880x540.jpg)

![Orbit opened in ordinary colours, switched to a light forced theme, then to a dark one. Before, the scale keeps its old ink and vanishes on white.](forced-colours.jpg)

![The hint in the Flights menu, missions and upgrades.](panels-after.jpg)

Earlier pictures still apply to the [Maps label](hud-360x640.png), the
[Disengage button](disengage-360x640.png) and
[settings in forced colours](forced-settings-1366x768.png).

## Tests

`tests/e2e/scrollCue.ts` compares the hint's lettering with every clipping
ancestor and the screen edge, measures how much of each mode button is
exposed, and toggles the hint to prove that no other element moves.

| New or rewritten test | `727985f1` | Now |
| --- | --- | --- |
| Landing hint, eleven sizes, Rate and Auto (`landing-controls`) | Fails in both engines | Passes in both |
| Flights menu, missions and upgrades (`flight-menus`) | Fails in both engines | Passes in both |
| Orbit hint, eight sizes (`orbit-lesson`) | Fails in both engines | Passes in both |
| Chart lettering and theme changes (`orbit-lesson`) | Fails in Chromium | Passes. WebKit has no forced colours, so it is skipped there |

Measured in Chromium with Rate assist open:

| Size | Hint lettering before → after | Mode buttons before → after |
| --- | --- | --- |
| 320×480 | 1 of 15 px → all | 44 → 44 px |
| 320×568 | all → all | 31 → 44 px |
| 360×550 | all → all | 27 → 44 px |
| 1024×610 | shown although everything fits → hidden | 44 → 44 px |

One existing expectation changed. `solar-resume.pw.ts:17` runs at 1280×800,
where the Autopilot button is an unlabelled icon. It now expects
“Maps → Autopilot · Review course in Fly to…”, the wording the `727985f1`
correction introduced for that width. The other existing onboarding tests
are untouched.

### Results

Type check, lint and Prettier pass. Unit tests under `src/ui`: 157 of 157.

| Suite | Chromium | WebKit |
| --- | --- | --- |
| landing-controls, landing-flight, landing-holds, practice-landing | Pass | Pass |
| orbit-lesson, compact-flight, first-flight, journal | Pass | Pass |
| flight-menu, flight-menu-backup, flight-menu-preserved, flight-menus, menu-refresh | Pass | Pass ¹ |
| mission-flight, mission-atlas | Pass | Pass |
| tests/port-deck | 19 of 19 | 19 of 19 |
| tests/m6-onboarding, 74 cases | Each passed ² ³ | Each passed ² ³ |

The five onboarding failures on `727985f1` now pass unchanged:
`lesson-active.pw.ts:128` and `:250` in both engines and `burn.pw.ts:164`
in WebKit.

1. `flight-menus:131` hung once in `page.goto`, before the game loaded, while
   another browser on the sandbox was being stopped. The whole file then
   passed 5 of 5.
2. Two long flights ran out of wall-clock time with three browsers sharing
   four cores: `venus-return:15` and `stormwatch:30`. Chromium did the same
   in `approach:60` and `:201`. All four passed when repeated with longer
   limits in the sandbox copy only. Three of them finished inside their
   committed limits (13.4, 5.0 and 4.9 minutes). `venus-return:15` took 15.5
   of its 20 minutes, but one step had hit the 650 s limit in
   `tests/lunar/clock.ts`.
3. These are not all passes at the committed time limits. Part way through I
   raised the limits in the sandbox copy: 420 s per test to 30 minutes, longer
   per-test limits to 60 minutes and the 650 s flight wait to 40 minutes. No
   assertion changed, and none of this is committed. It covered the repeats
   in note 2, WebKit `campaign`, and Chromium `lesson-view`, `portrait-guide`,
   `solar-resume`, `stormwatch`, `survey-save`, `campaign` and
   `venus-return`. These took longer than their committed limit:
   Chromium `stormwatch` (28.9 of 20 minutes), `campaign` (27.7 of 20) and
   `lesson-view:321` at two sizes (7.9 and 9.7 of 7), and WebKit `campaign`
   (31.3 of 20). `lesson-view:321` at a third size took 7.0. I put this down
   to software graphics on shared cores, but did not time these flights on
   `727985f1` to confirm it.

`solar-resume:17` also failed in its first WebKit run, on the wording
described above. The suites ran with sandbox configs that start no servers
and record no traces, not with the project configs.

### `compact-flight.spec.ts:177` in WebKit

Not caused by this repair, and not a fault in the game. The test makes 75
layout checks and 100 taps in one 30 s limit, while the project config
records a trace.

| Build | Project config, 30 s limit | Without a trace | With a trace, longer limit |
| --- | --- | --- | --- |
| `891ea1cc` | 2 of 4 failed | 6 of 6 pass, 9–24 s | 4 of 4 pass, 29–40 s |
| `727985f1` | 3 of 5 failed | 6 of 6 pass, 14–22 s | 4 of 4 pass, 33–42 s |
| This branch | – | 6 of 6 pass, 14–25 s | 4 of 4 pass, 33–36 s |

The first column ran while the sandbox was also building. The failed runs
stopped at different steps, and no step in their traces took
longer than 1.7 s. I left the test alone. A 90 s limit would settle it.

## Remaining risks

- The hint covers the last 14 px of whatever is at the panel's bottom right.
  Resting at the top it covers no landing button's label. Part way through a
  scroll it can cross a line of text until the pilot scrolls on.
- The landing readings can scroll on their own on short phones, and the
  journal's records and the mission list have no hint. That is as before.
- The chart redraws when forced colours or the light or dark preference
  changes. Switching between two dark contrast themes changes neither, so
  the scale keeps its ink until the next redraw.
- In a light forced theme the flight path is still pale blue on white.
- The longest onboarding flights have not passed at their committed limits
  on this branch (note 3). Repeat them on a quieter machine or in CI.
- Forced colours were checked in Chromium's emulation, not on Windows.
- When R07 lands, the upgrade confirmation in `src/ui/journal.ts` needs its
  Autopilot directions adapted on open and on resize (from the review).
