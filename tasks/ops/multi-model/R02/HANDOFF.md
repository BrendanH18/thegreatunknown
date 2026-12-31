# R02 · Steering, Cut, Execute and quick taps

Repairs M05.1, M05.2, M05.3, M05.7 and M10.1 (the same fault as M05.4).
Built on `72d9c781`, whose source matches `891ea1cc`. Tested on Boat
`bx_7g4xvkaq` with software graphics.

## What changed

- **M05.1.** Pressing an on-screen steering button with the mouse no longer
  takes focus from the flight, so held keys, V, X and the pad keep working.
  The Cut key now works from any focused flight button or slider, with or
  without Shift. Text fields, lists and dialogs keep the key, and a focused
  button keeps Space and Enter. After a cut by key or pad, a Thrust button
  still under the mouse or a finger goes dark
  ([input.ts](../../../../src/core/input.ts), [controls.ts](../../../../src/ui/controls.ts)).
- **M05.2.** Pause, Change view, Slower and Faster use the same `flightPress`
  as Recenter. Each acts once for a tap, second finger, click or key press.
  Sliding off cancels. Keyboard focus stays on the button after a key press.
- **M05.3.** When Cut is mapped to Escape, the tray leaves that key alone.
  Cut also comes before the sound menu. Default Escape is unchanged.
- **M10.1 / M05.4.** In Orbit the bound key presses **Execute next burn** when
  that button is enabled and visible and nothing else has focus. It also works
  when Execute itself has focus. It ignores repeats and modifiers. In flight
  it arms nothing and gives the next step: "Plan a burn in Orbit first",
  "Open Orbit to review and execute your burn", "Burn already armed", or how
  to release the autopilot or landing controls.
- **M05.7.** The 14 momentary controls are disabled while the ship is landed
  or the gear is settling, with "Landed · Launch to steer" or "Gear settling ·
  Wait to launch" as tooltip and accessible description. Held contacts are
  released and focus returns to the flight. They come back on liftoff.
  `landing.ts` is untouched. [Before](../M05/groundthrust.jpg), [after](landed.jpg).

One addition: a focused **Resume** on phones was dark text on dark
(contrast 1.06). A keyboard pilot already met this on the old build. The new
Pause handling exposed it in an existing test, so `hud.css` has one new
`:focus-visible` rule. **R01 is editing the same stylesheet.**

`createHud` returns one more method, `releaseThrust()`, called from `play.ts`.
`INTERFACES.md` records the new behaviour. No saves, stored keys, links,
physics or landing guidance changed.

## Results

On the old code all three new unit tests failed, as did every new steering, Cut and Orbit
browser test in Chromium and WebKit (the two-finger flight is Chromium only).
Two of those tests were then corrected. Cut on Escape was rerun on the old
build in Chromium and left the burn armed. The old-build Execute runs stopped
at missing messages or the missing shortcut attribute, before the key press
itself. M05 and M10 have the direct reproductions of that fault.

With the repairs:

| Check | Result |
| --- | --- |
| Type check, full lint, Prettier on changed files | Pass |
| All unit tests under `src` | 2310 passed |
| Input probe in Chromium, Chrome and WebKit | Pass |
| gamepad, control-tray, landing-controls, orbit-lesson, compact-flight, touch-abort, target-view, target-view-touch in Chromium and WebKit | 130 passed, 3 skipped, 3 failed. The 3 were mistakes in two new tests. Both pass in both browsers after correction. |
| `tests/m8-input` in Chromium and WebKit | 19 passed, 1 skipped (multi-touch needs Chromium) |
| pause-credits in Chromium and WebKit, after the contrast fix | Pass |
| autopilot-hud, hud-cadence, camera-recenter, landing-holds, manual-coast, entry-instruments, field-flight, port-flight, pause-credits in Chromium | 39 passed, 3 failed, explained below |

- pause-credits: the Resume contrast above, now fixed.
- manual-coast "Rate above Approach range": ran past its 3 minute limit. The
  old build did too, 2 of 2. With a 10 minute limit it passes in both browsers.
- field-flight "walk to an outcrop": failed at 6.9 minutes beside two other
  workers, reporting that sign-in had expired. The test's token lasts
  5 minutes. Alone it passes on the old build and on this one.

compact-flight "mass remains legible" failed once in Chromium during an early
run that I stopped. I lost the reason. It then passed 16 of 16 alone and
in the full run in both browsers.

## Remaining risks

- If Execute is mapped to Escape, Escape still closes Orbit and never fires.
- Real simultaneous touches were tested only in Chromium's emulation. WebKit
  used a held mouse with a tap. No physical phone or pad was used.
- Settings and the Autopilot button still ignore a second finger. They
  were outside this card.
- With another flight button focused by keyboard, only Cut works. Other flight
  keys stay suspended there, as before.

# Second pass · Execute from any control, and quick taps

Built on `f6e2be06`. Tested on Boat `bx_bhchn2re` with software graphics.

## What changed

- **M05.4, finished.** In Orbit the bound key also presses **Execute next burn**
  from the burn list, another button, a slider or a summary, so Add burn then F
  arms the burn. These still keep the key: Enter and Space on any control,
  arrows, Home, End and Page keys, digits in a list, every number field, lesson
  notes and their buttons, and other dialogs. With Execute disabled the key
  does nothing ([orbit.ts](../../../../src/ui/orbit.ts)).
- **M03.4, walking.** A quick tap on a walking button takes one step of 150 ms,
  the same as a switch press
  ([expeditionInput.ts](../../../../src/ui/expeditionInput.ts)).
- **M03.4, Thrust in space.** A quick tap on Thrust burns for 100 ms, the same as
  a switch press. The other steering buttons share the code and behave alike
  ([controls.ts](../../../../src/ui/controls.ts)).
- **Thrust near the ground gets a hint, not a pulse.** Under surface controls or
  within 5 km of the ground, a quick tap changes the button to **Hold to
  thrust** for 2.5 s, in the space of its key label. The engine gives about 10 m/s² with full tanks and 40 m/s²
  when nearly dry, so 100 ms adds 1 to 4 m/s upward. The gear's limit is 2 m/s,
  and the ship falls back with the engine off. [Screenshot](hold.png).

Each pulse runs from the moment of the press. A hold that already lasted that
long ends with the finger. Fast taps restart one pulse and never add up. Each
button has its own pulse, so two fingers do not shorten each other's. Cut by
button or key, pause, menus, dialogs, a cancelled or lost pointer, lost focus
and touchdown end it at once.

`index.ts` passes one more flag to the tray, and `localRange` is now exported
from `landingRisk.ts`. No physics, saves, links or landing guidance changed.

## Results

On `f6e2be06` these new checks failed, as they should:

- Unit: all four new pulse tests. The hint test was written afterwards.
- Orbit: F after Add burn did nothing in Chromium and WebKit.
- Tray: the Thrust tap and pulse-ending tests, in both browsers.
- Walking: the step test in both browsers. In the real flight in Chromium a tap
  on **Walk forward** left "0.0 m walked".

The tests that Enter twice on Add burn, a digit, an arrow and End never arm a
burn pass on both builds. The hint test never ran on the old build.

With the repairs:

| Check | Result |
| --- | --- |
| Type check, full lint, Prettier on changed code | Pass |
| All unit tests under `src` | 2315 passed |
| Input probe in Chromium, Chrome and WebKit | Pass |
| `tests/landing-deck` in Chromium and WebKit | 158 passed |
| `tests/m8-input` in Chromium and WebKit | 19 passed, 1 skipped |
| control-tray, gamepad, landing-controls, orbit-lesson, compact-flight, touch-abort, target-view, target-view-touch, pause-credits in both browsers, four workers | 158 passed, 3 skipped, 9 failed. All 9 pass when run alone, see below |
| field-flight in Chromium and WebKit, alone | 2 passed |
| control-tray (again, final code), autopilot-hud, hud-cadence, camera-recenter, landing-holds, entry-instruments, port-flight, manual-coast in Chromium | 45 passed, 1 failed: manual-coast "Rate above Approach range" ran past its 3 minute limit, as it does on the old build |
| control-tray in WebKit, final code | 13 passed, 1 skipped |

The 9 failures came from a sandbox at a load of 13 on four cores:

- Six ran out of time or stopped on a slow step, and one paused before a slow
  frame had read the tap before it. That one and Cut on Escape then passed 3 of
  3 alone. target-view-touch takes 7 to 9 s alone, against 6 to 8 s before.
- Two were touch-abort. Its simulated finger left Thrust within 100 ms, so the
  stop came after the Abort. The test now holds for 100 ms, like a real press.

Two walking assertions now wait for the step to end. A third, after a cancelled
touch, already failed 1 run in 6 on the old build and now waits too.
The run of nine specs came before the key label was hidden behind the hint.
control-tray was rerun in full afterwards.

## Remaining risks

- **A quick Thrust tap still ends an assisted descent.** The old build does the
  same: tapped at 24 m in Rate, it went to Manual with the engine off and was
  falling at 8 m/s by 3 m. A test ship was lost this way on the new build. The hint and "Fast descent · Rate to
  brake" appear, but the assist does not come back. Ignoring a quick tap there
  would need a change in the flight code. **For the lead to decide.**
- A pulse is timed by the clock, like the switch press. On a device drawing
  only a few frames a second it can come out longer or be missed.
- A quick Pitch, Yaw or Roll tap in space now leaves a slight turn, as a short
  hold always has. **Stop rotation** clears it.
- A switch press near the ground still gives its 100 ms burn, because a switch
  cannot hold.
- Docking buttons share the old behaviour: a quick tap does nothing. M03.4 did
  not name them.
- Letters that would pick a list item by name go to Execute if bound to it.
- Real simultaneous touches were tested only in Chromium's emulation, and no
  physical phone was used.
