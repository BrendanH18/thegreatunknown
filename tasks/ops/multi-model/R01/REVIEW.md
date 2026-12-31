# V01 independent review of R01

**Verdict — changes needed.** The landing cue can move Cut thrust into the
former position of Close. The first-flight lesson also loses its predicted
and measured gains. Both regressions reproduce in the running game.

Reviewed `9c2cb596..b9e47b78` in Boat `bx_t8dfq7ew`. The sandbox source
and test trees matched the repair. The earlier build used the identical
pre-repair source tree from `891ea1cc`. All browser checks used fresh local
profiles or the named repository saves. No production services were used.

## Original findings

| Finding | Result | What the pilot can do |
| --- | --- | --- |
| M03.1 | **Partly fixed** | The [Moon objective at 360×640](V01/moon-360.jpg) and its first control agree. Other directions omit Maps and some open panels retain an obsolete path. |
| M03.2 | **Partly fixed** | All five panels now indicate hidden actions at the three original phone sizes. The cue clips and moves landing controls on a smaller landscape phone and sometimes signals nonexistent content. |
| M03.3 | **Fixed** | Engage a Moon flight at 360×640. Disengage measures 60.2 px inside 70.2 px and a centre tap disengages, in both engines. The old game measured 60.2 px inside 50 px. |
| M06.1 | **Partly fixed** | The reported warp, view, map, settings and pause icons, Graphics selection, switches, Done and all four native Orbit ranges are visible. Light forced colours still obscure the speaker glyph and plot scale. |
| M06.3 | **Fixed** | After Fly silent → Skip → Maps → Orbit, the heading and primary Return to flight remain visible. Replay and Return have 44 px targets. The second row at 360×640 and 390×844 leaves the editor usable. At 844×390 both buttons fit on the first row. Also checked 820×1180 and 1366×768. |
| M06.5 | **Fixed** | Exactly one visible Maps button matches the exact accessible name Maps at 1920×1080, 1366×768, 820×1180, 390×844, 844×390 and 360×640. |

## Must-fix

### 1. The landing cue puts Cut thrust where Close was

At 568×320 open lunar practice through Flights → New & saved flights →
Landing → Practice landing → Start flight, or use
`/play?seed=1&body=moon&lat=15&lon=112`. In Rate assist scroll the control
bank to [Field log](V01/landing-end.jpg), note the centre of Close, then
[scroll back up](V01/landing-top.jpg). Close and Cut should stay in place
and the whole Close target should work.

With More visible the panel ends at x=204, while Close spans x=184–228.
Tapping its centre at (206,111) hits the canvas and leaves the deck open.
The centre that worked at the bottom, (181,111), now hits **Cut thrust**.
A real tap there changed Rate assist to Manual at 0.0% thrust. Reproduced
in 2/2 engines, Chromium and WebKit. The nonshrinking cue competes with
four minimum-width controls in a clipped header. See
[`landing.ts:97`](../../../../src/ui/landing.ts#L97) and
[`landing.css:17–21, 60–61, 177–184`](../../../../src/ui/landing.css#L177).

### 2. A steady lesson update deletes the burn explanation and result

Start tutorial → Scan Earth → Collect dust → Open Orbit → Use 10 m/s →
Add burn. Wait a moment. Review burn → Show control → Execute next burn.
After the burn open Orbit, then Return to flight. The predicted gain should
remain through comparison and the measured gain and Moon instructions
should remain through completion.

The live region first contains “This burn would raise it by 35.4 km.”
The next update leaves only the definition of apoapsis. Completion similarly
replaces “You raised your apoapsis by 35.4 km” and the Maps → Autopilot
direction with [“Finite thrust can differ from the ideal preview.”](V01/lesson-complete.jpg)
The chart still shows 400.0, 435.4 and 435.4 km and the burn succeeds.
The comparison failed in 2/2 engines at
[`burn.pw.ts:100`](../../../../tests/m6-onboarding/burn.pw.ts#L100).
The same test passed on the earlier Chromium build. I followed the entire
flight independently in Chromium once and saw the missing result in Orbit
and at all seven subsequent HUD sizes, including both sides of each breakpoint.
[`lesson.ts:245–259`](../../../../src/ui/lesson.ts#L245) builds the full
explanation. [Lines 334–337](../../../../src/ui/lesson.ts#L334) compare
and overwrite it with the shorter input on the next unchanged frame.

### 3. Some phone directions still start with a hidden control

At 390×844 in Chromium the pilot needs **Maps → Autopilot**. These are
directions to open a menu, distinct from status messages about an already
engaged program.

| How to reproduce | Observed | Source |
| --- | --- | --- |
| Open `/play?seed=42&body=moon`, then Flights → Missions → Ground truth. Accept it. | The [summary](V01/ground-truth.jpg) says “use Autopilot → Change altitude” in both the offer and active mission (2/2). The active step and HUD correctly begin with Maps. | [`missionBrief.ts:404`](../../../../src/game/missionBrief.ts#L404), [`missionPanel.ts:122, 134–135`](../../../../src/ui/missionPanel.ts#L122) |
| Resume [the archived solar coast](../../../../tests/fixtures/archive/mars-solar-12900.txt) and wait for Flight recovered to clear. | The persistent visible and spoken status text says “Autopilot · Review course in Fly to…” (1/1). Opening Survey guide on the phone gives the correct path. | [`guide.ts:561`](../../../../src/game/guide.ts#L561), [`readings.ts:69–71`](../../../../src/ui/readings.ts#L69) |
| Resume [the Stormwatch docked flight](../../gameplay-repair/G16/evidence/stormwatch.json) and select Quote high orbit. | “Two-body tug · Skip the coast, then use Autopilot → Fly to…” (1/1). The station writes this hint directly. | [`portPanel.ts:63, 580`](../../../../src/ui/portPanel.ts#L580) |

### 4. The lesson allocates a media query every frame even after Skip

Wrap `window.matchMedia` before loading the game and count calls and unique
returned objects for the 1199 px / 510 px query only. Remain on Scan Earth
for 20 frames, then repeat with only Replay lesson visible. Both samples
produced 40 distinct lists in 40 calls (0.52 and 0.60 ms total inside
`matchMedia` on Boat). Unchanged text and layout should reuse a query.

To separate the two callers I also drove the real `createHud` through 60
unchanged updates spaced 1/60 second apart after warm-up. All three runs
sampled the objective 10 times. Without the lesson there were 10 distinct
lists. With either offer or replay there were 70 in each run. The objective
is throttled, the lesson adds one per update. This is a measured allocation
rule violation. The timing does not demonstrate a frame-rate problem.
[`readings.ts:61–67`](../../../../src/ui/readings.ts#L61) evaluates the
default before the text guard. [`index.ts:818–825, 1032–1062`](../../../../src/ui/index.ts#L1032)
and [`lesson.ts:334`](../../../../src/ui/lesson.ts#L334) call it even for
“Scan Earth” or an empty note. Reuse a live query and refresh the complete
explanation when its inputs or the layout change.

## Minor

### 5. At tablet widths the objective names an unlabelled icon

With the Moon objective visible, resize from 1199×768 to 1200×768 or
from 1200×510 to 1200×511. The first step should still name a visible
label. The instruction switches to Autopilot but the 44 px button is an
[icon alone](V01/tablet-1280.jpg). WebKit reproduced this at 1200×768,
1200×511, 1280×800 and 1319×768 (4/4). The label returns at 1320×768.
The shortcut works and Maps remains labelled.
[`hud.css:907–921`](../../../../src/ui/hud.css#L907) and
[`readings.ts:61–66`](../../../../src/ui/readings.ts#L61) use different
limits for the label and button.

### 6. Directions in open panels can outlive the layout

Open the active Ground truth mission or the solar coast's Flights → New &
saved flights → Survey guide at 1366×768. Resize to 390×844 without closing.
Both panels kept the desktop Autopilot path while the shortcut was hidden
(2/2 panels, Chromium). Changing Rank → Active or reopening the guide
restored Maps. The opposite resize kept the longer path. The open panels
should update with the HUD. See [`missionPanel.ts:134–135, 454–467`](../../../../src/ui/missionPanel.ts#L134),
[`surveyGuidance/index.ts:75`](../../../../src/ui/surveyGuidance/index.ts#L75)
and [`journeyPanels.ts:187–192`](../../../../src/flight/journeyPanels.ts#L187).

### 7. More sometimes indicates content the pilot cannot scroll to

* In lunar Rate assist at 320×480, scroll the tools all the way to Field
  log. More stays visible in 2/2 engines. The tools are at 233 + 46 = 279
  px and the readings fit. [`landing.ts:205–209`](../../../../src/ui/landing.ts#L205)
  selects the outer 173/170 px deck even though its overflow is hidden.
* In New & saved flights → Landing, scroll to the top at 360×640 and
  enlarge to 360×670. More creates 19 px of overflow by occupying 21 px
  itself. Scroll to the bottom once and the same content fits at 654/654
  px, scroll position zero, with the button about 20 px higher. Repeated
  twice per engine (4/4). The cue should hide once the underlying content
  fits. See [`flightMenu.ts:114, 425`](../../../../src/ui/flightMenu.ts#L114),
  [`flightMenu.css:124–131`](../../../../src/ui/flightMenu.css#L124) and
  [`readings.ts:84–89`](../../../../src/ui/readings.ts#L84).

### 8. Two light forced-colour details remain difficult to read

In Chromium emulate forced colours, choose light and Fly silent. The
[speaker](V01/sound-light.jpg) uses a black glyph over its own dark
`rgba(8,27,44,.925)` circle at both 1366×768 and 360×640 (2/2). The button
behind it is white. In Maps → Orbit the [2000 km scale](V01/orbit-light.jpg)
is still `#d6e9fc` on white at 1366×768 (1/1). Both should contrast with
their immediate backgrounds. Dark mode is legible. See
[`flightSound.css:75–84`](../../../../src/audio/flightSound.css#L75),
[`flightSpace.css:1620–1627`](../../../../src/ui/flightSpace.css#L1620)
and [`orbitPlot.ts:164, 348–353`](../../../../src/ui/orbitPlot.ts#L348).

### 9. Two browser tests pass with their original defect intact

Run the three new specs against the earlier game with only the Maps name
and label layout restored by a browser hook. The Orbit test now fails on
its intended hidden heading. The following two checks should also fail.

* [`flight-menus.spec.ts:130–152`](../../../../tests/e2e/flight-menus.spec.ts#L130)
  passes (1/1 Chromium) with “Target Earth” at exit. It never surveys,
  collects or asserts the objective. The earlier game still produced the
  wrong path in a complete flight.
* [`autopilot-hud.spec.ts:253–275`](../../../../tests/e2e/autopilot-hud.spec.ts#L253)
  passes twice in Chromium. [The fixture](../../../../tools/autopilot-hud/fixture.ts#L70)
  has a plain `.tgu` and zero lessons, so the
  [`.with-entry` plus offer/replay rule](../../../../src/ui/flightSpace.css#L791)
  never applies. Its 55.6 px text fits in 65.6 px even with the old CSS.
  Test the actual flight after Skip, where the old label overflows.

## Coverage and limits

* In both Chromium and WebKit with touch, fresh homepage → Play now →
  Fly on my own → Fly silent → Scan Earth → Collect dust → Select target →
  Moon. After the log cleared, **Maps → Autopilot → Fly to… → Moon** fit
  on one line in the status region in all 6 runs at 360×640, 390×844 and
  844×390. Following those words reached Engage, then Disengage worked.
  Resizing across both breakpoints changed the live HUD as expected.
  No doubled Maps, clipped Moon path or misleading prefix on the engagement
  log, Far Lantern obstruction or Stormwatch fuel refusal appeared.
* Scrolled Orbit with manual Prograde 10 and tutorial edit, Landing,
  Two bearings, Upgrades and the lunar controls. Checked Add burn and the
  updated editor, Practice landing, Accept mission, Heat shield and Field
  log. Rechecked tabs, empty Reports, folding, rotation and 200% root font
  size. Pixel-sized text limits what the last check exercises. No focus
  or tap interception by the cue itself, sustained flicker or retained
  detached panels was observed. Chromium weak references cleared after
  disposal and collection. WebKit emitted one ResizeObserver notification
  warning on a deck resize with no repeat loop or visible failure.
* Checked keyboard focus, disabled buttons, selected preset, toggle
  changes and native range controls under light and dark Chromium
  emulation. Inspected status text and accessible names. Native Windows
  themes, actual speech output and physical devices were outside this run.
* `pnpm test src/ui/` passed 156/156 in 15 files. The seven requested
  Playwright specs (atlas-route, autopilot-jump, autopilot-station,
  chart-reuse, flight-access, manual-coast and system) passed 23/23 WebKit
  and 22/23 Chromium initially. Chromium manual-coast:242 reached its
  180 s timeout advancing the clock at line 313 and passed unchanged on
  rerun in 2.0 minutes. All 46 cases therefore passed at least once.
* The three added browser cases passed 6/6 across both engines. Against
  the earlier source both new unit checks failed and all three browser
  cases failed first on the Maps lookup in Chromium. The isolated label
  check above distinguished what they actually protect. The separate
  existing finite-burn comparison failed on R01 in both engines.

## Recheck of 727985f1

**Verdict — changes needed.** Close and Cut are safe again and the lesson
keeps its result. Two issues block approval. The landing cue disappears
behind the deck edge on a short phone, and a resize error intermittently
fails the existing WebKit burn test.

Checked the changes since `b9e47b78` against the matching source and test
trees in Boat `bx_xt3sksg5`. The earlier handoff describes the first repair.

| Earlier finding | Recheck |
| --- | --- |
| 1. Close moves onto Cut | **Fixed.** At 568×320, Close stayed at (181,111) and Cut at (137,111) through scrolling. Tapping the former Close position closed the deck and left surface assist on in Chromium and WebKit. |
| 2. Erased tutorial result | **Fixed.** Both engines retain the predicted and measured 35.4 km gain. I also kept [the completed lesson](V01-727985f1/lesson.jpg) open through seven chart sizes and seven HUD sizes. The number stayed put and the directions changed correctly. |
| 3. Three missing Maps directions | **Fixed.** Ground truth offer, summary, active step and HUD, the recovered Mars solar coast and the Stormwatch high-orbit quote all include Maps at 390×844. |
| 4. Per-frame media queries | **Fixed.** One list for the whole tutorial through 60 Replay frames, including all resizes. The chart uses one separate forced-colours query. |
| 5. 1200–1319 px label mismatch | **Fixed.** The Moon path starts with Maps at 1200, 1280 and 1319 px. At 1320 px the direct label is visible. The height switch works at 510/511 px in both engines. |
| 6. Stale open directions | **Fixed.** Mission, Survey guide and high-orbit quote switched both ways without closing or changing tabs. |
| 7. False cues | **Fixed at 360×670** in four resizes across two engines. **Partly fixed at 320×480.** The cue now hides at Field log, but its text is also invisible at the top. A separate size still produces unnecessary scrolling. |
| 8. Forced colours | **Speaker fixed. Scale partly fixed.** At 360×640 and 1366×768 the speaker now contrasts in both themes. A fresh plot has a readable scale, but it keeps the old ink when the theme changes. The light theme also loses a body label. |
| 9. Ineffective tests | **Both fixed.** With only the Maps name and label restored in the browser against `891ea1cc`, Chromium failed the [actual text fit](../../../../tests/e2e/autopilot-hud.spec.ts#L288) and the [actual Moon instruction](../../../../tests/e2e/flight-menus.spec.ts#L148). Both tests pass on the repair in both engines. |
| Existing finite-burn comparison | **Partly fixed.** The numerical and wording assertions now pass. Chromium passed once. WebKit failed once and passed two unchanged reruns. See B below. |

### A. Must-fix — short phones lose the landing cue or part of the control row

Open `/play?seed=1&body=moon&lat=15&lon=112` and let Rate assist settle.
Keep the controls at the top, then open Auto. The pilot should see More
whenever actions are below the fold and have a full row of touch targets.

* At [320×480](V01-727985f1/landing-320x480.jpg) the deck ends at y=474.
  The 21 px cue begins at y=470. Only its top edge fits, with none of its
  lettering visible. Opening Auto clips the entire cue. The tools still
  have 317 px of content in 46 px. Reproduced in 2/2 engines. The
  [new test](../../../../tests/e2e/landing-controls.spec.ts#L227) passes
  because a clipped element can have a visible CSS box. Check its actual
  intersection with the deck and the controls' hit area.
* At [320×568](V01-727985f1/landing-320x568.jpg) only 31 px of each
  44 px mode button fit in both engines. Chromium also exposed only 27 px
  at 360×550. The pre-repair game exposed all 44 px at both sizes. The
  centres remained tappable. During ten held Rate and Auto presses over
  five sizes I saw no cue transition or button movement before release.

The [nonshrinking row](../../../../src/ui/landing.css#L178) takes space
that the [short portrait height rules](../../../../src/ui/landing.css#L417)
already reserve for readings and the minimum control row.

### B. Must-fix — changing the Orbit cue inside its observer can fail WebKit

At 880×540 start the lesson, scan, collect and open Orbit. Enter 11 for
Prograde, use Show control, correct it to 10 and promptly tap Add burn.
The comparison should appear without a page error. WebKit emitted
“ResizeObserver loop completed with undelivered notifications.” The
[existing error handler](../../../../tests/m6-onboarding/burn.pw.ts#L14)
failed the test at the [preview capture](../../../../tests/m6-onboarding/burn.pw.ts#L99)
in 1/3 regular runs. The lesson can continue in the game.

In three quick instrumented reproductions the editor measured 435 px
when the [observer](../../../../src/ui/readings.ts#L104) hid More.
The [forecast row](../../../../src/ui/orbit.css#L15) then needed one
less line, growing the [observed editor](../../../../src/ui/orbit.ts#L139)
to 453 px. All three raised the error. Keeping the cue out of layout
with a test-only CSS override gave 0/3 errors. Three extra runs without
observer instrumentation and three with a short delay also gave 0/3 each.
This is timing-sensitive. I saw no sustained flicker or lost burn.

### C. Minor — the landing cue can create its own overflow

In the same lunar hover, resize from 1024×540 to 1024×610 while at the
top. All tools fit without a cue. Instead More leaves 299 px for 313 px
of content. Scroll to the end once and the same content fits at 313/313,
scroll position zero. The header moves down 7 px. Repeated 2/2 times in
each engine. [The height subtraction](../../../../src/ui/readings.ts#L106)
only applies to a descendant of the scroller. The landing cue is a
[sibling of the tools](../../../../src/ui/landing.ts#L205).

### D. Minor — light forced colours obscure Earth and chart ink goes stale

In Chromium at 1366×768, enable light forced colours and open Maps →
Orbit. [Earth is black on the dark core](V01-727985f1/orbit-light.jpg)
in 2/2 fresh light openings. [The scale colour](../../../../src/ui/orbitPlot.ts#L175)
also paints [the name over the fixed dark gradient](../../../../src/ui/orbitPlot.ts#L223).
Keep contrasting ink for that surface. With Orbit still open, switch
from light to dark or the reverse. The [scale disappears](V01-727985f1/orbit-theme-change.jpg)
because the [cached drawing](../../../../src/ui/orbitPlot.ts#L115) keeps
the prior colour. Reproduced in both directions with the ordinary game
clock. Resizing or reopening restores contrast.

### Other checks and integration notes

* Six focused unit files passed 85/85. The corrected Moon and Disengage
  tests and the landing header test passed 6/6 across Chromium and WebKit.
  The [compact Maps label](V01-727985f1/maps.jpg) uses 12 px type inside
  a 44×44 px button at 320×480, 320×568 and 360×600. Corners hit the
  button and centre taps opened the picker in both engines.
* I created and disposed six sets of the real mission, survey and port
  panels. All 18 listeners used abort signals. Only the three live
  panels received a width change and none received changes after disposal.
  In 27 forced-colour plot draws I counted 27 computed-style reads
  totalling 4.97 ms including colour resolution. No further reads in
  steady 30-frame samples or in normal colours. These are Boat timings.
* I checked the [adapter](../../../../src/ui/readings.ts#L85) against
  61 literal or template occurrences and four phrases from the other
  repairs. No doubled Maps or incorrect status substitutions appeared.
  Keep the raw instruction and adapt it on display and breakpoint changes.
  Use the exact form `Autopilot → …` for navigation. The other recognised
  forms are `in Autopilot`, `Autopilot · Review…`, `Autopilot · Check…`
  and `Autopilot for …`. Only the arrow form strips an existing Maps
  prefix on desktop. Do not prefix engagement, warp or interruption status.
* **R03** (`6950336a`) already uses the recognised Earth return arrow
  path. **R06** (`07acde60`) should keep “Autopilot off · Re-engage …”
  and “Disengage Autopilot” as status and direct action copy. **R07**
  (`69955206`) needs attention on integration. Its engine warning uses
  the recognised Moon path, but the [upgrade confirmation](../../../../src/ui/journal.ts#L128)
  writes the detail directly into both the paragraph and its accessible
  description. Adapt both together on open and resize, or use the
  universally available Maps → Autopilot path there. This is a source
  integration note. The three other repairs were outside the tested build.
