# R01 · Phone and layout repair

Findings M03.1, M03.2, M03.3, M06.1, M06.3 and M06.5, plus everything the
independent reviews of `b9e47b78` and `727985f1` found.

- **Base:** `891ea1cc`
- **Branch:** `t3/r01-opus-more-hint`, on top of `727985f1`
- **Builders:** Gemini Neon (`b9e47b78`, `727985f1`), Claude Opus 5.6 (the
  "More ↓" hint and chart ink)
- **Boat:** `bx_a3tsujk8`, then `bx_dfb34jhe` for the press repair, both
  stopped after the checks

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
- It is 14 px high and clipped to that size, so it catches no press outside
  what the pilot sees.
- It catches its own presses (`attachScrollCue` in `src/ui/readings.ts`). A tap
  or click turns 80% of a page, at once under reduced motion. A drag or swipe
  moves the panel with the finger, also where the tag sits beside the
  scroller. Nothing underneath hears any of it. Focus, held keys and a held
  Thrust stay as they were.
- After a press the tag holds its spot, unseen, for 500 ms. The second tap of a
  double tap therefore cannot press the control that the first one uncovered.
- On phones and in windows under 450 px high the landing deck has a constant
  11 px foot for the tag (`--foot` in `src/ui/landing.css`). 6 px come from the
  empty margin below the deck and 5 px from the gap above it. **Auto**,
  **Modes**, **Launch** and the **+** key keep 44 px, less at most 3 px at
  one corner. The North speed at 683×384 is clear too.
- Orbit's forecast row and compact lesson rules are back to their original
  form, because the hint no longer lives there.

The hints in Autopilot, the pickers and the station panel are unchanged.

### Speaker beside the view button

In windows over 1080 px wide and up to 510 px high the toolbar kept its wide
spacing, while the speaker assumed the compact one. The view button covered
23 px of the speaker. The compact spacing in `src/ui/hud.css` now also applies
up to 510 px high. `891ea1cc` has the same fault, so R01 did not cause it.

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

The two landing pictures show the tag before it caught presses and got its
foot. This one compares `a7f9c0f7` with the finished repair:

![The landing deck at 320×480 and 683×384, and the toolbar at 1280×480. After, Auto and the North speed are clear of the tag, and the speaker is clear of the view button.](press-and-foot.jpg)

![Orbit at 880×540. The old hint wrapped the forecast onto a second line. The new one floats over the editor.](orbit-880x540.jpg)

![Orbit opened in ordinary colours, switched to a light forced theme, then to a dark one. Before, the scale keeps its old ink and vanishes on white.](forced-colours.jpg)

![The hint in the Flights menu, missions and upgrades.](panels-after.jpg)

Earlier pictures still apply to the [Maps label](hud-360x640.png), the
[Disengage button](disengage-360x640.png) and
[settings in forced colours](forced-settings-1366x768.png).

## Tests for the press repair

`pressCue` in `tests/e2e/scrollCue.ts` taps, clicks, drags up and slides off
the tag with real input, plus a wobbling tap and two finger swipes in Chromium.
It records every press or value change outside the tag and compares the focus.
`expectCue` now requires the tag to catch the press, and that every button in
full view keeps 44 px beside the tag or 40 px above it.

| New or changed test | `a7f9c0f7` | Now |
| --- | --- | --- |
| Real landing flight at 390×844 and 844×390: Rate targets, Level throttle, double tap at the end, Thrust held by key, mouse and (Chromium) a second finger | Fails in both engines | Passes in both |
| Landing hint and button targets at eleven sizes | Fails at nine sizes. The tag is not due at 1024×610 and 1280×800 | Passes |
| Landing tab, missions and upgrades | Fails | Passes |
| Orbit hint and presses | Fails | Passes |
| Orbit at 390×844 with the tag over the enabled **Execute**: a press on the tag never executes, a press beside it does | Fails | Passes |
| Speaker and view button at 844×390, 1024×480, 1280×480, 1320×510 and 1320×511 | Fails | Passes |

The held Thrust steps come late in the flight test, so I also ran them alone on
`a7f9c0f7`. They fail there in both engines, because the panel does not turn.

Type check, lint, Prettier and all 157 unit tests under `src/ui` pass.

| Suite | Chromium | WebKit |
| --- | --- | --- |
| landing-controls | 14 | 12, 2 skipped |
| orbit-lesson | 17 | 16, 1 skipped |
| flight-menus | 5 | 5 ¹ |
| landing-holds | 9 | 9 |
| compact-flight | 7 | 7 ² |
| landing-flight | 7 | 5, 2 skipped |
| practice-landing | 3 | 3 |
| tests/landing-deck | 78 | 78 ³ |
| tests/port-deck | 19 | 19 |
| tests/m6-sound/layout | 1 | 1 |

1. My new check first pressed the missions tag at 360×640, where the mission
   fits and no tag is due. It now presses at 320×480.
2. The first WebKit run had four failures because the dev server it needs was
   not running.
3. In the last run one walking test (`expedition.pw.ts:425`) failed when the dev
   server did not deliver a module. The suite had passed in full before that and
   did so again afterwards.

No existing assertion or time limit was loosened. `landing-deck` was what ruled
out a tag on top of the last row: 19 of its cases per engine failed until the
deck got its foot. The suites ran with sandbox configs without traces, with
`m6-sound` headless. The long onboarding flights were not run here.

## Tests for the first correction (`9076346a`)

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

- Outside the landing deck's foot, the hint covers the last 14 px of whatever
  is at the panel's bottom right. Part way through a scroll it can cross a line
  of text or the end of a wide button, such as **Execute next burn**, until the
  pilot scrolls on. The rest of the button still works.
- For 500 ms after a press that reaches the end, the hint's spot ignores presses.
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
