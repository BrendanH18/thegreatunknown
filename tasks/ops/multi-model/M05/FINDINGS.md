# M05 · Flying by hand

Reviewed the production build of `891ea1ccd23b971aab9f91694ed4cf4254b1c78d`
in Boat `bx_w4yk2af9`. Fresh guest profiles, low detail, 0.5 render scale.
Tests used the game's controls and readouts. Playwright supplied browser
input, including emulated touch and a standard pad through `getGamepads`.
For timed manoeuvres I used the project's [flight clock](../../../../tests/lunar/clock.ts)
to space inputs in simulation time. No flight state was injected.

## Confirmed

### 1. Broken · Mouse steering blocks Cut and can drop a held throttle

Start Earth Exploration, open **Controls**, hold the on-screen **Thrust**
button with the mouse until the gauge reads 100%, then press X without
releasing the mouse. The labelled Cut key should shut the engine down.
It stayed at 100% until mouse-up. V also left Chase unchanged and
gamepad Start failed to pause in both flight-clock runs. In the
reverse test, hold Space to 100%, then press and release the on-screen
**Pitch ↑** with the mouse. Pitch should leave throttle alone. It fell to
0% and stayed there with Space still held.

Chromium reproduced the failed cut twice with the flight clock. With
ordinary browser timing, both directions failed once each in Chromium,
Chrome and Linux WebKit. Fuel fell from 17,911 to 17,838 kg after X in Chromium
and from 17,958 to 17,846 kg in WebKit. In each run Space then X without
the mouse cut thrust correctly. [Chromium after X](mouse-chromium.jpg)

[controls.ts:68–72](../../../../src/ui/controls.ts#L68) captures the mouse
but allows the button to take focus. [input.ts:92–94,139–150,183,255](../../../../src/core/input.ts#L139)
resets held keys and pad state on focus change and rejects flight keys
from the button. The HUD only blurs it [after a click](../../../../src/ui/index.ts#L501).

### 2. Broken · A second finger cannot pause or switch camera while thrusting

In Chromium at 390 × 844, start Earth Exploration and open **Controls**.
Hold **Thrust** with one finger to 100%. Tap **Pause** with another,
leaving the first finger down. Expect the flight to pause immediately.
Flight continued at 1× and 100% thrust. The same gesture on **Change
view** left the camera in Chase. Releasing Thrust returned to 0% with
no delayed action.

Using browser-emulated contacts, Pause failed 3/3 and Change view
failed 2/2, including one of each with the browser's own clock.
[The HUD after the tap on Pause](two-finger.jpg) still shows 1× and
100% throttle. The second finger generated pointer-down and pointer-up
on the correct button but no click. A sole tap paused the game or
switched to Cockpit as expected. Under the same two-finger conditions
Cut stopped thrust, Stop rotation engaged Damp, and Flights opened the menu.

[index.ts:686–687](../../../../src/ui/index.ts#L686) only handles click
for Pause and Change view. [The nearby HUD controls](../../../../src/ui/index.ts#L578)
explicitly handle secondary touches on release, and
[Cut](../../../../src/ui/controls.ts#L68) handles pointer-down.

### 3. Broken · Cut mapped to Escape leaves a burn armed

In Earth orbit choose Settings → Key bindings, select **Cut thrust** and
**Pause**, then **Swap** and **Done**. Press M, enter 20 m/s prograde at
the default +60 s, choose **Add burn**, then **Execute next burn**. Open
**Controls** and press the Escape shown on **Cut**. Expected the advertised
cut to abort the burn. It only closed Controls. Guidance continued aligning
with 20.00 m/s left. Reproduced twice by reopening Controls on the same
countdown. The second trial went from [57.8 s](escape-before.jpg) to
[57.4 s](escape-after.jpg). With Controls closed the next Escape aborted,
and X paused, confirming the swap took effect.

[controls.ts:138–143](../../../../src/ui/controls.ts#L138) displays the
binding. [index.ts:522–546](../../../../src/ui/index.ts#L522) always consumes
Escape to close the tray before [input.ts:177](../../../../src/core/input.ts#L177)
can dispatch Cut. The defect is offering a shortcut that cannot work while
its label is visible.

### 4. Broken · The Execute burn shortcut cannot execute a ready plan

In Earth orbit swap **Execute burn** with **Scan** in Key bindings. Press
M, enter 20 m/s prograde at +60 s and **Add burn**. With **Execute next
burn** enabled, press the newly assigned F. It should execute the ready
plan. Nothing happened. Return to flight and press F with the canvas
focused. The log said “Use the orbit planner in free flight”. Repeated
twice on the same valid plan, including after reopening the planner
with focus on a button instead of a selector. Clicking **Execute next
burn** on that plan immediately armed it. X aborted normally. In a
separate profile, default Enter with the canvas focused produced the
same refusal (1/1), while native Enter on the focused button worked.

[bindings.ts:25](../../../../src/ui/bindings.ts#L25) offers the action.
[input.ts:143–149,183–184](../../../../src/core/input.ts#L143) suppresses
bindings in the modal. [orbit.ts:439–450](../../../../src/ui/orbit.ts#L439)
only dispatches Execute from the button. [actions.ts:359–367](../../../../src/flight/actions.ts#L359)
rejects it outside the modal. Native Enter on a focused button is
independent of the configured key.

### 5. Misleading · A tipped lander still gets a speed target when it cannot brake

Open `/play?seed=1&body=moon&lat=15&lon=112`. In the 25 m hover,
hold W for 1.75 s, release and let the ship keep pitching. Select
**Rate** as soon as “Fast descent · Rate to brake” appears. At the
first cue I had 24.5 m clearance, 0.74 m/s down and 62° tilt.
I expected the caution to tell me if the turn would leave too little
room to brake. It changed to “Slow descent to 0.5 m/s” with Vertical
already at 0.0 and the controller reporting “Turning upright · thrust
off”. In the second run the same caution remained at 2.18 m clearance,
8.51 m/s down, 51.4° tilt and zero thrust.

Both attempts ended in a hard landing. Selecting Rate immediately
gave 7.50 m/s surface speed at loss. Allowing 0.27 s to react gave
9.25 m/s. The earlier tilt and drift warnings were valid. With the
same W hold, selecting Rate 0.27 s after releasing W arrested the
descent at 20.7 m. The issue is the late advice. The surface deck
should distinguish impact risk from an ordinary request to slow down.
No change to turn time, thrust limits or crash physics is implied.

[landingRisk.ts:663–668,688](../../../../src/ui/landingRisk.ts#L663)
uses upright hover capacity to suggest Rate and then gives the generic
speed cue in Rate. [landing.ts:869–887](../../../../src/ui/landing.ts#L869)
gives descent advice priority over tilt. In
[landingPilot.ts:179–188](../../../../src/ship/landingPilot.ts#L179)
the low-upright branch holds thrust off and skips the calculation that
would warn of too little braking room.

### 6. Misleading · Landing controls hide the reasons warp and station commands fail

Open `/play?seed=1&body=moon&lat=15&lon=112` and stay in the initial
25 m Rate hover. Click the enabled **Increase time warp** button, press
`]`, or choose **Flights → Space stations**. Expected the restriction to
be explained where the pilot can see it. [Warp stayed at 1×](hover-warp.jpg)
and [the station menu closed](hover-station.jpg), with no visible
explanation. The game wrote “Landing controls · Warp locked at 1×” and
“Finish the landing or climb to orbit first” to the hidden flight log.
Each command failed 2/2 at 1080 × 740. The warp button and `]` failed
once each at 580 × 432 too. Closing the deck while keeping Rate active
made [the warp refusal](warp-closed.jpg) and the station refusal visible
on repeat. **Pace** on the deck worked.

[hud.css:9–12](../../../../src/ui/hud.css#L9) hides the flight log. The
refusals from [actions.ts:496](../../../../src/flight/actions.ts#L496)
and [ticks.ts:224–225](../../../../src/flight/ticks.ts#L224) via
[play.ts:322–323](../../../../src/flight/play.ts#L322) don't pass
the [landing hint filter](../../../../src/flight/actions.ts#L790).
The game correctly prevented both operations.

### 7. Rough · The steering tray offers live-looking jets after touchdown

Open the Moon link above, choose **Settle −0.5** and **Pace 4×**,
then wait for **Landed** and **Launch**. Open **Controls** and
hold Space for half a second. On Earth, after the manual landing
described below, also hold **Thrust** with the mouse. Expected
unavailable controls to be disabled or point to Launch. All 14
momentary controls remained enabled. [Thrust lit up](groundthrust.jpg)
with the throttle still at 0.0%, the fuel unchanged and the ship on its
feet. Reproduced on Earth (1/1 keyboard and 1/1 mouse) and the Moon
(1/1 keyboard). **Launch** worked. The deck correctly explains Launch,
so this is an affordance issue. Keep the protection against accidental
liftoff.

[index.ts:850–855,940](../../../../src/ui/index.ts#L850) locks the
holds when landed but sends only pause to the tray.
[controls.ts:138–143](../../../../src/ui/controls.ts#L138) therefore
leaves those buttons enabled while [landing.ts:542–545](../../../../src/flight/landing.ts#L542)
zeroes all steering until launch.

## Suspected

None retained.

## Preferences

None.

## Coverage

### Manual touchdown, walking and powered liftoff

I flew the final 25 m from fresh Sandbox links of the form
`/play?seed=1&body=earth&lat=0&lon=20`. I switched from Rate to
Manual, used Page Down on throttle for about a ten-point reduction
and chose **Set hover throttle** after 1.57 s. I matched hover every
few seconds, with short additional reductions on Earth as the ship
lightened. No Settle or autopilot on these three descents. The table
gives the last sampled airborne reading before contact and the reading
3.83 s after **Launch**.

| Body, latitude, longitude | Gap | Down | Drift | Launch gap | Up |
| --- | ---: | ---: | ---: | ---: | ---: |
| Earth, 0, 20 | 0.04 m | 0.49 m/s | 0.19 m/s | 8.72 m | 2.98 m/s |
| Moon, 15, 112 | 0.81 m | 1.55 m/s | 0.00 m/s | 9.53 m | 2.99 m/s |
| Mars, 15, 112 | 1.71 m | 1.15 m/s | 0.44 m/s | 9.61 m | 2.99 m/s |

All three settled, held support and enabled **Step outside**. I walked
1.9 m with W, chose **Guide to ship** and **Face target**, walked back
to 6.3 m from the ship, boarded and launched.

On the Moon, Cut from hover and a separate pitch past 90° produced
fast-descent warnings and hard landings. The tilt run went through
“Level to under 5° tilt” and “Reduce drift below 0.5 m/s”. Excessive
drift on Earth at 45, −100 also ended the flight. The loss screen
said “Hard landing · check speed, drift and tilt” and offered **Try
again** and **New flight**.

### Controls

- Against the real input and tray modules in the project's target-view
  fixture, checked all 34 default keyboard bindings, 16 standard pad
  buttons, both directions of all four stick axes and press/release of
  the 14 on-screen steering buttons, including opposing contacts. The
  expected commands reached dispatch. The Execute problem occurs later.
- In the production build, checked manual, damp, prograde, retrograde
  and target with keys and pad, Scan and early Collect, warp
  1× → 2× → 5× → 2×, steering back to 1×, the three map shortcuts,
  armed burns, pause and takeover with W, left trigger or East. Checked
  Change altitude to 600 km, adjustment of the autopilot warp cap, view
  changes, pause, resume and S takeover. Backtick toggled debug. Pad
  South scanned Earth for four data and Back collected orbital dust
  for two resources.
- In lunar Rate, checked all three velocity controls with arrows and Shift,
  pause and resume, hold refusals, manual trim, Z to Level and steering
  back to Manual. Typed flight keys into the Mark latitude field and
  Galaxy filter. They stayed inside the fields.
- In Saturn orbit at phone width, checked camera drag, recenter button,
  zero and double-click, cockpit, Photograph, zoom via keys, wheel and
  pinch, hiding instruments and cockpit, reset and return to paused
  cockpit. Checked sound enable, zero and restored volume, reduced
  motion persistence and key swaps. Changing vertical FOV to 30°
  in Settings carried through to Photograph. No inversion, sensitivity
  or units switch was offered.
- In a second Moon walk I tapped Step outside, cycled sites with both
  shoulders, turned with the right stick, faced the target with D-pad
  up and walked at 4.0 m/s with right trigger and the left stick.
  D-pad down collected a sample 0.7 m from the target. I tapped
  Guide to ship and Face target and paused during the walk back.
  Shift+W brought me within 7.5 m. D-pad down boarded, then Launch
  lifted the ship to 8.54 m at 2.99 m/s.
- Settings and Flights cleared held thrust. I verified real window blur
  and focus in headed Chromium. For tab switches I detached Playwright,
  used the desktop keyboard (Ctrl+T, Ctrl+1) and checked that the page
  actually became hidden and visible. I switched away at 100% with
  Space held and released it in the other tab. In a second run I kept
  the right trigger down throughout. Both returned at 0% throttle.
  A fresh trigger press after neutral produced 100%. I also checked
  Meta, simulated pad disconnect and neutral after pause.
- At Meridian, tested the six docking movement keys, pad stick and
  shoulder inputs, East to brake, Start to pause and resume, Guided
  approach at 16× and Capture. While berthed I tried V, 0, X, P,
  Space, F and `]`. The ship stayed docked. Escape and Start each
  paused and resumed, D-pad down focused Service ship, and Depart
  released the probe at 0.55 m/s.

### Limits

Linux browsers on Boat with software graphics. Touch and pad were
emulated. I checked sound state and controls without assessing speaker
output. The complete binding sweep was at the input layer. Integrated
checks sampled the relevant states and input combinations. I did not repeat every
combination on every browser or fly a manual deorbit from altitude.
