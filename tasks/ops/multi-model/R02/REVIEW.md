# V02 · Independent review of R02

**Changes requested.** On-screen Cut leaves full thrust on when the pilot is holding Space or the right trigger. A key that used to select New burn can now arm the current plan instead.

Reviewed `git diff 72d9c781 a450fae7` in a separate checkout. The supplied Boat snapshot has local commit `82ec19f`. Its Git trees for `src` (`2f5b8893`) and `tests` (`d20eeaf9`) match `a450fae7` exactly. I built an independent comparison from `git archive 891ea1c` with the same installed dependencies. Tests use fresh guest profiles, Linux software rendering and local Vite production previews unless specified. Touch and a standard-mapping controller are emulated. Switch activation means a detail-zero DOM click.

## Disposition of the original reports

| Report | Verdict | What changed in play |
| --- | --- | --- |
| M05.1 | Partly fixed | Mouse Thrust then X works, as does Space through a mouse pitch press. The reverse cutoff now fails. See V02.1 and V02.2. |
| M05.2 | Fixed | A second finger changes view once and pauses once while the first holds Thrust. Slower and Faster each emit one command where enabled. |
| M05.3 | Fixed | Escape bound to Cut aborts a countdown over the open tray, including focus on a jet, the toggle and sound controls. |
| M05.4 | Partly fixed | Add burn then F arms the plan inside Orbit. The list still loses a key it uses. See V02.5. |
| M05.7 | Fixed | All 14 momentary controls dim and disable. Their description names Launch. The deck also explains it in view. Focus returns to the flight and Launch restores steering. [Phone after touchdown](landscape-ground.jpg). |
| M10.1 | Partly fixed | Enter on open chart space can execute. In flight it explains how to review the plan. Rebinding still has two exceptions. |
| M03.4 | Fixed | A walking tap requests a step. An orbital tap delivers a bounded burn. Close to terrain a pointer tap gives the hold hint, with the limitations below. |

## Confirmed must-fix

### V02.1 · The Cut button leaves a held key or trigger firing

1. Start Earth at `/play?mode=sol`, open **Controls** and focus the flight view.
2. Hold Space to 100%. While keeping it down, click **Cut** in the steering tray and watch the fuel mass. Repeat with a touch tap and with the right trigger instead of Space.
3. Expect immediate cutoff until the pilot releases and presses again. The repaired build continues at 100% until release. An independent run at 1280 × 800 dropped from 17,971 to 17,883 kg across the click and the following 420 ms. X in the same flight worked. [Desktop after Cut](space-after-cut.jpg).

In `src/ui/controls.ts:116–125,134–142,215–218` pointer steering keeps flight focus and Cut removes only the tray's own contacts. The keyboard or pad still supplies 1 in `src/flight/actions.ts:598–609`. Only the input layer's Cut clears held and fresh thrust and inhibits a held trigger (`src/core/input.ts:170–181,312–335`). The hook in `src/flight/play.ts:179–180` clears the tray in the opposite direction. Route explicit Cut through the same input cancellation from every source. Keep ordinary throttle releases distinct so lifting one of two independent holds does not kill the other. Add real-flight cross-input tests that check fuel after Cut with the original source still held.

At 900 × 625, each engine failed 2/2 click attempts and 1/1 touch attempt with each held input. That is **12/12 failed** across Chromium and WebKit. The original `891ea1c` stopped all 12 as the button took focus. Activating Cut as a switch while holding either source also failed 4/4 across engines, but that particular path already failed 4/4 on the original. [Raw readings](contact/cut.txt) record mass at activation and again 330 ms later. A few kg can change before the first idle presentation, so I also checked the gauge and release.

### V02.2 · Pad Cut is ignored while a steering button or landing slider owns focus

In Earth orbit open **Controls**, tab to **Thrust**, hold Enter to 100%, press and hold East on a neutral standard pad, then release Enter. East should immediately stop the engine. The ship kept firing at 100% until Enter came up, with the button still lit. X in the same setup stopped it on the repaired build. Reproduced once per engine on both builds. A mouse hold and East now work when focus stays in the flight. See [the paired trials](contact/cut.txt).

I also opened the Moon link below on WebKit in a stationary 25 m Rate hover, focused the rate slider, pressed East for 500 ms, then pressed X. Repeated with Thrust focused and with Escape bound to Cut. **4/4** times East left Rate running at about 16%. X and the rebound Escape each stopped it. East worked in both control runs with the flight focused. With a slider focused on the original, East also failed to disengage Rate. [Focus and throttle records](proof/focus.txt).

`src/core/input.ts:163–166,362–365` still gates the entire pad poll on the flight owning focus. Provide a path for emergency Cut over the same safe in-flight controls as X. Keep neutral rearming and dialog guards, and keep other pad commands suppressed while editing.

### V02.3 · The same quick takeover can still destroy the ship by Space or pad

Older behaviour, explicitly left in this candidate. I recommend treating it as a release safety issue.

1. Open `/play?seed=1&body=moon&lat=15&lon=112` at 390 × 844. Pick **Settle −0.5** in Rate, focus the flight and wait for about 24 m of pad gap.
2. Tap Space once, or briefly squeeze and release a previously neutral right trigger. Do not intervene. Compare with tapping the tray's Thrust button.
3. A short, unintended press should leave Rate in control. Instead the mode becomes Manual with the throttle at 0%. The pilot must now recover the descent. With no recovery I got **Hull lost** at 9.97 m/s for Space and 9.96 m/s for the trigger. The tray tap preserved Rate at 0.50 m/s down.

Reproduced in Chromium once per input on each build, both losses on both builds. I used the project's lunar clock to give Space one input sample and the trigger two ticks, with ordinary gamepad polling and no flight-state injection. [Readings](contact/landing.txt), [falling after Space](contact/key-fall.jpg), [same descent after touch](contact/tap-rate.jpg).

`src/core/input.ts:225–227,313–334,358–366` keeps a fresh key for one sample and reads the trigger directly. `src/flight/actions.ts:600–617` treats either sample as takeover. `src/flight/landing.ts:276–287` releases trim. Only the tray uses `src/ui/controls.ts:71–89,127–130`.

Apply the same short-press guard to the *bound thrust action* and right trigger only while a protected computer is flying. Start timing on the edge, honour the trigger's existing dead zone and preserve its analog value. Cancel pending input on release, Cut, loss of focus, touchdown or a stale mode. Keep Cut immediate. Do not delay Manual, normal orbital thrust, walking or docking. This costs at least 100 ms plus sampling latency when trying to save a late approach, changes short intentional override taps and can drop a quick trigger movement. Test emergency holds on both sides of the threshold, resetting after neutral and disabled/rebound inputs. Do not remove the general fresh-key mechanism.

### V02.4 · A second finger cannot Cut from the landing panel

Open the same Moon link at 390 × 844, open **Controls**, hold Thrust with one finger until the landing panel shows Manual and 100%, then tap the red **Cut** beside **Mark** with another finger. Keep the first finger down. This should stop thrust immediately, just as the other Cut button at the left edge of the steering tray does.

The red button did nothing in **2/2** tries on the candidate and **2/2** on `891ea1c` in Chromium with simultaneous CDP contacts. The ship was climbing at 8.15 m/s with full throttle in [the second attempt](two-fingers-cut.jpg). Releasing the first finger stopped it. In the repaired build the tray Cut worked in the same flight. [Pointer and throttle records](proof/deck-cut.txt) show the second pointer hit the correct button and delivered down and up, with no compatibility click.

WebKit also failed **2/2** attempts on each build with a mouse hold plus a touch tap on the deck Cut. A simulated switch click on the deck Cut did stop the engine in both builds but left Thrust lit until mouse release. This was **1/1** on each build.

`src/ui/landing.ts:102,511` listens only for a click, the same underlying issue as M05.2. Use the shared secondary-touch handling for this emergency control and clear the tray's contact when the deck issues Cut (`src/flight/play.ts:393–394`). Keep simultaneous steering from silently restarting thrust.

### V02.5 · Selecting New burn by name arms the current burn

Swap **Execute** with **System map** (N). In Earth orbit press M, set the time to 600 s and prograde to 20 m/s, and click **Add burn**. The Planned burn list now has focus on Burn 1. Type N to go to **New burn**. The list should keep keys that select an item, per the R02 follow-up in TRIAGE.

**2/2** on the candidate, once per engine, Orbit closed and the flight said **Burn armed · alignment and thrust at 1×**. In Chromium on `891ea1c` the selection changed to New burn and the plan stayed disarmed. The probes used a valid persisted swap, verified by the live shortcut. [Paired Orbit records](proof/orbit.txt).

`src/ui/orbit.ts:455–465,469–488` reserves digits and navigation keys but misses the native list's letter search. The builder mentioned this exception. It has a direct flight consequence. Keep at least keys matching option names with the focused list, including N and B, and cover this alongside the positive F test. Double Enter after Add did **not** arm a burn.

## Minor findings

### V02.6 · Escape is advertised as Execute but always cancels

Swap Execute with Pause. Add a burn as above, click the open area of the chart, and press Escape. The game should keep Escape safe and tell the pilot it is unavailable for Execute. The button exposes `aria-keyshortcuts="Escape"`, yet Escape simply closes the chart. Reproduced **1/1** on Chromium. `891ea1c` also closed it, without the new shortcut advertisement. [Orbit records](proof/orbit.txt).

`src/ui/bindings.ts:85–97` permits the action swap. `src/ui/orbit.ts:474,510–512` excludes Escape but advertises it unconditionally. Keep cancellation and refuse or explain the conflicting swap. Honour existing saved layouts without advertising a shortcut that cannot work.

### V02.7 · Manual first outlives the assist and labels a live engine

In the [phone Rate hover](switch.jpg), send a switch click to Thrust, then within 2.5 seconds send one to the deck's Manual and one to Thrust again. The first click correctly leaves Rate engaged. The second Thrust click fires for 100 ms and stops, but the button still says **Manual first** through the burn. The [event trace](proof/assist.txt) shows “held,Manual first,Manual,100.0%” during the real-time pulse. Reproduced **1/1** in real time and **5/5** after a switch click followed by a pointer hold in Level, Rate, Approach, To orbit and Descend and hover in WebKit. The earlier build lacks the hint.

In [Descend and hover at 844 × 390](landscape-descend.jpg), Manual first fits but there is no Manual control on screen. There are Cut and Disengage. Advice should name a control available here, and the active button should go back to Thrust when control changes. In `src/ui/controls.ts:60–69,116–129,188–191`, only the 2.5 s timer or another hint replaces the advice.

### V02.8 · WebKit keeps firing while only the secondary mouse button is down

In Earth orbit use the left mouse button to hold Thrust. Press the right mouse button, release the left, move a few pixels and wait 500 ms before releasing the right. Expected the primary release to end the burn. WebKit still showed a lit Thrust button and 100% power until the final button came up. The candidate consumed 33 kg between the two readings. This is an unusual chord but a real release problem. Reproduced **1/1** in the real flight on each build and in the WebKit tray fixture. The Chromium fixture stopped normally. [Mouse and interruption records](proof/release.txt).

`src/ui/controls.ts:135–162` watches for pointerup, cancellation and capture loss. A mouse pointer may stay active until the last button comes up. Check for loss of the primary button on pointermove as the view drag does in `src/core/input.ts:230–234`.

## Review of the tests

- The waits in `tests/e2e/target-view.spec.ts:168–171` and `tests/e2e/touch-abort.spec.ts:84–88,159–163,187–190` are reasonable for **held** input. They keep the existing action order, fuel and immediate release checks, after a press that has already satisfied the 100 ms minimum. Abort stops the guided burn while a pilot can still be holding manual thrust. The waits don't prove the separate tap case. The independent tray and walking tests do exercise short taps. The missing interaction is Cut while the *other* input is still supplying throttle. A tray-only unit test can't catch V02.1.
- `tests/e2e/field-flight.spec.ts:116–121` checks movement and a return to rest after the new step. The landing-deck tests measure duration, rapid repetition and cancellation. Polling the final stop after a normal tap is justified. A cancelled pointer should still stop at once, which the separate interruption test asserts synchronously.
- `tests/e2e/manual-coast.spec.ts:245` changes only this test's time allowance. Its assertions still require the drift warnings, cutoff and the second Rate handover. The flight includes two long coasts, multiple program transitions and sustained braking with at most eight ticks per rendered frame.

I would keep the six-minute allowance for this one test on shared software graphics. I did **not** reproduce a three-minute timeout. The time doubled on both revisions with two workers, and the change in the controls did not cause a consistent slowdown. The longer allowance buys headroom on busy runners. The exact six-minute figure is discretionary. [Timings](proof/tests.txt) for the separate comparison follow.

| Rate above Approach range | `891ea1c` | `a450fae7` |
| --- | --- | --- |
| Chromium, one test at a time | 58.6 s | 56.3 s |
| WebKit, one test at a time | 31.7 s | 30.8 s |
| Chromium, both revisions concurrently on two vCPUs each | 2.0 min | 2.1 min |

All six passed with the test's own timeout on each revision. These are extra runs outside the requested group totals.

### V02.9 · Minor test gap · Three Orbit cases silently bind F

Pass each of the new test settings from `tests/e2e/orbit-lesson.spec.ts:500–528` to `resolveBindings`. Expected the test keys to be effective. **3/3** of Digit1, ArrowDown and End instead resolve Execute to KeyF. The layout accepts swaps of existing codes only. Those three codes have no owner and the additional Scan → Enter swap gives Execute the old scan key in `src/core/settings.ts:50–60`. The tests pass even if the navigation guards disappear. The settings behaviour is the same on `891ea1c`, which lacks these tests.

Use the available Digit0 swap and assert the actual `aria-keyshortcuts` before exercising it. The [resolver output](proof/bindings.txt) and [live Orbit checks](proof/orbit.txt) show that 0 stays local to the list but works from the summary. Keep ArrowDown and End as normal navigation checks, or exercise the filter directly in a unit test if it is meant to support future bindings.

## What happens in flight

### Holds, pauses and takeover

- [Control dispatch](proof/tray.txt) shows exactly one action each for tap, click, Enter, Space, repeated Enter while held and detail-zero click on Pause, Change view, Faster and Slower in both browser fixtures. The real-flight and simultaneous-contact tests check the flight as well. An established manual hold survives Change view and phone rotation. Pause and resume, Flights, Settings, Orbit, lost capture, a cancelled pointer and a lift outside the original target cleared it. One slow frame in the rotation series still displayed 100% after the contact went dark. Two isolated repeat lifts reached 0% with unchanged fuel over the next 1.7 seconds each. I did not reproduce a continuing burn there.
- In independent WebKit flights a quick tap preserved Level, Rate, Approach, To orbit and Descend and hover. A subsequent switch click preserved each mode. A sustained press took over at 100%, and release reached 0%. The Descend and hover test was at 40 km during Lower periapsis. I also engaged Autopilot's separate Climb to orbit program just above the lunar surface. It survived a tap and switch click and yielded to a hold. In the Enceladus survey plan at 3.564 km a tap left guidance armed and a hold took over. Above 9 km it surrendered immediately as intended. In both the low survey and high descent, a switch click on Cut then a switch click on Thrust gave a usable pulse and returned to 0%. The text lag in V02.7 also occurred in both flights. [Assist and timing records](proof/assist.txt).
- During the wait, choosing Manual preserved its hover trim and cancelled the old request. Pad Cut left the motor off. Holding through contact from a 0.12 m pad gap cancelled the request, with no blast at touchdown or on relaunch. On altered Moon save fixtures, 0.86 kg of fuel ran out during the wait and 2.4 kg ran out under the hold. In both cases the ship came back to stable support and the control cleared. [Ground and station records](proof/ground.txt).
- In headed Chromium I detached Playwright, opened a new tab with the desktop keyboard and returned. I released Space or the mouse while away, or kept a simulated trigger held throughout. The [page recorded hidden and visible](proof/release.txt) for each trip. All three returned to 0% and the mass stayed constant on a second reading.
- **Deliberate safety trade-off.** Any new physical key or pointer cancels a pending takeover (`src/ui/controls.ts:234–237`, as specified in INTERFACES). Pressing V 11 ms into a hold in Rate changed the view and left Rate in command even after another 500 ms of holding. The lamp went dark. A fresh hold took over. A switch click on view, without a key or pointer press, kept the hold alive. I would narrow this to actual interruptions if simultaneous view or steering inputs are meant to be usable during emergency takeover. This is a recommendation about the stated rule.

### Known Manual hazard

**Manual already has a separate throttle setting.** In the Moon descent from V02.3, choose Manual at about 24 m. The panel sets hover power to 16.2%. A quick tap on Thrust now says **Hold to thrust** as requested. The press also replaces that setting. Releasing leaves 0.0%, and no intervention cost the ship at 9.95 m/s. Once each on the candidate in Chromium and the original in WebKit. [Manual after the tap](contact/manual-tap.jpg), [candidate telemetry](contact/landing.txt), [original telemetry](proof/assist.txt).

This complies with the decision to allow immediate Manual control (`src/ui/controls.ts:127–130,147–162`, `src/flight/landing.ts:276–287`). It is not a new takeover regression. I would tell the pilot “Trim off” when this happens. Restoring throttle after a release would conflict with the requested immediate stop and needs a separate decision.

### Keyboard, movement and return

- In [Orbit](proof/orbit.txt) F stayed local in the prograde number field. The planner has no free-text input. Ctrl, Shift, Alt and Meta with F and a synthetic repeat did not arm a burn. A plain F after Add and a virtual Execute click each worked. I checked Enter twice on Add in the planner and again in the lesson. The comparison note, review button and model note kept the key, and virtual Execute reached countdown from consent. This checks DOM focus and activation, without assuming a particular screen reader's speech.
- From a 0.7° Moon landing with Thrust focused, WebKit returned focus to the canvas at Settling. The title and accessible description changed from “Gear settling · Wait to launch” to “Landed · Launch to steer”. The open phone panel visibly names Launch, which matters because there is no hover on a phone. A fresh hold after launch reached 100% and released to 0%. The 0.8° saved site also started disabled. A restored berth stayed docked with Space and X. Depart, Move clear and Close station restored ordinary thrust.
- On foot four quick taps ended at 2.7 m walked and 0.0 m/s. A tap during W left the pilot moving at 2.0 m/s until W came up, then 0.0 m/s. These distances use the test clock, so they test stopping and overlap rather than the physical distance of a 150 ms real-time step. On a second walk I faced the ship, returned, boarded and launched from the 0.8° slope. Thrust again went to 100% and returned to 0% on release.
- I cut two short powered hops on that slope 24 and 27 ticks after Launch. The ship fell back onto the gear, settled without a visible upward rebound and reached Landed each time. The deck could report Settling one presentation before the tray dimmed. Focus went back to the canvas, the gear cut the engine, and both fresh launches accepted and released full thrust.
- I found no persistent listener or resource leak in the changed paths. The Orbit and flight listeners have disposal signals. Button timers are bounded and stale stops check the contact map. I did not profile heap growth over extended runs.


## Automated coverage and limits

The [run summary](proof/tests.txt) lists the files, engines, durations and skips. I ran the related groups against the supplied build on Boat. The first browser launch attempted to start more than one Vite preview with the same development listener. I discarded that launch and ran the shared-listener suites in sequence, with two workers inside the main suite. I used separate ports for the independent old and new builds.

| Group | Result |
| --- | --- |
| Vitest, `src/core`, `src/ui`, `src/flight` | 646 passed in 58 files |
| Vitest, landing, contact, survey, approach, pilot and port groups | 387 passed in 16 files |
| `tests/m8-input` | Chromium 10 passed, WebKit 9 passed and 1 skipped |
| `tests/landing-deck` | Chromium 79 passed, WebKit 79 passed |
| control-tray, gamepad, landing-controls, landing-holds, orbit-lesson, compact-flight, touch-abort, target-view, target-view-touch and pause-credits | Chromium 100 passed, WebKit 97 passed and 3 skipped |
| field-flight | Chromium passed in 2.6 minutes, WebKit passed in 1.1 minutes. Both walked to an outcrop, restored the autosave on a second browser profile and boarded. |

**1,409 passed and four skipped** in the requested groups. The four WebKit skips require Chromium's simultaneous touch or safe-area emulation. Their Chromium counterparts passed.

**Limits.** I used browser events and an emulated standard pad. I did not use an actual phone, controller, assistive switch or screen reader. I checked takeover during Descend and hover and flew a Rate hover, without waiting for the full descent program to reach its final hover. I did not fly every Autopilot program, produce an actual bounce, exhaust all bindings or model a system-level interruption of the device. The one delayed gauge sample is the only unresolved observation from the interruption trials.

**Shutdown confirmed.** Boat reported `bx_gj9v36bp` stopped at 2026-12-31 07:16:30 UTC. The candidate source and tests were clean on the sandbox. The only additions in the review checkout are this report, eight screenshots and local evidence records under R02. Nothing committed, pushed or published.
