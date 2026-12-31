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

# Third pass · A tap on Thrust no longer ends an assist

Built on `2b0b77c4`. Tested on Boat `bx_3pynz3c4` with software graphics.
This replaces the first remaining risk of the second pass and its note about
switch presses near the ground.

## What changed

- While Level, Rate, Approach, To orbit or an Autopilot descent flies the ship,
  a press on the **Thrust** button takes over only after 100 ms. A shorter tap
  changes nothing and shows **Hold to thrust**. The button lights at once.
- The same holds within 5 km of the ground for any other autopilot program or a
  guided burn. A tap does not burn there, so it must not end them either. This
  is a small addition to the card.
- In Manual, Thrust starts at once, also with a set hover throttle. Cut never
  waits.
- These cancel the wait: lifting, a cancelled or lost pointer, any other finger
  or key press, Cut from the pad, a menu or dialog, pause, touchdown and lost
  focus. The assist is checked again before the takeover. A lift queued behind
  a slow frame goes first.
- **Switch press.** Under an assist it changes nothing and the button reads
  **Manual first** for 2.5 s. A switch pilot chooses Manual, or Cut, and then
  each press gives its 100 ms burn as before. This was the simplest safe
  answer: a switch cannot show that it means a hold.

The changes are in [controls.ts](../../../../src/ui/controls.ts) and
[index.ts](../../../../src/ui/index.ts). No flight code changed.

## Results

On `2b0b77c4` all seven new tray tests failed in Chromium, as they should. On
the final source:

| Check | Result |
| --- | --- |
| Unit tests, whole project | 3454 passed, 3 skipped |
| Lint, format and type check | Clean |
| Input probe in Chromium, Chrome and WebKit | Passed |
| Chromium, 14 flight and HUD specs | All pass. Three failed at first, see below |
| WebKit, 9 flight and HUD specs | All pass, 3 skipped. Two failed at first, see below |
| manual-coast, WebKit | 5 passed |
| m8-input, both engines | 19 passed, 1 skipped |
| landing-deck, both engines | 158 passed |
| flight-access, flight-menus, shutter, impact-alerts, flight-warnings, target-view and touch-abort, both engines | 104 passed |
| First flight lessons (m6-onboarding `flights`), both engines | 16 passed |
| field-flight, both engines, run alone | 2 passed |

### Failures in this run, and their causes

- **Three older Thrust tests** failed: recenter in target-view, and `real flight
  · thrust` and `abort rejects` in touch-abort. They lift Thrust sooner than
  100 ms and expect the engine off at once, but since the second pass such a tap
  burns for 100 ms. Repeated on `2b0b77c4` they fail there too, so **that commit
  broke them**. The second pass corrected only one place in touch-abort: the
  busy sandbox had stretched every other press. On a quiet machine such as CI they fail nearly every time. They now hold
  for 100 ms, and passed 40 of 40 repeats. The game code did not change for this.
- **port-flight** stopped before its flight with "Mismatched release inventory".
  I had copied the new bundle to that test directory without its inventory file.
  With the right file it passed, 2 of 2.

### The lost flight and a real takeover

- The case that lost the ship: 24 m up in an assisted descent, one tap on
  **Thrust**. On `2b0b77c4` the tap switched to Manual. Now the assist stays on
  and the ship lands. [Screenshot after touchdown](landed-after-tap.png).
- Holding **Thrust** takes over in Level, Rate, Approach, To orbit and
  Descend and hover, and the flight then follows the button.
- From press to a full throttle gauge, Chromium took 159 to 198 ms in Rate at
  21 ms frames, and 108 to 381 ms at about 100 ms frames. WebKit took 190 to
  269 ms. Manual took 4 to 11 ms in Chromium and 15 to 54 ms in WebKit. The
  button lights at once in both cases, so the takeover reads as immediate.
- In the probe with real input events, no press shorter than 100 ms ever took
  over, even when its lift arrived up to 62 ms late.

An earlier version counted with `setTimeout`. Real holds then took 430 to 510 ms
here, because timers run late behind a busy flight. The wait now counts frames.
All results above are for the frame version.

### Quick tap with the Space key and the pad (not changed)

Both still end the assist at once. Tested in Rate about 25 m up. The clock ran
fast, so the sizes are approximate.

| Tap | What happened |
| --- | --- |
| Space, 0 ms | Manual, engine off, 3.5 m/s down at 21.6 m |
| Space, 60 ms | Manual, engine off, thrown up to 35.5 m, then falls |
| Pad trigger, 60 ms | Manual, engine off, 2.2 m/s down |
| Pad trigger, 200 ms | Manual, engine off, 0.9 m/s down at 28.9 m |

A keyboard or pad pilot can still lose the ship the way the button did.

### "Rate above Approach range" in manual-coast

The test is right, but its 3 min limit was too short for this software renderer.
It really takes 1.3 to 2.6 min in Chromium and 0.6 to 1.0 min in WebKit,
depending on the load. On busier sandboxes it passed 3 min, on the old build
too. Only this limit changed, to 6 min.

## Remaining risks

- The Space key and the pad trigger still end an assist on a quick tap.
- 100 ms is short. A slow tap of 100 to 200 ms still drops the assist, and the
  ship then falls without power.
- The wait ends on a frame, so a slow device takes over a few frames late.
- Another finger or key within the first 100 ms cancels the wait. The pilot must
  press Thrust again.
- A Manual hover with a set throttle still loses it on a Thrust tap.
- Stop rotation from the pad does not cancel the wait when an assist refuses it.
- Touch was emulated. No physical phone or pad was used.
- Docking buttons still ignore quick taps.

# Fourth pass · Astra's review (V02)

Built on `a450fae7`. Tested on Boat `bx_9drdhpwv` with software graphics. This
replaces the third pass's notes on Space, the pad, "Manual first" and cancelling
a wait with any other key or finger.

## What changed

- **V02.1, one Cut.** Every Cut now also goes through `cut()` in
  [input.ts](../../../../src/core/input.ts), which lets go of a held key and
  trigger until each is released and pressed again. The tray calls it, and so
  does the landing panel, which no longer drops held steering. Letting go of one
  of two holds is not a Cut and leaves the other firing.
- **V02.2, pad Cut beside a focused control.** The pad is still read there, for
  Cut only. Text fields, lists and dialogs keep it out, as for the key. The pad
  must be neutral once before it cuts, and again before it flies.
- **V02.3, one 100 ms rule.** Thrust button, bound key and trigger share
  `createGate` in [takeover.ts](../../../../src/core/takeover.ts). `helm()` in
  [actions.ts](../../../../src/flight/actions.ts) says who flies. The trigger
  keeps its dead zone and level.
- **Set throttle.** Manual with a throttle set is protected by the same rule. A
  tap leaves it running, a hold takes over.
- **V02.4.** Cut on the landing panel uses the shared second-finger handling.
- **V02.5.** The burn list keeps the letters of its items' names, typed one after
  another within a second. F after Add burn still arms the burn.
- **V02.6.** Orbit no longer offers Escape as Execute, and Settings says why when
  the swap is made.
- **V02.7.** The advice for a switch is now **Cut first**. "Manual first" no
  longer helps, because Manual can keep a protected throttle. Cut is beside
  Thrust in every mode. The advice goes out as soon as someone else flies.
- **V02.8.** A mouse hold ends with the primary button.
- **V02.9.** The Orbit tests use swaps that take effect and check the shortcut.
  Arrows and End cannot be bound, so they are plain navigation checks.
- **What cancels a waiting press.** Release, Cut, lost focus, pause, a dialog,
  touchdown and a change of mode. Looking around, steering and other keys do not.
  If steering leaves nothing to protect, thrust starts at once.

## Tests

[cut-thrust.spec.ts](../../../../tests/e2e/cut-thrust.spec.ts) flies every Cut
against every source of thrust, reads the fuel with the source still held, and
checks that a new press fires. Above the Moon that is six Cuts (tray tap, tray
switch, X, pad, panel tap, panel switch) by six sources (Space, trigger, finger,
Enter on Thrust, Rate, set throttle). In orbit it is four Cuts by Space and
trigger. The finger and the tap are two real contacts in Chromium, and a mouse
hold with a touch tap in WebKit.

### Before and after

All of these pass now. On `a450fae7`:

- cut-thrust in WebKit: 16 of 18 fail.
- cut-thrust in Chromium: every finished matrix row but one fails, and so do the
  pad beside the slider and the short Space and trigger presses.
- Burn list with N or B as Execute, and Escape as Execute: fail in both engines.
- Mouse hold with a second button: fails in WebKit, passes in Chromium.
- Burn list with Enter or 0 as Execute: pass, now also proving the swap took effect.

The two that pass in WebKit on the old build are guards: the set throttle row and
letting go of one of two holds. The old Chromium run used the first version of
the matrix and was not completed.

### Counts on the final source

- Chromium: 94 passed across control-tray, cut-thrust, gamepad, landing-controls,
  landing-holds, touch-abort, target-view, target-view-touch, compact-flight and
  autopilot-hud. orbit-lesson, manual-coast and pause-credits had 33 passes and
  three failures, explained below.
- WebKit: 126 passed, 3 skipped and one failure, explained below, across all of
  those files.
- landing-deck: 79 passed in each engine. field-flight: 1 in each.
- `tests/m8-input` in both engines: 19 passed, 1 skipped.
- Units: 3,462 passed, 3 skipped, in 310 files.
- ESLint, types, Prettier and the input probe pass.

Failures on the way, all since passing:

- Two new Orbit tests, KeyN and Escape, had mistakes of their own in the first
  Chromium run, and Escape in the WebKit run. Corrected, the affected group passed
  14 of 14 across both engines.
- One pause-credits test lost its trace file in Chromium because another run was
  started in the same directory. It passed 4 of 4 alone.
- 20 unit tests with a hand-made `document` failed because the panel's Cut now
  listens on the document. Their stand-ins gained event methods. No assertion
  changed.
- 13 `install-browsers` tests failed only inside the network namespace used to
  separate runs. They pass outside it.

## Remaining risks

- A slow tap of 100 to 200 ms still drops the assist, and the ship then falls
  without power. The wait follows frames, so slow devices take over late.
- Only the Thrust button says "Hold to thrust". A tap of Space or the trigger that
  is held back shows nothing.
- **Cut first** makes a switch pilot give up the assist before pressing Thrust.
- The landing panel's Cut now leaves held steering alone and acts on finger lift.
- The pad must be neutral once after focus moves before it can cut there.
- Docking buttons still ignore quick taps.
- Touch, pad and switch input were emulated. No physical device was used.

# Fifth pass · Recheck of 95c6e484 (V02.10 to V02.13)

Built on `95c6e484`. Tested on Boat `bx_4ncgwcry` with software graphics. This
replaces the fourth pass's **Cut first** advice, its rule that a computer letting
go drops a waiting press, its one-second letter buffer in the burn list, and Cut
on finger lift in the landing panel.

## What changed

- **V02.10, advice for a switch.** A switch press on Thrust still changes nothing.
  It never advises Cut. It says what stays on:

  | Flying                        | Label                   |
  | ----------------------------- | ----------------------- |
  | Rate with a speed set         | Rate on, use Zero rates |
  | Rate in a hover, or no button | Rate stays on           |
  | Level                         | Level stays on          |
  | Approach                      | Approach stays on       |
  | To orbit                      | To orbit stays on       |
  | Descend and hover             | Descend stays on        |
  | Guided burn below 5 km        | Guidance stays on       |
  | Other program below 5 km      | Autopilot stays on      |
  | Manual with a set throttle    | Throttle stays set      |

  In Rate the press also scrolls Zero rates into view. Advice uses a smaller font
  so that every label fits the 44 px button.
- **V02.13.** `helm().watch` now counts the pilot's own orders, a pause and a
  touchdown. A computer that lets go or hands over by itself no longer drops a
  held press.
- **V02.11.** Contact with the ground retires a held key, trigger and button. So
  does Launch, for a press made while already on the ground.
- **V02.12.** The burn list keeps every letter in its items' names.
- **Panel Cut.** `flightContact` in [touch.ts](../../../../src/ui/touch.ts) acts
  on contact, once per press. A touch can no longer be cancelled by sliding off.

## Tests

New in [cut-thrust.spec.ts](../../../../tests/e2e/cut-thrust.spec.ts): a pilot
with one switch flies seven modes at 320 × 568 with 1.5 s per selection, following
the label four times. Rate, Level, Manual and Approach start 2 m above the Moon.
Others cover panel Cut on contact, a hold across 5 km and a hold through
touchdown. orbit-lesson adds U and R as Execute.

On `95c6e484` all 15 new browser cases fail in Chromium and WebKit. Following
**Cut first** from Level or from a set throttle ends the flight there.

On the final source:

- Eight flight groups (cut-thrust, control-tray, gamepad, landing-controls,
  landing-holds, touch-abort, orbit-lesson, compact-flight): 108 of 108 in
  Chromium. 105 passed and 3 skipped in WebKit.
- landing-deck: 79 in each of Chromium, WebKit and Firefox.
- m8-input: 28 passed, 2 skipped, in the same three engines.
- Units: 3,471 passed, 3 skipped.
- ESLint, types and Prettier pass.

These counts include reruns. Both touchdown tests failed in the main runs, because
their first version froze the browser clock in a way that WebKit undid and was too
slow in Chromium. The final version passes in both engines and was rerun alone.
`tests/m8-release/evidence.test.ts` failed once in the full unit run beside the
browsers, and passed 4 of 4 alone. The cause was not traced.

## Remaining risks

- Descend and hover was flown only just after engaging, 40 km up. The guided burn
  was flown while coasting at 1×. Neither ran to its end.
- In Rate the ship keeps sinking until the pilot selects Zero rates. From about
  1.8 m with a 1.5 s scan it stopped at 0.75 m.
- Above 5 km a switch press still takes over from a guided burn at once.
- A hold when a computer lets go within the first 100 ms fires at once.
- A set throttle still survives pause and resume, as decided.
- No physical switch, pad or phone was used.
