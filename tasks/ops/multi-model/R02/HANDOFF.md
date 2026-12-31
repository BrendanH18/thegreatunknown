# R02 · Steering, Cut and Execute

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

- **For the lead to decide.** After **Add burn**, focus sits on the burn list, so
  the Execute key does nothing until the pilot clicks blank space or focuses
  Execute. This follows the card's rule about other controls, but M05.4's
  exact steps (Add burn, then F) still do nothing. Allowing letter keys from
  buttons and the list would close that gap. Enter should stay excluded.
- If Execute is mapped to Escape, Escape still closes Orbit and never fires.
- Real simultaneous touches were tested only in Chromium's emulation. WebKit
  used a held mouse with a tap. No physical phone or pad was used.
- Settings and the Autopilot button still ignore a second finger. They
  were outside this card.
- With another flight button focused by keyboard, only Cut works. Other flight
  keys stay suspended there, as before.
