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

## Recheck of a7f9c0f7

**Verdict — changes needed.** The landing cue now fits. A tap on its
lettering can command a climb at nearly the maximum vertical speed.

I reviewed `727985f1..a7f9c0f7` and the updated handoff. The source and
tests in Boat `bx_f9q7v6yk` matched the candidate. I used fresh local
profiles, the production build, and the repository's flight clock for
repeatable holds and burns.

### Must-fix — tapping More can change the ship's flight

1. On a 390×844 touch viewport, open
   `/play?seed=1&body=moon&lat=15&lon=112`. Allow Rate assist to hold the
   ship 25 m above the pad. Keep the landing tools at the top.
2. The [lower right corner](V01-a7f9c0f7/rate.jpg) reads **More ↓**.
   Tap its centre (354,830), as a pilot trying to find the remaining tools
   might. A scroll hint should never control the engine.
3. The deck stays at the top. The vertical target changes from 0.0 to
   **+9.4 m/s in Chromium and +9.5 m/s in WebKit**, twice in each engine.
   The first tap raised the pad gap from 25.0 to 27.6 m in 48 ticks in
   both. Zero rates stopped the demand. A [second tap](V01-a7f9c0f7/climb.jpg)
   commanded the climb again. At 844×390 the same tap at (274,371) set
   +8.9 and +9.1 m/s respectively, once per engine. At 320×480 it opened
   Auto instead, once per engine.

The [cue](../../../../src/ui/scrollCue.css#L20) passes taps through to the
control underneath. The vertical slider's hit area begins above its visible
track. The [input handler](../../../../src/ui/landing.ts#L432) sends a real
rate command. The [test](../../../../tests/e2e/scrollCue.ts#L71) only checks
that the cue itself did not take the press. Check a real tap at the text,
including the ship's target, scroll position and focus. Keep the tag out of
layout and prevent activation of controls underneath it in all five panels.

### Earlier findings

* **A — fixed.** At the same lunar hover I checked Rate and then Auto at
  320×480, 320×568 and 360×550. Both engines expose all 44 px of the
  mode buttons and all of the tag. At 320×480 [Auto](V01-a7f9c0f7/auto.jpg)
  keeps Approach, To orbit and Modes in view. More disappears at Field log.
* **B — fixed in the reproductions.** At 880×540 in WebKit, start the
  tutorial, scan, collect, open Orbit, enter 11 for Prograde, choose
  Show control, enter 10 and immediately add the burn. All three quick
  observer-instrumented runs reached the 35.4 km preview without a page
  error. In the two observed cue changes the editor kept its 459 px height.
  The unchanged WebKit finite-burn test also passed.
* **C — fixed.** Twice per engine I changed the lunar hover from 1024×768
  to 1024×540 at the top of Rate, then grew it to 1024×610. The tools
  immediately fit 313/313 px, scroll offset zero. No tag or header jump.
* **D — fixed.** At 1366×768 in Chromium with the ordinary clock, open
  Maps → Orbit in a light forced theme. Keep it open through
  [dark](V01-a7f9c0f7/dark.jpg), [light](V01-a7f9c0f7/light.jpg), ordinary,
  dark and light. The 2000 km scale changed to white on black and black
  on white without a resize. Earth stayed light on its dark plate. The
  orbit line is still pale in the light theme, as the handoff notes.

### Scroll and layout checks

* In both engines I checked 320×480, 320×568, 360×550, 390×844, 844×390,
  1024×610 and 1366×768, plus 683×384 for the available space at 200%
  page zoom on 1366×768. I used the top, halfway point and end wherever
  scrolling was possible. I also repeated the panel checks with a 200%
  root font. The root changed from 16 to 32 px. The tag stayed 12 px and
  fixed-size HUD text did not double, a known limitation under M06.2.
* **Minor.** In the same Rate hover, at [683×384](V01-a7f9c0f7/north.jpg)
  leave the tools at the top. In both engines the tag covers the lower
  7 px of the North target on the last partly visible row. Scrolling down
  20 px reveals the whole number. At the seven requested sizes the tag
  missed every mode label at the top. In Auto at 320×480, scroll halfway
  (61 px). It crosses “guides” in the help text until the next scroll.
  The separate speed, fuel and warning readings stay clear.
* **Minor.** Finish the lesson, open Orbit, set Prograde to 10 at T+60
  and add the burn. Scroll the editor to the top at
  [320×568](V01-a7f9c0f7/orbit.jpg). The tag covers the value in the
  partly exposed T+ input in both engines. The burn picker and From now
  still show 0:01:00 above it. The number is easy to reach by scrolling.
  At 1024×610 the tag meets the last letter of a partly visible Update
  burn row. These cases share the [14 px sticky overlay](../../../../src/ui/scrollCue.css#L3).
* In the tutorial, Review burn → Show control kept the fuel note and the
  whole 44–50 px Execute button in view at all seven sizes in both engines.
  The tag crossed the last 4 px of the button's right edge on the three
  short portrait phones, clear of the wording. Halfway through the manual
  plan at 390×844 and 1024×610 it overlapped 13–14 px of Execute. I did
  not test firing through the tag. I saw no covered fuel warning or
  Δv refusal with a 50,000 m/s draft. Executing the tutorial closes Orbit.
  During ignition, neither engine showed a tag, a HUD overlap or a touch
  target smaller than 44 px. Both reported the predicted and measured
  gains of 35.4 km after the burn.
* **Minor.** Open Flights → Upgrades at 390×844. At the top the tag
  crosses the end of “thermal model” on the Heat shield card. Halfway
  down (184 px) it obscures the end of the Jump drive level. In Flights
  → New & saved flights → Landing at 320×480 halfway down (114 px),
  it covers the end of “touchdown” but leaves −0.5 m/s readable.
  Reproduced once in each engine. Scrolling on reveals each line.
  In Missions → First light, the tag missed all complete instructions
  at the seven requested sizes. All three menus had 14–15 px button
  labels at 390×844 and at least 44 px control boxes at the sampled sizes.
* In 354 observations per engine across the five panels, the tag
  matched the presence of content below and disappeared at the end.
  No tag covered a whole button's label. The arrow suggests scrolling,
  but the high-contrast rectangle over Auto or a slider looks tappable.
  I did not run a usability study with new pilots.

### Flight controls and directions

* **Minor — a wide, short window can put the camera button over the
  speaker.** Start Earth, Fly silent, skip the lesson and resize to
  1280×480. Tap the speaker centre (934,30). It switched Chase to cockpit
  and left sound options closed, once in each engine. At
  [1320×510](V01-a7f9c0f7/wide.jpg) both engines again hit the camera
  at the speaker centre. The 44 px boxes overlap by 23 px. They were
  separate at 844×390, 1024×480 and 1320×511. At short heights the
  [speaker inset](../../../../src/audio/flightSound.css#L286) stays
  324 px while [tighter navigation spacing](../../../../src/ui/hud.css#L1097)
  ends above 1080 px. These rules predate this repair. I did not run an
  older build for this observation.
* Start Earth, skip the lesson, scan, collect and target the Moon.
  Both engines showed Maps → Autopilot → Fly to… → Moon on every
  requested size except 1366×768, where the direct Autopilot label
  appears. Rotating 390×844 to 844×390 and back kept the path usable.
  It also switched correctly at 1320×510 and 1320×511. I followed
  the directions through Moon, engaged at 360×640, changed sizes with
  guidance active and disengaged at 360×550 in both engines.
* With the Moon selected, the phone Maps label was 11–12 px on a
  44×44 px target. Flights was 12–14 px, objectives 12–13 px, fuel 16 px
  and Maps menu choices 16 px. Disengage had a 70×44 px target on the
  short portraits. At the seven requested sizes no measured HUD targets
  were below 44 px, blocked at the tested corners or overlapping.
* **The solar-resume expectation is fair.** At 1280×800 I measured a
  44×44 px Autopilot icon with a zero-width label and a 92×44 px labelled
  Maps button in both engines. The [test](../../../../tests/m6-onboarding/solar-resume.pw.ts#L17)
  still requires the restored Mars target, hidden guidance and exact
  review instruction. The added Maps prefix names the usable route.

### Tests and limits

* **366 passed, three expected skips, zero failures.** UI units passed
  157/157. Port deck passed 19/19 per engine.
* The five end-to-end specs were landing-controls, orbit-lesson,
  flight-menus, compact-flight and autopilot-hud. Chromium passed 45/45.
  WebKit passed 42 with three expected skips, two safe-area overrides
  and forced colours. All three passed in Chromium.
* I selected burn, guided-view, lesson-active, lesson-view except line 321,
  portrait-guide, solar-resume and venus-return. Campaign, Stormwatch
  and the four line 321 profiles were left to the lead. Both engines
  passed all 42 selected cases, including both Mars resumes and both
  Venus returns. Chromium took 37.5 minutes and WebKit took 30.1 minutes.
* I ran independent groups in parallel, with one worker per group.
  Sandbox configurations reused the servers on ports 4173 and 5173
  and disabled end-to-end traces. I kept the committed time limits and
  test assertions. No native device, Windows contrast theme, production
  pilot or real account was used.
* I stopped Boat `bx_f9q7v6yk` after the final Venus return. `boat info`
  confirmed `stopped` at 09:23:54 UTC on 31 December 2026.

## Recheck of 14536837

**Approve.** At both former failure points the tag scrolled the landing
panel and left the ship in its 25.0 m hover. Neither engine passed a tag
press to a flight control or armed a burn. I found no blocker in
`a7f9c0f7..14536837`. Two minor input issues remain.

### Flight and input checks

* I opened the Moon approach with seed 1 at 15° N, 112° E, chose
  Fly silent and let Rate settle. I tapped (354,830) at
  [390×844](V01-14536837/chromium-hover390.jpg) and (274,371) at
  [844×390](V01-14536837/webkit-hover844.jpg). A tap scrolled 121–122 px
  in a 152 px panel and 116–117 px in a 146 px panel. Single and double
  taps, an 880 ms hold, horizontal and vertical drags, two contacts and rotation
  during a press left vertical speed and drift at 0.00 m/s, the three
  targets at 0.0 m/s and throttle at 16.2%. A 60 px upward drag moved
  the list 60 px. Sliding sideways left it still.
* I switched to Level, opened Controls and held Thrust. Turning the
  panel with [another contact](V01-14536837/chromium-held.jpg) kept
  power at 100%. Releasing Thrust returned it to 0%. Chromium used two
  touch contacts. WebKit used a mouse hold plus a touch tap, and mouse
  input for the long press and drags.
* In the landing panel fixture, the tag took both taps at the end of
  the list, even when transparent. I checked 320×480, 390×844 and
  844×390 with reduced motion in each engine. After 565 ms it no longer
  caught presses. Field log opened beside it during the holdoff and at
  the end after it cleared. I repeated the Field log check at 320×568
  and 360×740. Hiding the deck during a press, then reopening it,
  rotating the viewport or cancelling a drag (Chromium) left the tag
  usable. A 55 px wheel step moved the panel 55 px in both engines.
* At 320×480, 320×568, 360×740 and 390×844, touch and Enter opened
  Auto, returned to Modes, incremented vertical speed by 0.1 m/s and
  issued Launch in both engines. I used the real deck with controlled
  airborne and supported states and inspected the commands. All four
  buttons were 44 px high. Auto, Modes and Launch were fully clear.
* In Maps → Orbit at 390×844, I set T+ to 600 s and prograde to
  10 m/s, added the burn and scrolled Execute to 2 px above the edge.
  [The tag covered](V01-14536837/chromium-burn-overlap.jpg) the last
  56.5 px of the 366 px width and 12–13 px of the 44 px height. This
  exceeds 3 px at that deliberate scroll position. The label and 309 px
  of the full-height button stayed clear. A tag tap scrolled to the end
  without arming a burn. Escape while holding the tag closed the panel.
  After reopening it, [Tab](V01-14536837/webkit-execute-tab.jpg)
  exposed the entire button in both engines. Enter armed a burn, as did
  tapping the same row beside the tag after aborting and reopening.
  This matches the overlap disclosed in the handoff.
* On Earth I tapped the speaker twice, toggled the view and opened
  Flights at 1280×480, [1320×510](V01-14536837/webkit-hud1320-510.jpg),
  1320×511, 1024×480 and 844×390. All three controls worked in each
  engine. The speaker left Chase selected. Only the view button changed
  it to cockpit. At both former overlap sizes the 44 px speaker and
  view targets now have a 5 px gap. All nine points tested on each
  control reached that control.
* At 1280×720 I compared both builds on the same Moon approach and
  simulation tick. The [landing view](V01-14536837/webkit-new-deck720.jpg)
  matched byte for byte within each engine. The 328×502 px deck showed
  the full 313 px control list. The Landing tab, Missions, Upgrades and
  Orbit opened and closed on both builds, with matching dimensions and
  scroll ranges and no unnecessary More tag.

### Minor points

* **A touch just inside + can scroll instead.** At
  [320×480](V01-14536837/chromium-plus.jpg), align the bottom of the
  Rate adjustment row with the bottom of the list. The [11 px
  foot](../../../../src/ui/landing.css#L44) leaves a 3 px overlap across
  the bottom of +. I expected (302,464), 5 px from the right and 4 px
  from the bottom, to increment vertical speed. Chromium reported +
  under that point but delivered the touch to the tag in all three
  runs. WebKit incremented the target. Chromium also incremented it at
  (285,464) and at the centre. The 3 px limit holds geometrically, with
  this exception for actual touch. All 21 Chromium taps inside the tag
  over the + or slider rows went to the tag, with no flight commands.
* **A zoom gesture starting on More can scroll the deck.** In the
  390×844 Chromium fixture, spreading two contacts over the readings
  zoomed the page on both builds. Keeping one finger on the tag and
  moving the other away scrolled 88 px twice at scale 1, with no
  flight command. The [tag claims touch gestures](../../../../src/ui/scrollCue.css#L23).
  On `a7f9c0f7` the same gesture at the old tag issued a 9.4 m/s climb
  command. Starting directly on the slider at three quarters of its
  width issued a 5.3 m/s command on both builds. Control-wheel scrolled
  the panel 40 px on both builds. I tested browser page zoom separately
  in Chromium at 150%, 200% and 250%. At each setting the tag turned
  the page without a flight command.

### Regression coverage and limits

* **257 passed, three expected skips, no failures.** I ran
  landing-controls, landing-holds, orbit-lesson, flight-menus and
  compact-flight on the production build. Chromium passed 52/52.
  WebKit passed 49 with the two safe-area overrides and forced colours
  skipped. All three ran in Chromium. The landing-deck suite passed
  78/78 in each engine.
* I ran all 20 new or changed cases against the previous build.
  All eight entirely new cases failed on that build.
  The source tree matched `a7f9c0f7` and the tests matched `14536837`.
  In total, **18 failed as expected.** Each engine rejected three small-screen
  layout groups, both landing press cases, the speaker overlap, the
  menus case and both Orbit cases. The old panel scrolled 0 px on
  either phone orientation. Tapping the old Orbit tag brought up
  Abort burn in both engines. Only the 1024×610 and 1280×800 layout
  group passed in each engine. Those decks already fit without the tag.
* One Chromium double tap at 390×844 reached blank deck on the second
  touch and focus left the canvas. No flight control reacted. I asked
  for 95 ms between taps but did not record delivery times on that run.
  I could not establish that it fell inside the 500 ms guard. On the
  timed deck repeat at that size, both taps reached the tag within
  121 ms and focus stayed on the canvas. The full game double-tap and
  focus assertions passed.
* I ran independent groups with one worker each. Sandbox configs reused
  the running servers and disabled end-to-end traces. I kept the test
  time limits and assertions. I used the project clock for controlled
  flight probes. No native device or production account was used. I
  did not test true two-finger input, pinch, native cancellation or
  browser zoom in WebKit. I used desktop WebKit for wheel input.
* I stopped Boat `bx_ggjsgjrq` after the Chromium run. `boat info`
  confirmed `stopped` at 10:27:38 UTC on 31 December 2026.
