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
