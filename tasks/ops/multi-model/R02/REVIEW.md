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

## Recheck of 95c6e484

**Changes needed.** The switch instruction near the ground is the merge blocker. On an otherwise safe descent, following it can cost the ship before the pilot can select Thrust again. The three timing and binding cases below are minor.

I reviewed the delta from `a450fae7` and replayed the original failures. The 31 December Boat snapshot has its own commit `f5357e6`, with identical source and test trees to `95c6e484` (`1da657cb`, `d7a34502`). This section supersedes the verdict and open findings above for that revision.

### Replay

- **V02.1 fixed.** Repeated the Earth orbit checks in both browsers. From 100%, while holding Space or a full trigger, I clicked, tapped or switch-activated tray Cut. All 12 stopped with no further fuel change through a delay and another 30 ticks, with the original input still down. For example, WebKit retained 17,985 kg across the post-Cut readings for Space plus click, and Chromium did too. [Cut readings](recheck/cuts.txt).
- **V02.2 fixed.** East cut the Enter hold with focus on Thrust. East also cancelled Rate from a landing slider. All four trials retained their post-Cut fuel while I kept the original input or focus.
- **V02.3 fixed.** At about 24 m above the Moon, a Space tap and a single trigger sample left Settle running at 16% power and 0.47 to 0.49 m/s down. Touch and switch also left Rate in control. Holding Space gave 100% and releasing gave 0%. [Rate and Manual](recheck/power.txt).
- **V02.4 fixed.** In Chromium two contacts and in WebKit a mouse plus touch now cut the engine from the landing panel with the first press still held. The tray also worked. In Chromium fuel stayed at 17,975 kg for the deck and 17,965 kg for the tray after Cut. A second-finger down and up sufficed without a compatibility click.
- **V02.5 fixed for the original case.** N selects New burn, B selects Burn, repeated first letters stay local, and 0 stays local on the list. 0 still executes from a summary. Enter twice after Add burn left the chart open. F after Add burn executes. V02.12 covers delayed and doubled letters within names.
- **V02.6 fixed.** An existing Escape swap no longer advertises a shortcut in Orbit and Escape closes the chart. The Settings confirmation explains how to use the button instead. See `src/ui/bindings.ts:96–97`.
- **V02.7 fixed for the stale label.** The switch advice cleared at takeover in Level, Rate, Approach, To orbit and Descend and hover. An immediate switch from Rate to Manual can preserve the throttle, which still needs protection. The next switch tap kept that setting and the label cleared with Cut. V02.10 covers the content of the new advice.
- **V02.8 fixed.** In both engines I pressed the right mouse button while holding Thrust with the left, lifted only the left and moved slightly. Power fell to 0%, the lamp cleared and fuel remained unchanged until I released the right button.
- **V02.9 fixed.** The replacement tests use legal swaps for 0, N and B, assert the shortcut that actually loaded and test ordinary ArrowDown and End navigation. The old unsupported bindings are gone.
- **The document changes affecting 20 tests are fair.** The two fixtures gained real EventTarget methods because the landing panel now installs its shared press handler on the document. Both retain the fake elements, settings and original assertions. All eight climb recovery and 12 drift and low-gravity cases passed. These tests check physics and displayed advice. Browser tests exercise pointer delivery.
- **Manual with set throttle is protected.** From Settle, select Manual at 24 m. All four short inputs preserved the 16.2% setting. A hold replaced it with 100% and release left 0.0%. Cut also cleared the setting. The gauges show this accurately. Only the on-screen button explains a short press. A short Space or trigger press gives no explanation and releasing a hold gives no specific warning that the prior setting is gone. This is an advisory gap, with the actual power visible throughout.

### Must fix before merge

**V02.10 · Following the new switch instruction can destroy the ship before the next press.** In WebKit at 390 × 844, start `/play?seed=1&body=moon&lat=15&lon=112`, open Controls, choose Settle −0.5 and wait until the landing panel shows about 2 m of pad gap. Activate Thrust by a switch click (a click with detail zero). The switch should get a way to arrest the descent that does not require dropping the ship between selections.

1. At 1.98 m, descending at the recommended 0.50 m/s on a clear site, Thrust said **Cut first**. I activated tray Cut. Power dropped from 16% to 0%.
2. Allow 90 simulation ticks at 1× for the next switch choice (1.5 seconds). In two attempts, flight had already ended in a hard landing, Hull 0%, before another Thrust press. I used the project's lunar clock with the normal game flight, no injected height, velocity or fuel. The 2.39 m/s in the log is the last displayed approach sample. The [advice at 1.98 m](recheck/switch-advice.png) shows both Cut first and the available Zero rates button. The [next selection opportunity](recheck/switch-outcome.png) shows Flight ended.
3. From the identical approach, allowing only 60 ticks (one second) left 0.67 m at 2.12 m/s down. One pulse narrowly saved the landing. In a separate flight I activated **Zero rates** instead of Cut. It stopped descent at 1.65 m without needing the second press. [The three comparisons](recheck/switch.txt).

The button is giving a direct instruction to a pilot who cannot hold. Even with an immediate Cut this leaves too little time to choose Thrust again. In Rate close to the ground, point to the visible **Zero rates** control, or say that Rate remains on. Outside Rate name an available safe action or the active mode. Keep the switch tap itself harmless and keep Cut available. The original `a450fae7` said **Manual first**. The hazardous instruction is new in `95c6e484` at `src/ui/controls.ts:192–204`. The deck already exposes Zero rates at `src/ui/landing.ts:132,330–334`.

### Minor and staged cases

**V02.11 · Relaunch can inherit a press made before touchdown.** Restore the Moon valley fixture, open the tray and launch. After 28 ticks select Settle, wait until the gap falls to 0.12 m, hold Space or the right trigger through contact and keep holding after stable support. Activate Launch by switch click without moving keyboard focus. In WebKit, once apiece, I saw 0% while the ship settled and then Manual, 100%, 19.2 m/s up within 36 ticks of relaunch. Release cut power both times. Tapping Launch with a key or trigger already down on the initial ground screen gave the ordinary controlled liftoff instead. This requires keeping a second device down through touchdown and relaunch. I would retire held thrust when contact disables the tray and require a fresh press on the new flight. In `src/flight/actions.ts:621–649,690–691` keyboard or pad input can remain live across contact. `src/ui/controls.ts:255–268` clears tray contacts and `src/flight/play.ts:393–407` clears the physical holds for Cut or boarding transitions. [Launch, touchdown, berth and walking](recheck/states.txt).

**V02.12 · A repeated letter or a pause inside a burn name can still arm it.** In WebKit with Execute assigned U, open Earth Orbit, add a burn at +600 s with 20 m/s prograde using Enter and leave focus on Planned burn. Type B, B, U, U as separate presses. The second U arms the plan. Assign R and type B, U, U, R. The R arms it. Typing B, U, R worked at ordinary speed. Waiting 1.25 seconds before R armed the plan. Once each. I would keep the letters used in Burn and New burn local while that list has focus. F would still work after Add burn. This is a narrow case involving a custom binding and a doubled character or a pause. `src/ui/orbit.ts:467–501` retains matching prefixes for one second and restarts on a first letter, then allows the shortcut as soon as neither matches. [Key-by-key results](recheck/orbit.txt).

**V02.13 · A continuously held press can be discarded when the game changes state by itself.** I would expect a hold that outlasts 100 ms to take over from the same burn, or at least a clear instruction to press again if the computer has stopped. Neither happened in two narrow timing windows in WebKit, 844 × 390. [Timing and fuel readings](recheck/boundary.txt).

- **A guided burn crosses 5 km.** Restore the unmodified Enceladus bearing fixture, advance 24 ticks, open Controls and advance 16. In Orbit choose Survey course, Fill draft, Add burn, and execute at 100×. Advance three then seven ticks. At 4.868 km press Space and hold, scheduling eight lunar clock ticks on that keydown so the boundary passes on the next frame. Repeat with a 95% right trigger and with a press on Thrust (reopen Controls after Orbit). In all three cases, even after a further 750 ms and multiple sampled frames, the ship was at 12.4 km, the burn still armed, warp still 100×, engine at 0%, fuel still 17,455 kg. There was no message about the ignored press. Releasing and pressing again immediately aborted the burn, restored 1× and gave 100%. Starting a little earlier at 4.550 km with time for the hold to register worked normally.
- **Autopilot finishes a coast.** For a controlled timing test I kept the same saved position and set velocity to 0.34 m/s outward plus 40 m/s along the unit tangent in direction (−y, x, 0). After the same 40 initial ticks, engage Autopilot → Coast to → Apoapsis. It finished in 40 ticks in the calibration flight. Starting a hold after 36 ticks and advancing eight in the next frame gave the apoapsis message but no thrust. All three inputs again stayed at 0% until a fresh press, which gave 100%. This altered fixture tests the control transition only.

At `src/flight/actions.ts:136–156`, crossing the protection range changes the remembered pilot even while the same guidance remains engaged. `src/core/takeover.ts:35–44` returns stale before checking whether anyone is still flying. `src/core/input.ts:382–385,414–421` and `src/ui/controls.ts:83–101` then drop the hold. Separate loss of the distance guard from a new pilot command. Keep cancellation for an explicit mode selection, Cut, focus loss, pause or landing. Deliberately selecting Manual during the wait did retire the previous press on all three devices, consistent with the new contract. I have classed these automatic cases as minor because they require precise timing. In the first one the burn is still armed and can be stopped immediately with Cut.

### Control behaviour and limits

- **A completed landing-panel Cut now works and leaves steering live.** With W and Space held, I tapped the panel Cut. Power went to 0% and tilt continued from 1.1° to 10.3° in 48 ticks. Fuel fell by 1 kg while pitching, consistent with the steering jets consuming propellant in `src/ship/localForce.ts:64–73`. A release and a new press were needed to relight the main engine. No unintended main thrust in this test.
- **Cut still has two qualifications.** On the Moon, hold Space to 100%, then press the Cut beside Mark for 34 ticks before lifting. In WebKit the engine stayed at 100%, fuel fell from 17,956 to 17,928 kg and the climb increased from 0.97 to 5.73 m/s. Lifting inside cut power. Starting instead from 16.2% Manual power, moving off the button and lifting left that power on. Tray Cut acted on contact in both trials. The panel follows ordinary cancellable button behaviour in `src/ui/landing.ts:512–518` and `src/ui/touch.ts:51–81`. The older panel used click. This is a known difference when holding or dragging. I would align the two emergency controls, bearing in mind that acting on first contact also removes cancellation for an accidental touch.
- **A paused set throttle is preserved.** Set Manual to 16.2%, pause via the top control, press X or pad East and resume. Both resumed at 16.2% in WebKit. X immediately cleared trim in live flight. The tray Cut was disabled and deck Cut hidden while paused. This exception is deliberate and predates this revision (`src/flight/actions.ts:360–369`, previously `334–339`). A live hold did stop across pause and resume. [Cut and pause comparisons](recheck/cuts.txt).
- **Pressure and timing.** A noisy input alternating above and below the trigger threshold left Settle alone. A sustained 6.5% squeeze took over at about 1.6% power. A half pull gave 47%, and 72% gave 71%. Pressing harder against Cut stayed at 0% until neutral. In a blocked 275 ms frame, injected key and pointer down/up pairs and one pad sample all preserved Rate. Steering and view changes during the wait did allow the held input to take over. I did not see thrust remain on after a released takeover.
- **Other states.** In a Moon valley launch with just 0.86 kg I held Space as the fuel ran out. The panel warned No fuel, the engine stopped and the craft settled. At Shepherd, Space and trigger gave no main thrust in berth or after Depart with station controls active. Move clear and Close station restored normal press/release. The same inputs and Cut left the ship at 1,000 kg while on foot. I boarded and launched. [State transitions](recheck/states.txt).

### Recheck runs

[Per-case results, initial timeouts and reruns](recheck/tests.txt). I used the existing build, two browser workers in the shared flight run and separate output directories. The timeout reruns used the same test sources and limits.

- Vitest passed **1,061 distinct tests**. Core, UI, flight and climb recovery passed 662, plus 12 drift and traverse cases. Of the other 387 physics and journey cases, 380 passed initially. A low-priority worker sharing CPU with the browsers exceeded the time limits on six landing-reserve cases and one Mimas survey landing. A normal-priority repeat passed the full 83-case reserve file. The individually repeated Mimas case passed in 58.0 seconds within its 120-second limit. The 29 other survey cases were excluded from that focused rerun and had already passed.
- Landing deck passed 79 in each engine. M8 input passed 10 in Chromium and nine in WebKit, with one platform skip.
- The main Playwright run took 54.8 minutes. Chromium passed 120 cases. WebKit passed 117 and skipped three. All 21 Orbit lesson and 18 Cut and takeover cases passed in each engine. The other files were control-tray, gamepad, landing-controls, landing-holds, compact-flight, touch-abort, target-view, target-view-touch and pause-credits. The four platform skips across the two suites covered Chromium-specific multi-touch and safe-area emulation. Their Chromium counterparts passed.
- The extra manual-coast case **Rate above Approach range** passed in 3.2 minutes in Chromium and 1.4 minutes in WebKit under shared load. The unchanged assertions and the Chromium time support allowing six minutes.
- Field-flight passed in Chromium (3.2 minutes) and WebKit (1.4 minutes). Both walked to an outcrop, restored the autosaved excursion in a second profile, boarded, climbed, hovered, started To orbit and cut the engine.

**1,479 distinct cases passed after reruns, four platform skips.** This includes both extra manual-coast cases. No reproducible test failures remained. Completing the requested browser groups took the review beyond the 25-minute aim.

**Limits.** I used emulated pads, browser touch events and detail-zero clicks. I did not test a physical switch scanner, screen reader, controller or phone. One and 1.5 seconds are explicit simulation intervals, not measurements of a person's response time. I tested Descend and hover during engagement and a Rate hover, without flying the entire automated descent through terminal hover. At the station I tested berth, departure and approach controls, then moved clear. I did not repeat a full guided docking or exhaustively test frame rates, switch scan orders, other programs, or every binding. The normal Enceladus boundary case used an unchanged saved flight. The short coast and dry launch were staged in browser storage. I did not repeat the old build comparisons on this recheck.

**Shutdown confirmed.** Boat reported `bx_9pkh38am` stopped on 31 December 2026 at 09:50:17 UTC. Auto-stop remained enabled. The candidate checkout was clean before shutdown. The report and evidence are uncommitted in the review checkout. No source edits, commits, pushes or pull requests.

## Recheck of 33c6d465

**Changes needed.** The old switch instruction is fixed. I found a new loss on a low-gravity bounce when the pilot holds thrust for a go-around. This section covers only the changes since `95c6e484`. The Boat snapshot `95ee66f` has source tree `ec0f603a` and test tree `c8b5386d`, both identical to `33c6d465`. I built the comparison copy in separate Boat scratch space. All 13 differing source blobs matched `95c6e484`.

### Must fix

**V02.14 · A bounce can retire a wanted climb even when the ship never lands.** The contact reset fixes V02.11 for a successful touchdown. On Deimos the pads can load, bounce and leave the contact simulation without ever supporting the ship. Thrust remains at 0% as the ship falls back, despite the key or trigger still being down. It is recoverable with a fresh press and the pilot has considerable time. I have treated the demonstrated loss of a wanted climb as a blocker under this review's criterion.

1. Start Sandbox at seed 1, Deimos, 15° N, 10° E. Use the [staged approach](review33/deimos-approach.json) starting 41.23 m above the site, 1.85 m/s down, no initial drift, gear upright and 18,000 kg of fuel. The site is clear with a 1.14° slope. This is a deliberately late braking attempt, faster than the recommended 0.5 m/s.
2. In WebKit at 390 × 844, restore the save with the project's guest recovery helper. Use the lunar test clock, open Flights → Landing controls, open Controls and focus the flight. In Manual at 1× close the last metre one tick at a time. Hold Space at the first 0.13 m reading, 1.90 m/s down. Keep holding, without selecting Cut, Launch, a different mode or any other command. Expect the uninterrupted request to climb to work again when the ship returns to free flight.
3. Both builds [correctly idled during settling](review33/webkit-new-first.png) after braking, with 17,998 kg left. Both bounced instead of landing. On `33c6d465`, [Manual at 5.21 m](review33/webkit-new-clear.png) had the controls enabled, 28.3° tilt and 0% power. There was no cue to release and press again. Fuel stayed at 17,998 kg. The ship rolled, fell back and [ended the flight at Hull 0%](review33/webkit-new-end.png). On `95c6e484`, [the same held press](review33/webkit-old-clear.png) produced 100%, then 99 m of clearance at 40.6 m/s up. One paired browser replay. [Readings and key events](review33/deimos.txt).

I also ran this approach with the production input and contact code at fixed 60 Hz. Gear loaded on tick 1,316 and returned to free flight on tick 3,957. The candidate ended at tick 9,559 with 0 hull. The previous revision reached 55.29 m at 29.69 m/s up on tick 4,157. [Paired control and physics samples](review33/bounce.txt), rows named high2. The WebKit runs use the panel's rounded readings and include the initial wait for gear preparation.

The harness uses the game's `createInput`, synthetic key events or a standard mapped trigger and the project's `openJourney` with the normal 60 Hz physics, contact solver and terrain. At the shorter starting gap of 0.34 m and 1.90 m/s down I first held at 0.118 m. The candidate lost the ship on tick 10,586 with both Space and the trigger. Both equivalent previous flights cleared 55 m. A fresh Space press a second after gear clearance saved the candidate. One tick later on the original press also reproduced the split. One tick earlier the bounce never reached free flight. This is sensitive to timing and gravity. Ordinary lunar and Martian landings did not produce it.

At `src/flight/actions.ts:678–682` the first transition into `grounded` calls `input.cut()` and clears throttle. In `src/flight/landing.ts:716–719` that includes unsettled contact. The existing interlock in `src/flight/landing.ts:547–550` and `src/physics/landingGear.ts:239–297` already idles the engine there, and the gear can return directly to free flight. Preserve a live hold through a bounce while keeping power inhibited during settling. Retire it on actual stable support and Launch, as well as release, Cut, pause and loss of focus. Test both a genuine touchdown and a return to free flight. A released input must never relight on clearance.

### Switch control

**V02.10 fixed on the original approach.** In WebKit I started the same Moon practice flight, opened Controls, selected Settle −0.5 and used pace until near 3 m. I pressed Thrust with a switch click at [1.98 m, 320 × 568](review33/webkit-safe-advice.png). The label read **Rate on, use Zero rates**. The 152 × 44 px Zero rates button was fully in view, enabled and returned by hit testing. After 90 ticks at 1× (1.5 simulated seconds), 1.23 m remained at 0.50 m/s down. Selecting Zero rates left 0.94 m at 0.05 m/s down after another selection interval, then [0.90 m at rest](review33/webkit-safe-outcome.png). A further press said **Rate stays on**. At [390 × 844](review33/webkit-repeat-advice.png) I started at 1.99 m and reached a [0.91 m hover](review33/webkit-repeat-outcome.png). Neither flight needed Cut. The old instruction cost the ship in two of two attempts in the previous review.

The displayed instruction matched the initial state with the deck scrolled, folded or closed and with Mark or Auto open at 320 × 480 and 320 × 568. Where available, the button scrolled into view. Otherwise the label said **Rate stays on**. [Switch readings](review33/switch.txt). The text on the narrow layout is small at 10 px. I could read it at native size.

At 320 × 568 I also checked the displayed labels for [Level](review33/webkit-Level.png), [Rate](review33/webkit-Rate.png), [set throttle](review33/webkit-Manual.png), [Approach](review33/webkit-Approach.png), [To orbit](review33/webkit-Ascent.png), [Descend](review33/webkit-Descend.png), [Guidance](review33/webkit-Guidance.png) and a low [Autopilot coast](review33/webkit-coast-switch.png). They fit and described what was flying. For the coast, the 38.8 × 23.5 px text fit in 44 × 44 px and cleared when Autopilot finished. A 0.50 m/s descent continues until Zero rates is selected. It takes time to stop and the label makes no guarantee of saving a late or fast approach.

**Minor V02.15 · Zero rates can disappear before the advice does.** From Moon practice with Settle active and Controls open, use a switch click on Thrust. While **Rate on, use Zero rates** is visible, [fold the deck](review33/webkit-afterldFold.png), open Mark or [open Auto](review33/webkit-afterldAuto.png). Expect the label to fall back to **Rate stays on** as soon as the target disappears. In WebKit at 320 × 568, after 90 ticks, the target vanished but the label remained in all three cases, 1.09–1.89 seconds after pressing Thrust. Fast toggles did the same at 320 × 480. A new press gave the correct label and Rate kept flying. The stale text can last only until the original 2.5 s timer expires. `src/ui/controls.ts:78–86,212–215` checks who flies, while `src/ui/landing.ts:1072–1077` checks button visibility only when first advising. Clear the instruction on hiding the target or zeroing the demand. `95c6e484` never pointed to Zero rates, it said **Cut first** instead.

### Other replays

- **V02.11 fixed for landing and Launch.** In WebKit I held Space and then, in a second flight, the right trigger at 0.12 m in the Moon valley, descending at 0.49 m/s. Both went through settling and landed at 0% with 989 kg left. I kept holding through a switch Launch. After 36 ticks both were at 10% in Liftoff, climbing at 1.79 and 1.67 m/s. Releasing and pressing again gave Manual at 100%, then 0% on release. I used the normal browser input clock. The regression test separately holds document time at zero until contact to make a queued press reproducible. [Launch and other transitions](review33/states.txt).
- **V02.12 fixed.** WebKit at 960 × 700. After Enter on Add burn at +600 s and 20 m/s prograde, B B U U and B, pause, U stayed on the list with Execute assigned U. B U U R and B U, pause, R stayed local with R. Pauses were 1.25 s. Both remaps still executed from the flight model summary. Ctrl plus the binding did nothing. An F swap worked immediately after Add burn. A second Enter with the default mapping did not arm. [Key-by-key results](review33/chart.txt). The list now keeps every letter used in an option at `src/ui/orbit.ts:464–470`.
- **V02.13 fixed in both original cases.** In WebKit at 844 × 390, I repeated the 4.868 km crossing at 100× on the unmodified Enceladus save and the staged 0.34 m/s radial, 40 m/s tangential coast starting four ticks before apoapsis. I scheduled eight ticks with pressure onset. The first frame stamps were 12–46 ms from the press. Space, a 95% trigger and pointer Thrust gave 100%, 95% and 100% in both flights. The guided burn aborted at 1×. The coast finished naturally. After 750 ms of added waits and more ticks they were still firing, and all six releases gave zero. [Timings, fuel, programme and power](review33/boundary.txt).

- **Explicit commands cancel a pending hold.** With Space already down in the same input task, I switch-clicked Abort burn or Disengage. After 350 ms and more ticks the original press still gave 0%, at the original 17,455 kg. Releasing and pressing again gave 100% and a subsequent release gave zero. In reverse order a deliberate new Space after the cancellation fired normally.
- **Contact and slope controls.** In [32 paired flights](review33/gear.txt) with a simulated throttle source, 31 reached the same sampled endpoint on both revisions. The different flight was the Deimos bounce investigated above. Four other hard landings on Deimos were lost in both versions. Some low-gravity cases were still settling at the time limit. On clear 4.83° lunar and 4.95° Martian sites, full manual thrust eight ticks after Launch carried both ships past 5 m without a second cut. Late braking with lateral drift on those slopes ended safely on the gear. A lunar dip caught at 0.053 m in the lifting phase climbed clear. After recontact at 0.035 m on the Moon and 0.067 m on Mars the gear settled normally on both builds. On Enceladus a late brake and 166 unloaded ticks ended in stable support on both.
- **Panel Cut.** From Rate, pointer down or keyboard activation gave Manual and 0% immediately. In WebKit I repeated the down event on Enter and Space, tried a switch click and a touch tap, and dragged the mouse off before release. Reselecting Rate between down and release survived. Focus returned to the flight when Cut had focus. With a slider focused it remained there and the setting went to zero. In Chromium a second contact ended a 100% Thrust hold. Starting a scroll on Cut and dragging up 108 px also cut immediately, with no scroll or restart on release. This follows the contact requirement. An accidental drag starting there cannot be cancelled, unlike the former panel. [Focus, events and scroll offsets](review33/panel.txt).
- **Berth and walking.** At Shepherd, holding Space and the trigger in berth, Depart and Abort did not light the engine. Move clear, Close station and a fresh press gave 100% then 0%. Walking with both inputs and Cut left 1,000 kg. Board and Launch still worked. [Readings](review33/states.txt).

### Regression checks

All **15 new browser cases failed on the previous source in each engine**. They used the same test files and Playwright limits, with a separate production preview of `95c6e484`. The old Level and Manual advice led to Flight ended. Both Descend and Guidance reported the wrong text before a further timeout trying to read a landing panel after Cut. Panel Cut still showed 16% under the mouse. All three crossings stayed at zero, both relaunches inherited Manual, and both custom letter cases closed Orbit. In isolation from the browser cases, the changed flight unit and nine switch assertions also caught the old behaviour. The added core gate test passed on both. It supplies a fixed watch value, so it cannot catch the old change counter by itself. [Previous-build comparisons](review33/previous.txt).

The candidate passed **667 units** across core, UI, flight and the release evidence file. The four evidence tests also passed alone. I could not reproduce the builder's unexplained failure. I did not run the whole repository unit suite. Landing deck passed 79 in each engine. M8 input passed 10 in Chromium and nine in WebKit with one platform skip. I used a separate preview port and output directories after the first launches of M8 input and the combined group encountered an occupied port before running cases.

The seven one-switch scenarios passed four selections each in both engines. I inspected all 14 screenshots at 320 × 568, including [Chromium Rate](review33/chromium-Rate.png), [Chromium Approach](review33/chromium-Approach.png) and [Chromium Guidance](review33/chromium-Guidance.png). The automatic programme checks cover initial descent or guided coast. They do not fly a complete automatic landing.

The eight main browser groups were cut-thrust, control-tray, gamepad, landing-controls, landing-holds, touch-abort, orbit-lesson and compact-flight. Across 216 cases, the first run passed 211, skipped three WebKit platform cases and had two failures. Each failure passed alone with unchanged assertions and time limits after both comparison runs finished. Final coverage was 108 passes in Chromium and 105 passes with three skips in WebKit. That makes **1,057 distinct passes and four skips** including the unit, landing deck and M8 input groups. [Group counts, first failures and both individual reruns](review33/tests.txt). The shared browser run took 51.6 minutes, beyond the review target.

**Timing observations.** The existing Chromium rapid-tap test measured a 597.2 ms button lamp span against a 500 ms ceiling at `tests/e2e/control-tray.spec.ts:604`. It passed alone. That assertion does not measure fuel, so I cannot infer a 597 ms burn. The new WebKit trigger crossing test reached 5.001 km before the press at `tests/e2e/cut-thrust.spec.ts:675–687`. It passed alone too. The loop predicts the next step from successive HUD samples, which can repeat for 100 ms at `src/ui/index.ts:1049–1076`. I would use a known pre-crossing tick and verify both sides of the boundary. The independent 4.868 km trial exercised the actual takeover. Neither timing failure established an additional player regression.

**Limits.** These are simulated inputs and software-rendered browsers. I did not use a physical scanner, screen reader, phone or gamepad. The Deimos save is a staged go-around, not an estimate of how frequently real pilots will encounter the bounce. I did not try every slope, gravity, flight mode or setting, run a full station docking, complete an orbital descent or test every scan order. The long Deimos browser replay used Space in WebKit. The camera-free flight comparison exercised both Space and trigger. I did not test a physically held touch through that particular bounce.

**Shutdown confirmed.** Boat reports `bx_6fee5n4p` stopped on 31 December 2026 at 12:14:12 UTC with the snapshot completed. Auto-stop remained enabled. The project checkout in the sandbox was clean at shutdown. The report and evidence remain uncommitted in the review checkout. No source edits, pushes or pull requests.
