# Integrated flight captures

These are development milestones. The revision in each row is the last
commit to store that file, which can postdate the build photographed.
The sizes are the PNG dimensions. A missing browser name means it was
not recorded reliably per frame. Linux WebKit and emulated touch do not
establish how a native iPhone will render. In each numbered folder,
the local handoff describes that assignment’s own captures.

## How to read the comparisons

* In a first flight, scan Earth, collect dust, switch to the cockpit
  and use Maps → Orbit to arm a 20 m/s prograde burn. Try this during
  the tutorial and with its invitation unanswered. At 471 × 511 the
  [original Abort tap](G111/before/busy-tapped.png) hid tips and left
  the burn armed. The [same tap](G111/after/busy-tapped.png) now
  stops guidance. [Hide tips and Replay](G113/HANDOFF.md) remain
  separate actions.
* OP54 identified the same layout risk outside split screens. On a
  portrait tablet the flight log covered the target and low point
  [before](lead/custom/before/busy-armed-768x1024.png). The
  [revised layout](lead/custom/after/busy-armed-768x1024.png) puts
  guidance and the lesson above the instruments and the log below.
  Compare [landscape before](lead/custom/before/busy-armed-1024x768.png)
  and [after](lead/custom/after/busy-armed-1024x768.png), or
  [Replay before](lead/custom/before/offer-hidden-1280x720.png)
  and [after](lead/custom/after/offer-hidden-1280x720.png). Check
  the [short laptop](lead/custom/after/offer-armed-800x540.png)
  and the [tablet after the log fades](lead/custom/after/busy-objective-768x1024.png).
  The [Chromium measurements](lead/custom/custom.csv) cover the lead's
  original three large sizes on `b1af0058` and five with the CSS from
  `942ee209`. Nine of 18 earlier frames failed at least one check.
  All 40 later frames kept the projected instrument face clear and
  stayed under the 15% limit. The columns distinguish an active lesson
  (`busy`) from the unanswered invitation (`offer`). The log can expire
  while guidance is still armed (`objective`).
* For the [portrait phone](G114/HANDOFF.md), check the short and tall
  layouts as well as the expanded sound menu. On a short tablet, tap
  **Abort burn** directly while the invitation is unanswered. The pilot
  returns to the saved plan and can still choose sound. At 720 × 540 the
  Chromium control overlay used 61,082 pixels [before](lead/custom/before/offer-tapped-720x540.png)
  and 52,788 [after](lead/custom/after/offer-tapped-720x540.png).
  At 800 × 540 it dropped from [66,210](lead/custom/before/offer-tapped-800x540.png)
  to [60,881](lead/custom/after/offer-tapped-800x540.png). These comparisons
  isolate the sound choices. The earlier CSV's `aborted` rows follow
  **Hide tips** first. In the combined low-detail run on `bx_hy83yh5x`
  with the changes through `0a721f16`, all eight custom burn tests passed.
  None of the 160 Chromium and WebKit frames covered a projected instrument
  pixel. The largest overlay filled 14.864% of the frame.
* Compare those half-resolution checks with a fresh pilot on `c74f73f1`.
  With no settings override, Chromium and WebKit used the Low preset
  with one WebGL2 drawing pixel per CSS pixel on Boat `bx_9tqaw3rg`.
  The dial labels, target and fuel readout are clearer. See Chromium at
  [1280 × 720](lead/custom/after/normal-1280x720.png) and
  [720 × 540](lead/custom/after/normal-720x540.png), then WebKit at
  [390 × 844](lead/custom/after/normal-390x844.png) and
  [320 × 480](lead/custom/after/normal-320x480.png). Both checks armed
  the same custom burn, checked six sizes and tapped Abort at 471 × 511.
* The [split-screen run](G98/HANDOFF.md) includes touch, pointer,
  daylight and the expanded sound controls. At full thrust with the
  pointer over [Inspect](G98/hover-after/burning-inspect-471x511.png),
  Chromium used 34,804 of the allowed 36,102 pixels at 471 × 511.
* In `53b30a65` the pilot can inspect the planet at lesson completion.
  Compare the desktop [collision](lead/cockpit/before/inspect-1280x720.png)
  with the [clear preview](lead/cockpit/after/inspect-1280x720.png),
  then the [short phone before](lead/cockpit/before/finish-390x560.png)
  and [after](lead/cockpit/after/finish-390x560.png). In the
  [390 × 480 WebKit run](lead/cockpit/after/finish-webkit-390x480.png),
  the log and both actions fit around the panel. At 471 × 511, check
  [time warp](lead/cockpit/after/coast-warp.png), the
  [unarmed burn](lead/cockpit/after/saved.png) and
  [missed ignition](lead/cockpit/after/expired.png).
* For low fuel in The Great Unknown, compare the [phone guide](G104/flight/apo-phone.png)
  and [result](G104/flight/apo-phone-pe.png) with the [desktop guide](G104/flight/apo-desktop.png)
  and [result](G104/flight/apo-desktop-pe.png). The pilot lowered
  periapsis to 450.1 km and kept 320 kg. See [G104](G104/HANDOFF.md).
  [G105](G105/HANDOFF.md) records the separate open-panel braking checks
  and identifies the simulated full-tank starts.

* For the station tap check, start with too little fuel to transfer.
  Open **Flights → Space stations** and tap **Quote transfer** twice at
  the same screen position. The earlier compact layout could accept the
  tow on the second tap. In `95548871` the confirmation waits 450 ms,
  while Cancel stays available. The repeat check covered Jupiter in
  landscape and Saturn in portrait on Chromium and WebKit.
  [High orbit](G66/HANDOFF.md) uses the same delay for paid departures.
  G66's [later tow](G66/evidence/tow-after.png) also groups the digits
  in large quotes.
* The Approach series records a transition to Level followed by Rate.
  The Mars case previously showed no cue at approximately 99 m and
  28.8 m/s down. In the corrected run on `d81ae2ce`, the pilot saw the
  warning at about 130 m and 24.5 m/s down, then recovered at 67.2 m
  and 0.02 m/s down. These are separate runs.
* For the interrupted survey, the ship earns a reward during a manoeuvre
  where no new checkpoint is safe. Compare the autosave pause before
  collection, the warning after collection and the pending local write.
  See [G42](G42/HANDOFF.md) for the expected sequence. For the earlier
  dry-tank and impact screens, compare [G64](G64/HANDOFF.md).
* The transfer and Venus frames in `77602ff7` cover the revised risk
  text through `99cd9467` and the earlier engine trade on `97dad7a6`.
  On the trade route the ship had 639.31 kg after jumping to Lalande
  21185 and 139.31 after Sol. The [transfer to Meridian](lead/venus-meridian.png)
  cost 3.66 kg. The [flight record](lead/venus-readings.json) contains the
  two balances and the fuel at docking. It came from the WebKit
  engine-first test directory alongside these trade, guide and Meridian
  images. The two routes have the same balances. Later runs label the
  chosen route in the JSON itself. The earlier station display
  could show a negative closing speed. It now says Opening when the
  range increases and shows a positive speed. The
  [later campaign](G70/HANDOFF.md) checks when the pilot can keep the
  engine instead. The [jump decision](G71/HANDOFF.md) checks the last fare.
* Field instructions are from the production journey on `4bda41af` with
  the changes in `cb53ae24`. The Rate and Level frames add `4e0d959f`
  to the earlier production builds. The updated manual alignment shows
  the live burn. The three shorter examples use the HUD test fixture
  to hold coast, alignment and steering readings still for comparison.
  Earlier survey frames, G42, G50 and G68 show Target while the flight
  computer steers. The revised HUD identifies Auto or Guided.
* The second group includes early comparisons. Use the later Saturn
  and Mars decisions for risk wording, [G68](G68/HANDOFF.md) and
  [G75](G75/HANDOFF.md) for the short guided burn and tutorial, and
  [G69](G69/HANDOFF.md) for switching flights from a preview.
* The transfer checks use a guest, a simulated account and isolated storage.
  They cover the warning, keyboard focus, a future timestamp, cancellation
  and the files that actually transfer. They do not connect to Clerk.
* For the lunar receipt, open a fresh guest Moon hover, scan and collect
  at 25 m. The revised deck names the action that can save the rewards.
  Chromium and WebKit checked both rewards in the verified slot on
  landing and again after reload. The 320 px frame has Controls open.
* For the two Saturn returns, use the 12,000 kg departures in
  [the flight test](../../../tests/autopilot/transfer.test.ts). Take a
  guest checkpoint just inside Saturn's frame with the ship still rising.
  Open Maps → Autopilot, close the panel, coast at 100× for Hyperion
  or 10,000× for Phoebe and open the panel again. The WebKit captures
  show the wait, remaining quote and a fresh engagement. The simulation
  test continues through braking. These are isolated guest sessions.
* At 3% thrust over the Moon, selecting Level leaves the impact alert
  visible at 23.3 m. The older [G81](G81/HANDOFF.md) sequence showed
  a four-second interruption. [G88](G88/HANDOFF.md) shows how
  [Cut](G88/Cut-2.png) and [direct thrust](G88/Space-2.png) change the
  warning and how the warning clears on a [climb](G88/climb.png).
  [G89](G89/HANDOFF.md) compares the
  drag report with the corrected warning at the same moment over
  [Mars](G89/mars.png) and [Venus](G89/venus.png).
* The [combined lesson measurements](lead/lesson.csv) come from the
  twelve guided-view and lesson-view tests on Boat `bx_59mgn8w2`.
  The build stamp was `ff4e27bb` with the changes committed in
  `62f1cd2f` applied. Chromium and Linux WebKit used touch emulation,
  Low, software WebGL2, DPR 1, standard colours and 14 px text. All
  92 measured frames met the 15% limit. The closest was alignment in
  WebKit at 320 × 480 with the lesson offered, 22,976 of 23,040 pixels.
  See [G79](G79/HANDOFF.md) and [G80](G80/HANDOFF.md) for the earlier
  isolated comparisons, including the alpha masks.
* [G85](G85/HANDOFF.md) adds 28 cockpit checks during alignment,
  countdown and firing. Inspect and warp feedback could obscure
  the lesson and Hide tips. Compare [before](G85/before/burning-inspect-320x480.png)
  and [after](G85/after/burning-inspect-320x480.png) at 320 × 480.
  All 28 corrected masks passed. The largest share was 22,645 pixels
  out of a 23,040 pixel allowance.
* [G90](G90/HANDOFF.md) follows the cockpit through burn completion.
  The [original result](G90/before/chromium/complete-360x780.png)
  passed the overlay budget while hiding the instrument readings.
  The [new result](G90/after/chromium/complete-360x780.png) keeps
  both the receipt and the measured change in apoapsis visible.
* [G91](G91/HANDOFF.md) and [G92](G92/HANDOFF.md) show Inspect
  during the burn on a [short landscape phone](G91/after/burning-inspect-480x320.png)
  and a [portrait tablet](G92/after/burning-inspect-768x1024.png).
  The lead then followed the same flight into the stages in the table
  below. Keeping the overlay within budget alone did not prevent a lesson
  button from covering the fuel and heat readings.
* When the deck opens, compare the
  [Mars braking cue](G99/mars-closed.png) with the
  [same fall in the panel](G99/mars-opened.png) and [Rate engaged](G99/mars-rate.png).
  The [Moon example](G99/moon-opened.png) starts with an earlier forecast.
  A healthy [guided descent](G95/brake.png) can brake without intervention.
  The [Titan cockpit](G100/titan-320.png) shows the reason To orbit
  was refused while the ship holds its hover. See the
  [refusal tests](G100/HANDOFF.md) for the thrust and clearance checks.

## Lesson controls and instruments

The lead repeated collection, an aborted burn and a completed lesson with
touch input in the cockpit. These were focused WebGL2 comparisons on Boat
`bx_p8jvftr7` with the `36f2aca2` build stamp. The second bundle included
the working lesson and layout corrections through `554fe428`. The images
show the two stages of that investigation. The final build was checked
separately.

| Chromium at DPR 1 | Before | After |
| --- | --- | --- |
| Open Orbit at 360 × 740 | [Original](lead/cockpit/before/orbit-360x740.png) | [Corrected](lead/cockpit/after/orbit-360x740.png) |
| Review saved burn at 360 × 740 | [Original](lead/cockpit/before/stopped-360x740.png) | [Corrected](lead/cockpit/after/stopped-360x740.png) |
| Preview Moon trip and Finish at 390 × 664 | [Original](lead/cockpit/before/done-390x664.png) | [Corrected](lead/cockpit/after/done-390x664.png) |

At 320 × 610 in [Linux WebKit](lead/cockpit/after/webkit-done-320x610.png),
Finish used 28,241 of 29,280 allowed pixels and covered none of the
projected instrument face.

## Flight checks

| Flight state | Image size | File revision |
| --- | --- | --- |
| [Lunar descent during the transition to Level](lead/approach-braking.png) | 390 × 844 | `0b97f9ff` |
| [Rate arrests the descent](lead/approach-recovered.png) | 390 × 844 | `0b97f9ff` |
| [Chromium · Manual hold warning during burn alignment](lead/choose-hold.png) | 375 × 667 | `3fe54453` |
| [Chromium · Alignment and four readings](lead/holds-burning.png) | 320 × 480 | `3fe54453` |
| [Chromium · Coast countdown and actual warp after tapping Holds](lead/holds-coasting.png) | 320 × 480 | `e47691ed` |
| [Chromium · Callisto survey and two fares from high Jupiter orbit](lead/chromium-jupiter-survey.png) | 390 × 844 | `62b951a4` |
| [WebKit · Departure advice in the same stock fixture](lead/webkit-jupiter-survey.png) | 390 × 844 | `62b951a4` |
| [Chromium · Untouched Moon approach, before the first survey](lead/preview-hover.png) | 390 × 720 | `a3335aed` |
| [Chromium · Landing instruction after collecting in the same hover](lead/preview-sample.png) | 390 × 720 | `c91a8a15` |
| [Chromium · Sample receipt with Controls open](lead/preview-tray.png) | 320 × 480 | `c91a8a15` |
| [Chromium · Impact warning on taking Level](lead/level-now.png) | 390 × 844 | `01ba0ac8` |
| [Chromium · Empty tank after a refused command](lead/dry-refusal.png) | 1280 × 720 | `c3d7302c` |
| [Chromium · Impact warning after a refused Level hold](lead/level-refused.png) | 390 × 844 | `c3d7302c` |
| [Chromium · Impact warning after a refused Retrograde hold](lead/retrograde-refused.png) | 390 × 844 | `c3d7302c` |
| [WebKit · About seven minutes to apoapsis from Hyperion](lead/hyperion-high.png) | 390 × 844 | `8177aaba` |
| [WebKit · Saturn braking quote from Hyperion](lead/hyperion-review.png) | 390 × 844 | `01ba0ac8` |
| [WebKit · Resumed Saturn return from Hyperion](lead/hyperion-resume.png) | 390 × 844 | `01ba0ac8` |
| [WebKit · About eight hours to apoapsis from Phoebe](lead/phoebe-high.png) | 390 × 844 | `8177aaba` |
| [WebKit · Saturn braking quote from Phoebe](lead/phoebe-review.png) | 390 × 844 | `8177aaba` |
| [WebKit · Resumed Saturn return from Phoebe](lead/phoebe-resume.png) | 390 × 844 | `8177aaba` |
| [Chromium · Steering clearance and speeds](lead/holds-steering.png) | 320 × 480 | `3fe54453` |
| [Chromium · Field instruction during ascent](lead/chromium-phone-climb.png) | 390 × 844 | `cb53ae24` |
| [Fast coast from Jupiter to Saturn, early desktop layout](lead/desktop.png) | 1152 × 736 | `3087607f` |
| [Early takeover from Approach with Level](lead/early-level.png) | 390 × 844 | `0b97f9ff` |
| [Throttle held without propellant, before the alert restyle](lead/empty.png) | 1220 × 790 | `3087607f` |
| [Fast coast after activation, portrait](lead/fast.png) | 390 × 844 | `3087607f` |
| [Unsafe descent before the alert restyle](lead/hazard.png) | 1220 × 790 | `3087607f` |
| [Chromium · No brake cue on the earlier Mars descent](lead/mars-before.png) | 390 × 844 | `d81ae2ce` |
| [WebKit · Mars descent, time to brake](lead/mars-braking.png) | 390 × 844 | `d81ae2ce` |
| [WebKit · Mars capture risk and consent](lead/mars-flyby.png) | 1280 × 800 | `77602ff7` |
| [WebKit · Rate steadies the ship above Mars](lead/mars-recovered.png) | 390 × 844 | `d81ae2ce` |
| [Chromium · Further Autopilot programs below the fold](lead/more-programs.png) | 320 × 568 | `77602ff7` |
| [Fast offered at the end of the ordinary warp scale](lead/offer.png) | 390 × 844 | `3087607f` |
| [WebKit · Rate hover after clearing the target](lead/rate-no-target.png) | 1280 × 800 | `4e0d959f` |
| [Chromium · Day 7,800, remaining jump fare at risk](lead/saturn-fare.png) | 390 × 844 | `77602ff7` |
| [WebKit · Day 1,600, consent to possible missed orbit](lead/saturn-flyby.png) | 390 × 844 | `77602ff7` |
| [WebKit · Reopening a heliocentric course](lead/solar-course.png) | 1280 × 800 | `77602ff7` |
| [No new reward during an autosave pause](lead/survey-before.png) | 320 × 480 | `01823f78` |
| [A reward earned during the pause](lead/survey-collected.png) | 390 × 720 | `01823f78` |
| [Local reward write still pending](lead/survey-pending.png) | 320 × 480 | `01823f78` |
| [Survey with the Controls tray open](lead/survey-tray.png) | 320 × 480 | `01823f78` |
| [WebKit · Level steering after takeover](lead/touch-recovery.png) | 390 × 844 | `4e0d959f` |
| [WebKit · A second tap accepted the tow to Shepherd before the guard](lead/tow-before.png) | 390 × 844 | `95548871` |
| [Station tow in landscape after the change](lead/tow-landscape.png) | 844 × 390 | `95548871` |
| [Station tow in portrait after the change](lead/tow-portrait.png) | 390 × 844 | `95548871` |
| [WebKit · Transfer a flight with a future date](lead/transfer-future.png) | 1280 × 720 | `ab002b92` |
| [WebKit · Active flight warning in a mixed transfer](lead/transfer-small.png) | 320 × 480 | `ab002b92` |
| [WebKit · Guide after arriving at Venus](lead/venus-guide.png) | 1280 × 800 | `77602ff7` |
| [WebKit · Meridian transfer quote after the two jumps](lead/venus-meridian.png) | 1280 × 800 | `ab002b92` |
| [WebKit · At Lalande 21185, directed back to Sol](lead/venus-sol.png) | 1280 × 800 | `77602ff7` |
| [WebKit · Review a trade on the first Venus route](lead/venus-trade.png) | 1280 × 800 | `77602ff7` |
| [WebKit · Field instruction after boarding](lead/webkit-phone-mission.png) | 390 × 844 | `cb53ae24` |

## Combined runs and earlier layouts

| Flight state | Image size | File revision |
| --- | --- | --- |
| [Early Saturn estimate at day 1,600](evidence/capture-1600.png) | 390 × 844 | `6103ac54` |
| [Early Saturn estimate at day 7,800](evidence/capture-7800.png) | 390 × 844 | `9f57f1be` |
| [Chrome · Narrow transfer decision](evidence/chrome-decision-320.png) | 320 × 568 | `6103ac54` |
| [Chrome · Approaching Mars](evidence/chrome-mars-approach.png) | 1280 × 720 | `6103ac54` |
| [Chrome · Return decision from Mars](evidence/chrome-mars-return.png) | 320 × 568 | `6103ac54` |
| [Chromium · Short laptop, revised leg table](evidence/chromium-in-flight-1366-657.png) | 1366 × 657 | `6103ac54` |
| [Chromium · Cost of a station transfer](evidence/chromium-quote.png) | 1280 × 720 | `58fd8451` |
| [Chromium · Station tow decision in portrait](evidence/chromium-tow-320.png) | 320 × 568 | `fef0ac83` |
| [Low fuel after returning from the Moon](evidence/earth-after-moon.png) | 1152 × 736 | `6c712798` |
| [Chromium on Mesa · Earth Return, end of the ascent](evidence/earth-return-complete.png) | 1280 × 720 | `cce45daf` |
| [Chromium on Mesa · Earth Return, held decision](evidence/earth-return-paused.png) | 390 × 844 | `cce45daf` |
| [Chromium · Orbit editor elapsed time](evidence/elapsed-chromium.png) | 390 × 720 | `9f57f1be` |
| [WebKit · Orbit editor elapsed time](evidence/elapsed-webkit.png) | 390 × 720 | `9f57f1be` |
| [Original clipped leg table](evidence/laptop-before.png) | 1366 × 657 | `a50a9f56` |
| [Leg review for the day 1,600 departure](evidence/legs-1600.png) | 390 × 844 | `6103ac54` |
| [High orbit departure instructions](evidence/lift-directions.png) | 390 × 844 | `ff25ef94` |
| [Fuel and time after the high orbit lift](evidence/lift-receipt.png) | 1152 × 736 | `58fd8451` |
| [Reviewing a burn edit while paused](evidence/paused-update.png) | 390 × 844 | `7543bebc` |
| [Lesson after correcting the burn time](evidence/retime-success.png) | 390 × 844 | `2c6d3da0` |
| [Resetting the time of an interrupted burn](evidence/retime.png) | 390 × 844 | `2c6d3da0` |
| [First burn credit during a warp test](evidence/warp-credit.png) | 390 × 844 | `58fd8451` |
| [Result of the warped burn](evidence/warp-result.png) | 390 × 844 | `58fd8451` |
| [WebKit · Short laptop, revised leg table](evidence/webkit-in-flight-1024-641.png) | 1024 × 641 | `6103ac54` |
| [WebKit · Slow or unreadable save decision](evidence/webkit-slow-unreadable.png) | 360 × 640 | `6c712798` |
| [WebKit · Station tow decision in landscape](evidence/webkit-tow-568.png) | 568 × 320 | `fef0ac83` |

## Jupiter fuel and time estimates

| Flight state | Image size | File revision |
| --- | --- | --- |
| [WebKit · Refused Io transfer, mixed units](lead/lift/before-Io.png) | 568 × 320 | `e07fc99b` |
| [WebKit · Same Io orbit and fuel, total and available Δv](lead/lift/after-Io.png) | 568 × 320 | `1c87b138` |
| [Chromium · Caution before leaving a high orbit for Europa](lead/lift/Europa.png) | 320 × 568 | `1c87b138` |
| [WebKit · Low fuel and lift option for Callisto](lead/lift/Callisto.png) | 390 × 640 | `1c87b138` |
| [WebKit · From inside Io's band toward Callisto](lead/lift/service-Callisto.png) | 390 × 640 | `c95586c5` |
| [WebKit · A full tank at Shepherd can still fall short of Hyperion](lead/lift/service-Hyperion.png) | 320 × 568 | `c95586c5` |
| [WebKit · Dione from a 600,000 km orbit](lead/lift/service-Dione.png) | 568 × 320 | `c95586c5` |
| [Chromium · Shepherd is still an option for Titan](lead/lift/service-Titan.png) | 1024 × 641 | `c95586c5` |

The [G118](G118/HANDOFF.md) browser follow-up used the same orbit
heights with prograde equatorial starts. For Callisto the lead set the
ship state and epoch on a fresh Earth guest record with the stock engine.
For Saturn the lead used the engine and epoch of G16's earned record.
The first Callisto setup changed an earned engine without its history.
The game declined to load it, so that setup was discarded. In both
browsers all four corrected cases loaded through the interruption flow,
showed the warning or route with the available and total Δv, omitted a
speculative arrival and kept Engage disabled. These are eight estimate
checks at fixed times. The separately simulated docking and lift are
documented in G118.

## Guided flight without a lesson

OP57 found that moving the custom burn panel depended on the lesson.
The lead reproduced the obstruction in The Great Unknown, seed 42.
The panel covered 10,136 instrument pixels on the small tablet and
6,344 on the portrait phone. Autopilot covered 4,520 in split view.
These WebKit captures use low detail, touch input and the same projected
instrument face as [the cockpit checks](../../../tests/m6-onboarding/cockpit.ts).

| Flight | Before | After |
| --- | --- | --- |
| 20 m/s burn at 800 × 540 | [Over the dial](lead/away/before-manual-800x540.png) | [Above the dial](lead/away/distant-manual-burn-800x540.png) |
| 20 m/s burn at 320 × 480 | [Over the fuel reading](lead/away/before-manual-320x480.png) | [Separate Abort button and log](lead/away/distant-manual-burn-320x480.png) |
| Autopilot at 471 × 511 | [Over the first row](lead/away/before-autopilot-471x511.png) | [Disengage above the display](lead/away/distant-autopilot-burn-471x511.png) |
| Earth at 320 × 480 after skipping the lesson | [Replay over the display during development](lead/away/during-replay.png) | [Replay below the sight](lead/away/replay-manual-coast-320x480.png) |

The first three pairs compare `c74f73f1` with the cockpit changes in
`f71c8128` applied to the same build. The original quick burn used the
default delay. The new [flight tests](../../../tests/m6-onboarding/lesson-view.pw.ts)
include a 2,700 s manual coast before alignment. They cross 470 px with
the burn still armed, verify the time controls and tap Abort or Disengage.
Each of the corrected views above left the entire display clear. Also
checked the [split countdown](lead/away/distant-manual-coast-471x511.png),
[landscape coast](lead/away/distant-autopilot-coast-568x320.png) and
[unanswered invitation](lead/away/offer-autopilot-burn-800x540.png).

## A different departure from Saturn

The lead loaded G16's ordinary release record on `746c62d5`, moving the
ship to a circular orbit 100,000 km above Saturn with 3,000 kg of fuel.
Longitude was zero and heading 90°. [Iapetus](lead/lift/shepherd-Iapetus.png)
and [Phoebe](lead/lift/shepherd-Phoebe.png) started over the equator.
[Titan](lead/lift/shepherd-Titan.png) started at 15° latitude. All three
refused the direct route and suggested Shepherd on both WebKit and
Chromium. Engage stayed disabled. On the smallest screen, opening sound
options first exposed Fly silent. The first automated tap missed that
step. The retained phone frames use Linux WebKit, the tablet Chromium.
The [separate docking checks](G119/HANDOFF.md) stopped at a fresh quote.

## Steering with a burn armed

Open **Controls** during a manual 20 m/s prograde burn on the distant
start. In the [original 800 × 540 view](lead/steering/before-800.png)
the log collided with the four left keys and 10,136 painted pixels
covered the physical instrument display. The [same flight with the fix](lead/steering/after-800.png)
has zero pixels over that display. On a 471 × 511 split screen compare
the [original coast](lead/steering/before-471.png) with the
[separate feedback row](lead/steering/after-471.png). The
[expanded speaker](lead/steering/sound.png) leaves Disengage available.
The [unanswered lesson](lead/steering/invitation.png) keeps its own
column at 1280 × 720.

These are WebKit touch captures from the lead's working builds. The
original used `d21639b9`. The corrected frames include the changes
committed in `37a78c8d`. Closing the tray and returning to
[320 × 480](lead/steering/closed.png) exposed a lingering touch hover.
Keeping the label outlined between taps reduced the occupied area
during alignment from 23,820 to 21,877 of 153,600 pixels. The
[tests](../../../tests/m6-onboarding/lesson-view.pw.ts) measure the
ordinary view and the explicitly opened drawer separately.

The [short portrait](G120/HANDOFF.md) and [landscape](G121/HANDOFF.md)
checks cover the invitation and guidance on phones. The next check
with [Controls open at 320 × 480](G122/HANDOFF.md) showed that the
keys still covered the side readings. Pe was missing everywhere else.

In the [original cockpit](lead/steering/keys-before.png) the pitch keys
covered the periapsis label. The [revised cockpit](lead/steering/keys-after.png)
gives Pe, heat and remaining Δv their own space below the sight. The
keys stay fixed and at least 44 px across. The physical horizon stays
visible. [Closing Controls](lead/steering/keys-closed.png) restores both
side displays. The other strip already shows fuel and throttle.

These are Chromium frames from the lead's before and after runs. In
Linux WebKit, [sound choices during alignment](lead/steering/keys-sound-webkit.png)
also cleared the horizon, as did the [320 × 536 layout](lead/steering/keys-mid-webkit.png).
The two engines passed ten [control tests](../../../tests/e2e/control-tray.spec.ts)
including a real interruption of the burn, taking manual control,
switching camera and opening and closing the tray.

## Just clear of Shepherd

At some departure times a stock ship recently serviced at Shepherd
still falls a little short of [Iapetus](lead/nearby/clear-Iapetus.png)
or [Phoebe](lead/nearby/clear-Phoebe.png). Sending it back to the
same berth can repeat the same refusal. The new advice uses the
flight's live station reading to suggest a later check.

The lead placed an undocked ship 160 m from Shepherd with 17,950 kg
aboard. A synthetic guest save used the stock engine and epochs
27,429,804 s and 54,441,036 s. An earlier test copy with a stale
Moon mission failed to load. The corrected copy has no active mission.
Both destinations showed the new advice in Chromium and WebKit, with
Engage disabled. The [two quote tests](../../../src/ui/jumpReserve.test.ts)
found a ready quote at the berth six days later in each case. They
sample those later times directly. The game promises no fixed wait.

Opus also coasted both flights from rest relative to the station,
checking every half day. The first ready quotes came after one day
for Iapetus and two and a half days for Phoebe. Follow **Depart →
Move clear** before waiting. Drifting more than 30 km from the station
removes the live reading. A later refusal can suggest the detour again.

## Sound while steering

On the distant start, enable sound, choose cockpit view, arm a
20 m/s prograde burn and open **Controls**. The arrow keys and
flight log stay on screen after the sound options close. Opus
identified a conflict in this state. The lead reproduced it in
WebKit with touch input on `362af020`.

| View | Before | After |
| --- | --- | --- |
| 471 × 511 | [Abort covers the top of Mute](lead/sound/before-471.png) | [Each button has its own row](lead/sound/after-471.png) |
| 390 × 844 | [Sound strip crosses the instrument face](lead/sound/before-390.png) | [Strip above the keys](lead/sound/after-390.png) |
| 1024 × 600 | [Log and sound compete for space](lead/sound/before-1024.png) | [Log above the sound strip](lead/sound/after-1024.png) |

The same 390 × 844 probe went from 1,433 pixels covering the
instrument face to zero. The wide capture repeats the 2,700 s
probe. For the two narrower captures, the [test](../../../tests/m6-onboarding/lesson-view.pw.ts)
sets a 3,300 s countdown so alignment cannot start partway through
the added rotations at 1,000×. It checks the centre and corners of
both buttons, taps Mute, checks the coast is still running and later
aborts the manoeuvre. The Autopilot case uses an unanswered tutorial
offer. While steering on a tall phone the offer moves out of the
way, keeping Disengage and the log clear.

All four focused Chromium and WebKit cases passed. In a separate
WebKit check, a synthetic blur interrupted real enabled audio in
each flight. The [Resume and Fly silent buttons](lead/sound/interrupted.png)
also stayed clear of Abort. The lead sampled eight sizes from
375 × 760 to 1280 × 720 including 471 × 511. The two flights passed
the instrument check with the sound interrupted.

At `14a0ebc9`, WebKit kept Pause, Mute and the active stop button
reachable while changing between chase and cockpit with the keys open.
These checks used both the distant manual flight and the Autopilot
offer at 390 × 844, 471 × 511 and 1024 × 600.

The [first lesson with sound on](lead/sound/lesson.png) also had room
at 1280 × 720. When Chromium emulated a 44 px top inset and a 34 px
bottom inset at 375 × 812, the steering keys pushed the speaker over
the lower edge of the display. Compare the [original layout](lead/sound/inset-before.png)
with the [corrected layout](lead/sound/inset-after.png). Both show the
same synthetic sound interruption. The original probe used
`14a0ebc9`. The corrected probe used `43bb86bc` with the tray changes.
Keeping the summary between the keys on phones up to 830 px tall
reduced the covered area from 255 pixels while playing and 419 when
interrupted to zero. The follow-up also passed at 800 × 540 and
390 × 844. The regression checks Resume, Mute and Abort in that order
in Chromium and WebKit. Only Chromium emulates insets.

## Pause during the tutorial

A pilot can engage a Moon transfer while still learning to fly. A tap
5 px inside Pause could disengage Autopilot on a 375 × 553 phone. The
[G123 captures and touch checks](G123/HANDOFF.md) follow that pilot
through the transfer, a fuel stop and lunar descent. They also cover
a manual burn with the tutorial still active.

### Opening Landing controls during that same coast

OP68 found a second way to reproduce the collision. With Landing controls
open, the lesson steps aside and the guidance strip used the top row
again. In Chromium on `5bc1f5f4`, a tap 5 px inside the lower edge of
[Pause](lead/landing/before.png) [cancelled the transfer](lead/landing/cancelled.png).
The first still shows the collision in chase view. The second shows
the result of tapping Pause in the cockpit.
The same tap on [the revised deck](lead/landing/deck-coast.png) paused the
ship and Resume kept the Moon transfer active. The test also checks
[the sound choices](lead/landing/deck-cockpit-sound.png), [opening both
control panels](lead/landing/deck-steering-sound.png) and [time warp after
a deliberate Disengage](lead/landing/deck-after.png).

While checking the change, I found the [lateral speed over the cockpit
instruments](lead/landing/steering-overlap.png) during guided descent.
[The revised 320 × 480 layout](lead/landing/steering.png) fits the three
steering readings above the instrument face. The tutorial coast, guided
climb and guided descent passed in Chromium and Linux WebKit on the code
in `e75ff678`. These are emulated
touch views. Native hardware remains untested.

### Sound during powered guidance with both panels open

OP69 suggested checking a tall phone during powered flight. At 390 × 844
all four button corners passed hit tests, but [the top of the sound choices
was behind guidance](lead/landing/tall-before.png). With both Landing
controls and Controls open, the two rows of readings now use the space
directly under navigation. The new tests check where the full background
ends in addition to checking the tap targets.

Compare [lunar descent](lead/landing/tall-descent.png), [climb](lead/landing/tall-climb.png)
and [alignment for the departure burn](lead/landing/tall-burn.png) with
the shorter views above. The five scenarios passed in each browser on
the layout committed in `1229e8bf`. These images also show a problem
with the controls. The landing deck retained “Engines off” from a
previous Cut while the tray indicated thrust.

### Who has the controls

In [G126](G126/HANDOFF.md) the two throttle gauges agreed. The selected
Manual button and the old message were both wrong. Tapping Manual
could leave the computer in charge. Now the [guided descent](lead/landing/guided-descent.png)
shows Autopilot and 90% thrust. [Tapping Manual](lead/landing/manual-descent.png)
takes control and cuts power. Compare [guided climb](lead/landing/guided-climb.png)
and [the same takeover on the way up](lead/landing/manual-climb.png).

OP71 also predicted that an [unanswered invitation](lead/landing/offer-before.png)
could push the sound choices onto the cockpit display. I reproduced the
overlap on a 390 × 844 phone. The deck now keeps the invitation hidden
while open, both [in orbit](lead/landing/offer-idle.png) and
[during transfer](lead/landing/offer-coast.png). Closing the deck
brings back the [original offer](lead/landing/back-idle.png) or
[the invitation with guidance](lead/landing/back-coast.png).
The two takeovers and the invitation check passed in both Chromium
and Linux WebKit.

### Fuel for the first lunar descent

I started the Earth tutorial in a fresh browser, flew to the Moon with
Autopilot and chose **Flights → Landing controls → Auto → Approach**.
In the original Chromium run the ship had 3,908 kg at the start,
[began braking](lead/landing/moon-burn.png) and
[gave up with 3,800 kg](lead/landing/moon-stopped.png). The panel
suggested checking the trajectory. The ship needed fuel.

With the [fuel check](G124/HANDOFF.md) in place, Chromium and Linux
WebKit stayed in manual flight and kept the same tank reading through
65 seconds of simulated time. The [WebKit refusal](lead/landing/moon-refused.png)
explains why. The first test flagged two pixels of padding. The
revised check tests both ends of each line of text for obstruction.
This run also exposed a [menu below the fold](lead/landing/moon-menu.png).
The automated tap could scroll to Approach before pressing it, masking
the problem for a player who didn't know the choice was there.

[G125](G125/HANDOFF.md) puts the choices in the first row of keys.
The updated voyage checks each target before tapping Approach. On the
375 × 553 Linux WebKit screen, compare [the menu](lead/landing/auto-menu.png)
and [the reason for staying in orbit](lead/landing/auto-refusal.png).
Both commands, the way back and Cut stay within reach. Extra help below
the buttons can require scrolling. At 390 × 844 the [departure burn
display](lead/landing/guided-burn.png) now identifies Autopilot, with
Pause, Disengage and the sound choices around it.

The three tests per engine passed in Chromium and Linux WebKit on
`27b3721a` with the updated test. An earlier Chromium run waited on
four separate button measurements during the five-second notice.
A repeat with a single measurement confirmed that the text was visible
until its timeout. The test now checks the notice first.

### After an assist ends

OP73 reproduced a stale “Orbit reached · thrust off” label on a ship
burning at full power. With the lead's [flight tests](../../../tests/landingRefusal.test.ts)
the label survived three changes of pilot on `27b3721a`. The tests
actually fly To orbit, then run a planned burn, a guided descent or
50% manual thrust. A separate test caught the old engagement notice
after an immediate Manual takeover. OP70's late failure case also
reproduced. The deck forgot why the descent had stopped within five
seconds, even when nobody was flying.

All five cases now pass within 130 tests across five flight suites.
The gauges and messages change together. A failed Approach remains
readable after a 20-second absence. Cut replaces the reason with the
current engine state. A planned burn interrupted with Manual names
the landing controls and reports the remaining burn.

### Past Far Lantern and back to orbit

On the shared Moon start at seed 42 I asked Autopilot to lower the
orbit to 104 km. The [initial quote](lead/landing/lower.png) let me
fly through [Far Lantern](lead/landing/contact.png). The ship spent
about 275 kg and the station stopped the burn. [G127](G127/HANDOFF.md)
adds a [warning before ignition](lead/landing/blocked-104.png) with the
steps to move clear. This covers a nearby station in the direct path
of a lowering burn. It cannot predict a later encounter after a coast.

I opened **Flights → Space stations** and chose **Move clear**.
Compare [at the station](lead/landing/near-104.png), [clear of
the arrays](lead/landing/clear-104.png) and [the 104 km orbit](lead/landing/arrived-104.png).
The orbital controller handed over [near 245 m](lead/landing/handover-104.png).
The local pilot [descended](lead/landing/descent-104.png) and settled
into [a low hover](lead/landing/hover-104.png). The instruction on the
deck led to **Rate → Settle −0.5**. Six seconds after [touchdown](lead/landing/landed-104.png)
the ship was still supported and Step outside was enabled. [Launch](lead/landing/launched-104.png)
set a 3 m/s climb. **Auto → To orbit** returned the ship to
[manual flight with zero thrust](lead/landing/orbit-104.png).

The initial Chromium checks used `2ad6582e`. The warning and last
four frames above are from Linux WebKit on a 390 × 844 touch layout.
Both engines completed the [full flight](../../../tests/lunar/approach.manual.ts)
on the gameplay code in `1db11345`. The shared link opens a separate
Sandbox flight. These checks used scheduled frame times and Low
graphics with software rendering.

## When a command is refused

At 80 seconds in a new Earth tutorial the ship is above water. The
[375 × 553 deck](lead/landing/water-before.png) could show the hazard
while the reason Approach did nothing fell below the fold. At
[320 × 480](lead/landing/row-before.png) the keys themselves were cut
short. Now the pilot can read [the height limit](lead/landing/water-after.png)
and [the low hover requirement](lead/landing/row-after.png) before
choosing a mode again. The site caution stays. I checked both ends of
each line and the tappable area of the keys on Chromium and Linux
WebKit at these sizes and at 412 × 732 with the [real lesson](../../../tests/m6-onboarding/lesson-active.pw.ts).
Secondary readings below the main message can still require scrolling.

## Returning to a lunar flight

These checks used a recovered flight with a circular orbit 107 km
above the Moon. At 7,900 kg the [fuel check](lead/landing/reserve.png)
kept every kilogram through the old ignition time. In a separate
Chromium run at 8,300 kg, Approach reached [a low hover](lead/landing/light-hover.png)
with 3,449 kg. The pilot still has to find a safe landing site.

A quick double tap on Approach could [drop back into Manual](lead/landing/second-before.png)
because the compact controls changed under the pilot's finger.
The panel now ignores repeats over a newly revealed direct mode within
12 CSS pixels and 300 ms of the original choice. This also covers the
edge of **‹ Modes** above Rate. Cut and keyboard input are always
available. The [recovered flight test](../../../tests/m6-onboarding/approach.pw.ts)
failed in both engines before the change. Now [Approach stays on](lead/landing/second-tap.png)
and a deliberate Manual tap cuts thrust. The panel checks also covered
To orbit and Cut in Chromium, Firefox and WebKit.

A [390 × 700 phone](lead/landing/reserve-taller.png) now shows both lines
of the refusal above the fuel and controls. The [panel cases](../../../tests/landing-deck/panel.pw.ts)
cover rapid taps, the edge of Modes and low hovers on both safe and
rough ground, including a 320 × 480 layout.

## From time warp to touchdown

I resumed the 107 km Moon flight with 14,000 kg, pitched up, tapped
Stop rotation and increased the clock to [100×](lead/landing/before-warp-check.png).
[Approach](lead/landing/after-warp-check.png) took over and slowed the
coast. At 8 m the [old view](lead/landing/hover-folded.png) left the
next action below the visible keys. The deck now explains [which mode
to use](lead/landing/warp-hover.png) and [where to find Settle](lead/landing/warp-rate.png).
After [landing](lead/landing/warp-landed.png), the engine was off,
the ship stayed supported for six seconds and the autosave warning
had cleared.

An early Linux WebKit run stopped with the ship [over uneven ground](lead/landing/warp-uneven.png).
Slightly different departure times can put the feet on different
patches of terrain. I changed the deck and the test to handle this
outcome. The warning now points to Rate. I [adjusted East](lead/landing/warp-move.png)
to 0.3 m/s, chose [Zero rates over clear ground](lead/landing/warp-stopped.png)
and [landed there](lead/landing/warp-second-site.png). The four WebKit
captures are from the successful replay. The flight above them used
Chromium. Both used 375 × 553 touch layouts with scheduled frame times,
software rendering, Low detail and the [real flight controls](../../../tests/m6-onboarding/approach.pw.ts).
All six journeys passed on the combined code, along with 102 landing
panel cases across Chromium, Firefox and Linux WebKit.

## Cut while Approach checks fuel

At the same starting height, with 12,000 kg, the [steering tray's
Cut](lead/landing/warp-cut-before.png) used to leave a burn counting
down to ignition. The keyboard's X did too. I replayed both inputs
from 100× during the [fuel check](lead/landing/warp-cut-pending.png).
The deck now shows [the cancellation](lead/landing/warp-cut-after.png)
by the gauges. After another 65 seconds of flight, the ship was
[still coasting](lead/landing/warp-cut-coast.png) with 12,000 kg,
zero thrust and no guidance.

The stills show the touch case in Chromium. I also checked both inputs
in Linux WebKit. All four [flight cases](../../../tests/m6-onboarding/approach.pw.ts)
passed on the 375 × 553 layout. I added the final fuel reading to
the assertions for the combined runs. The [input checks](G136/HANDOFF.md)
include paused trim, a separate countdown and controller events.

## How to land on a slope

In [G138](G138/HANDOFF.md), a pilot had an apparently clear site
on the Moon at 23.221736° N, 79.316611° W. The first warning came
10 cm above the surface. The ship was lost as the pads settled.
With the wider survey, the same pilot received a warning at hover.
Moving east, stopping and choosing Settle landed the ship intact.

The lead replayed three lunar sites with a simulated pilot at 60 Hz
and the landing deck running against a test DOM. At the original
site the pilot found room within four seconds of sideways flight.
A second flight at 28.478885° S, 103.526466° E gained clearance as
the ground fell away. The next command stayed visible up to a 16 m
gap and the ship landed. A third, at 54.130163° S, 96.302623° W,
had previously hit rising ground. The pilot stopped, climbed and
survived but still had rough terrain after 720 seconds travelling
east. Trying another direction matters.

At that third site, deliberately commanding 3 m/s east and 0.1 m/s
up from a 4 m gap put the ship 7.91 m underground after 52 seconds
with an intact hull. The new [flight test](../../../tests/landingSite.test.ts)
failed on the old code. After the fix the ship struck the slope on the
first step past zero clearance. The five flight checks there and the
48 landing journey cases passed. Chromium, WebKit and Firefox passed
all nine focused panel checks. The [uneven site](lead/landing/uneven-site.png)
and [uphill warning](lead/landing/low-gap.png) are WebKit instrument
fixtures at 320 × 480, with the surrounding game omitted.

The [repeat test](G139/HANDOFF.md) used a real guest flight at 375 × 553.
After a fuel check a second touch at the same point previously selected
[Manual](lead/landing/repeat-before.png). It now leaves
[Approach](lead/landing/repeat-after.png) engaged. On the same spot
a fast deliberate tap is indistinguishable from a repeat. Another
part of the button, Cut and keyboard controls remain available.

## Time to act on a fuel warning

OP88 found that a fixed hover throttle lifts the ship as it gets
lighter. A slight rise could silence the warning all the way to an
empty tank. Waiting for the live warning on a slow Rate descent could
also leave too little fuel to recover. Before the change, ten of
the eleven [flight checks](G141/HANDOFF.md) failed. Afterward all
eight pilots who waited three seconds before following the advice
landed intact. [Seven more recoveries](G140/HANDOFF.md) allowed
five seconds. Even with the extra delay each had over 21 kg left
on landing. A pilot starting with only 100 kg at 3,500 m over the
Moon saw the impact risk without an invitation to try Approach.

The lead exercised the [recovery control](lead/landing/fuel-approach.png)
in the 320 × 480 panel fixture. On Chromium and WebKit, wrapping
the Rate status initially clipped the bottom of Auto. Hiding the
decorative landing icon on narrow panels leaves the whole key visible.
The test checks the hit area, taps Auto then Approach and checks the
command. All 18 focused cases passed in Chromium, WebKit and Firefox,
including the uphill warning, trim, Auto choices and low hover.

At `43591fa9`, before the new fuel advice, the ten production
Approach cases and 162 landing panel cases passed. The former include
the full 100× lunar flight in Chromium and Linux WebKit. The contact
checks and the guidance both used the wider landing survey.

## A low-fuel Moon landing at 320 × 480

A working landing key still left room for a misleading mission.
The [first touchdown](lead/landing/short-before.png) asked the pilot to
launch for orbit with 13 kg. Part of both surface keys was below the
screen. The descent had also warned of an impact while the ship was
following the requested pace over a clear site.

The [flight test](../../../tests/m6-onboarding/approach.pw.ts) starts
from the lunar survey archive with a controlled position, attitude,
velocity and fuel load. The ship has 635 kg at 17 km and is falling
at 72 m/s above the seed 1 landing site. The pilot waits 90 seconds,
selects Rate, waits 11 seconds, then chooses Auto and Approach.
The browser advances the simulation clock. Control changes use touch.
The same trip ran in Chromium and Linux WebKit.

1. Wait for the [8 m warning](lead/landing/short-warning.png). After
   two seconds, [select Rate](lead/landing/short-rate.png). Half a
   second later select [Settle](lead/landing/short-active.png).
2. At [touchdown](lead/landing/short-landed.png), read the saved flight
   from the device archive and compare fuel with the display. Both
   surface keys must be in reach and the mission must point to Scan.
3. Close the panel and [scan](lead/landing/short-scan.png), then
   [collect](lead/landing/short-collect.png). The [receipt](lead/landing/short-survey.png)
   matches an extra discovery and sample in the saved flight. Fuel and
   position on the Moon are unchanged. Reopen the controls and step outside.

The [mission estimates](G147/HANDOFF.md) use the ascent controller's
fuel check on airless worlds. This is a deliberately depleted arrival.
It proves a pilot can finish this survey from the ground. It does not
supply fuel for a return flight. Above a different site, mean height or
terrain can prevent the same actions.

In a separate [sideways flight](G149/HANDOFF.md), a small movement
over clear ground at 8 m allowed the pilot to stop by selecting
Settle. A faster sideways descent at 3 m crashed. Choosing Zero rates
first gave the ship time to level. The [gear-down panel](lead/landing/gear-hover.png)
shows Settle again after the stop. At a [rough site](lead/landing/rough-hover.png)
the warning keeps the movement instructions. These two images come
from the isolated panel fixture. All 180 panel and excursion cases
passed on Chromium, Linux WebKit and Firefox in the focused run.

At [31 kg during a slow crossing](lead/landing/last-traverse.png),
the panel now keeps a possible landing step beside the risk. This is
a 320 × 480 Chromium fixture. The empty area above the controls is
outside the fixture. The [flight checks](G150/HANDOFF.md) used the
real controller and gear. With a delay of three seconds, Settle landed
both late 8 m crossings intact on an empty tank. In both runs Zero
rates followed by three seconds of hover left too little fuel.
From 3 m with faster drift, the pilot needed to stop first. Settle
at the first cue left 6 kg. The panel cannot promise a safe landing
after a longer wait or over a different slope.

## A dry survey and a valley climb

Both flights start from [seed 1 landings](G152/HANDOFF.md). Test setup
sets the fuel on stable support and verifies the flight. The [browser
tests](../../../tests/m6-onboarding/approach.pw.ts) then resume the saved
flight as a guest, use the real controls and read back the local archive.
The clock advances in fixed steps. These 320 × 480 Chromium captures
show the changes through `2749b668`.

* [On Mars with no fuel](lead/landing/dry-mars.png), Launch is disabled.
  The warning names the available action. Close the controls, scan and
  [collect](lead/landing/dry-survey.png). Reloading kept the ship on the
  pads with the discovery, sample and empty tank.
* In a [Moon valley](lead/landing/valley-start.png) the ship rests
  222 m below mean height. It cannot scan from the pads. The display
  gives the pilot a target of 233 m above the ground. Launch and raise
  Vertical to +10 m/s. [Previously](lead/landing/valley-before.png) the
  slider displaced the readings the pilot needed to know when to stop.
  [During the climb](lead/landing/valley-up.png) Pad gap now reads
  242.5 m above the selected speed. The pilot can see Zero rates in
  the mission step.
* At [hover](lead/landing/valley-hover.png), close the panel and scan.
  [Collecting dust](lead/landing/valley-survey.png) earns the sample.
  The warning is still visible because a powered hover cannot be
  saved. Reopen the controls, use Auto → Approach to return to 8 m
  and select Rate → Settle. [After touchdown](lead/landing/valley-landed.png)
  the display shows 765 kg and File report. The device save now
  contains both proofs, the landed ship and over 700 kg.

The [Io and Mars flights](G153/HANDOFF.md) cover a separate case.
At 3 m, deploying the gear could hide the fuel warning until the tank
ran dry. All four Io recoveries in the controller test landed with full
integrity. The [braking runs](G154/HANDOFF.md) distinguish a controlled
turn above the ground from a tilt too close to touchdown. A pilot who
ignores the first warning for nine seconds can still lose the ship.

## Leaving Mars after the first survey

The two starts use the same Mars landing. In the second run the test
sets the tank to 5,000 kg before verifying the archive. The rest of the
journey uses the displayed controls. These stills show the 320 × 480
Chromium layout.

With an empty tank the ship can still scan and collect. On [reloading
the survey](lead/landing/dry-report.png), the fuel warning stays beside
the instruction to file. Launch stays disabled. Choose Flights →
Missions → File report. The [receipt](lead/landing/dry-filed.png)
shows First light on Mars and two merit. A dry pilot can also follow
a field assignment on foot. A local warning takes precedence.

With 5,000 kg aboard, file First light and take [Sea trials](lead/landing/drive-trial.png).
The [old advice](lead/landing/drive-before.png) sent the pilot to saved
flights, even though the survey earned enough for a drive. The pilot can
now follow [Flights → Upgrades](lead/landing/drive-funds.png) directly
from the open landing deck.

1. [Review Jump drive 1](lead/landing/drive-review.png). Of the four
   data and two resources earned, it costs two data and one resource.
   The [receipt](lead/landing/drive-paid.png) names the drive, shows
   what it cost and agrees with the balance.
2. [Launch](lead/landing/drive-ready.png). Once the pads lift clear,
   [select Level](lead/landing/drive-up.png) and use [full throttle](lead/landing/drive-full.png).
   [Cut thrust](lead/landing/drive-cut.png) when Up reaches 1.000 km/s.
3. [Coast clear](lead/landing/drive-coast.png). The [mission board](lead/landing/drive-closed.png)
   still points to both fares when the pilot closes the deck.

The browser flight stops during the coast. The [controller flight](G156/HANDOFF.md)
continues to 131 km Pad gap, pays 500 kg each way to Lalande 21185 and
back, then restores at Earth with 1,308 kg and scans again. Sea trials
stays active. The return to Earth does not complete the Mars docking
objective. The [small moon flights](G155/HANDOFF.md) check the first
bearing only.

## Fuel warnings over uneven ground

On Mars the warning used to disappear over rough ground with 71 kg
left. The [repeat](G157/HANDOFF.md) kept the fuel warning beside the
hazard. Moving west for three seconds, stopping and settling left 11.7 kg.
Waiting in place until the fuel was gone lost the ship. The pilot
chooses the direction. The controller checks also cover a handover from
Approach to Rate or directly from Rate to Settle at 8 m on Mars and Io.
All four ships reached support with the hull intact.

## A second reading on Enceladus

The [first tests](G159/HANDOFF.md) found a way to reach the second reading
on Enceladus, Miranda, Mimas and Deimos. Simply speeding up a vertical
flight had ended in a crash on every one. The [four controller
flights](../../../tests/surfaceSurvey.test.ts) now use the planner's own
estimate. Each restores with the first reading, flies the turn, checks
the low point against terrain, files the second reading and restores
with both reports and 5 merit. A pilot who needs to land instead can
[keep the reading through touchdown](G160/HANDOFF.md).

The [browser flight](G164/HANDOFF.md) starts at the saved first reading.
The captures use a 320 × 480 touch viewport. The same journey ran at
1280 × 800 with a pointer.

| The pilot's decision | What is visible |
| --- | --- |
| [Respond to a collision warning](G164/phone-first.png) | The warning points to Orbit → Survey course. The ship has 17,455 kg of fuel. |
| [Inspect the proposed turn](G164/phone-review.png) | The current path ends on the surface. The planner explains the sideways burn. |
| [Fill the draft](G164/phone-survey-course.png) | The suggestion gives the time and Normal component. The numbers are editable. |
| [Review the burn](G164/phone-survey-burn.png) | The preview covers the burn. Normal 153.04 m/s and T+1159 s remain above the command to coast and execute. |
| [Return to 1×](G164/phone-second.png) | At 45.2° the ship has 16,653 kg left and the next action is Scan. |
| [Check the report](G164/phone-report.png) | The readings are 45.7° apart and the star has dropped below the horizon. |
| [File both readings](G164/phone-filed.png) | The pilot moves from Surveyor to Navigator with 5 merit. |

The [desktop chart](G164/desktop-review.png) and
[burn confirmation](G164/desktop-survey-burn.png) show the same route.
The [estimate](G163/HANDOFF.md) accounts for a short survey pass.
A high-latitude launch with little room can leave a ship on an unsafe
path within one revolution. The planner withholds the suggestion there.
No estimate guarantees that the ship remains in orbit indefinitely.

## Missing the survey turn

On Enceladus, add the proposed burn but leave the chart before choosing
Execute. In the earlier flight at 100× the game crossed the last 4 km
in less than half a second. Even a pilot who knew where to find the
landing controls could run out of time.

The [short phone test](../../../tests/e2e/manual-coast.spec.ts) starts
from a saved first reading. These Chromium captures show three decisions.

1. [Review the queued burn](lead/landing/survey-review.png). The warning
   names the action even when it replaces the mission objective.
2. Let the burn pass, then return to 100×. [Below 4.5 km on descent](lead/landing/survey-approach.png)
   the game drops to 1×. After six seconds the pilot still has 3.485 km
   of altitude. The warning points to Landing → Approach.
3. Open Flights → Landing controls → Auto and select Approach.
   [At handover](lead/landing/survey-recovery.png) the deck shows
   Approach, with the ship 3.409 km above the site. It no longer
   instructs the pilot to start the assist again.

Both the missed and successful turns passed in Chrome, Chromium and
Linux WebKit with a controlled animation clock. The missed-turn test
ends at handover. The [controller flight](../../../tests/surfaceSurvey.test.ts)
continues from the same archive through hover and Settle. The hull
and the first reading survived. A separate descent at 127 m/s on
Enceladus still reached hover after 25 seconds at 1×. A 30-second
delay lost the ship. See [OP110](../../../reviews/LOG.md#integrated-gameplay-reviews--opus-56-high).

## Departing with a reading

The first safeguard also held an intentional departure at 1× for
1,451 seconds on Enceladus. It could say Prepare to land just after
a successful prograde burn because the ship was still descending
slightly. The [new flight](../../../tests/surfaceSurvey.test.ts) turns
for the survey and then executes a 150 m/s prograde burn. The path
clears the terrain. A single request for 100× carries the ship out
of Enceladus's sphere of influence within 30 seconds of pilot time.

On a steep climb that risks leaving the moon, the pilot gets a warning
and can ask for time warp again. The [Deimos flight](../../../tests/bearingRecovery.test.ts)
chooses 100× briefly, returns to 1×, brakes and lands. The pilot can
still recover the first reading on reload. A further check found that
the prompt to press again remained after the pilot had already selected
100×. It also failed to appear for a second steep ascent after landing.
Both behaviours reproduced on `0977cfe1`. The [same flight](../../../tests/bearingRecovery.test.ts)
now checks that the prompt clears and the next takeoff gets its own
warning.

Closing the landing panel leaves Rate in control. A request for warp
while Rate was active sounded an alert but lost its explanation on
the next frame. A paused warp request could even count as accepting
an escape. In the [repeat flight](../../../tests/bearingRecovery.test.ts)
the pilot requests warp twice with Rate active, twice while steering
and once while paused. The clock stays at 1×. The pilot can still
ask for 100× after releasing the controls and acknowledging the risk.
This check reads the message from the instrument display model.
On the landing deck, Approach and gear contact suppress a climb
instruction from the scan objective at sites below the mean radius.

## Fuel for braking and the next departure

At a low hover on rough terrain, a climb can spend the last of the
landing reserve. The [sideways move](lead/landing/rough-sidestep.png)
starts the pilot toward a different site. After Zero rates, the
[braking status](lead/landing/rough-braking.png) lets the pilot wait
for drift to stop if enough fuel remains. These two captures isolate
the landing panel on a 320 × 480 test surface.

The [first low passes](G162/HANDOFF.md) identified the cost of the climb.
[An earlier warning](G166/HANDOFF.md) gave pilots more time to move.
[Delayed responses](G167/HANDOFF.md) and a second set of moving starts
showed that selecting Settle too early could carry the ship over
another rough patch. The [repeat](G168/HANDOFF.md) kept the warning
through braking. Of the 22 affected starts, 18 landed intact, up from
three. No pilot in that set was told to climb after selecting Settle.
On four other starts the original northward retry failed. Reversing
south landed all four. The [flight tests](G169/HANDOFF.md) include an
early Settle on Io and a Mercury touchdown with no fuel left.

With Jump drive 1 fitted, the pilot needs 1,000 kg for two 500 kg jumps.
The [first three climbs](G161/HANDOFF.md) and [Triton](G165/HANDOFF.md)
use the lowest whole-kilogram launch offer at 0°, 0° and another
3.2 seconds of full throttle after the Cut cue. These flights stop at
the quote. The [5,000 kg departure from Mars](G156/HANDOFF.md) includes
both paid jumps.

| Launch site | Fuel at launch | Fuel when checking the quote |
| --- | ---: | ---: |
| Mars | 3,495 kg | 1,028.80 kg |
| Moon | 1,729 kg | 1,013.51 kg |
| Io | 2,315 kg | 1,015.94 kg |
| Triton | 2,264 kg | 1,010.00 kg |

An extra second can still cost the fare. Cutting after four seconds
on Triton left 966.49 kg and triggered the low fuel warning.
When the pilot selects To orbit instead, the [assisted climb](../../../tests/surfaceSurvey.test.ts)
keeps its own instructions. The mission stops pricing a fresh launch
while the computer is flying.

## A late stop on Io

The initial [correction for drift](G169/HANDOFF.md) still left a gap.
At 8 m on Io with 53.6 seconds of hover fuel, a pilot following **Rough ·
Zero rates** could descend another 0.3 m while the engines arrested the
fall. Crossing 3.5 m replaced a workable sidestep with a climb. The
original flight crashed at 53.9 s. Calling for the stop at 5.2 m and
checking the predicted clearance while braking kept the pilot in control.
A stop at 19.8 s and one at 20.2 s both landed with 1.10 kg. Heading south
and taking three seconds per warning left 27.12 kg.

[Three replays](G171/HANDOFF.md) failed on the earlier build and passed
with the correction. The [paired runs](G170/HANDOFF.md) kept all previous
successes on two sets of selected difficult flights. Four more ships
landed across 668 starts. The original reviewer’s full set of 481 traces
was unavailable. This does not establish a general landing success rate.

### When adding fuel changed the instruction

Repeating the same approach with 57 seconds of hover exposed a problem
in the ordinary landing instructions. The deck called for a climb over
uneven ground. A pilot who climbed to 8 m and continued north ran dry
and crashed at 58.3 s. [The deck now calls for the same stop](G174/HANDOFF.md)
on both sides of the fuel warning. The [northbound replay](G175/HANDOFF.md)
landed with 8.98 kg. Flying west after a 3.4 s delay on the original
tank left 27.83 kg at touchdown. The [phone panel](G176/HANDOFF.md)
shows how the advice changes while stopping, moving and braking again.

In 15 paired flights, 11 landed on the earlier build and all 15
landed after this change. Opus independently repeated the delayed
stop. All four headings landed after 3.4 seconds. At 3.8 seconds
the ship could already be over the gear at 2.94 m. The warning then
stays on the hazard. The pilot must decide how to land or climb.
The game cannot guarantee a clear patch in any given direction.

## A landing that never finished on Mars

After a 1 m/s westward move and a stop, the ship remained perched on two
diagonally opposite feet for more than two minutes. A shared edge in the
terrain mesh caught a rounded foot. Using the normals of the [adjacent
faces](G172/HANDOFF.md) allowed the ship to roll naturally onto a third
pad. The original three-pad and 120-tick stability tests still apply.
A perfectly balanced artificial saddle can still hold just two feet.

The [Mars journey](G173/HANDOFF.md) reached support at 33.60 seconds with
103.37 kg. The streamed save was checked, transferred in memory and
restored onto fresh gear. Launch released the pads at 4.04 m and
accelerated to 2.99 m/s with 80.27 kg remaining. This exercise tested
the reader, verifier and simulation. Separate browser runs test storage.

## A refused warp followed by a successful one

Opus repeated the Deimos departure on both builds. Rate remained at
3 m/s while the controls explained the 1× lock. All six held axes
asked the pilot to release the controls. The original pause message
could stay visible at 2× for four seconds. The [retry test](../../../src/flight/actions.test.ts)
now checks that a successful tap immediately clears its own refusal
and preserves newer, unrelated information. The focused actions,
autopilot and survey run passed all 99 tests.

## Pausing with the steering keys open

Arm 20 m/s prograde in the cockpit on the distant start, open
**Controls**, then pause during alignment. At 320 × 568 the disabled
keys [covered the timer](lead/steering/pause-before.png) and the
physical readings. The [new view](lead/steering/pause-after.png)
keeps the countdown above the keys. Pe, heat and remaining Δv sit
between the keys on [short](lead/steering/pause-paused.png) and
[taller](lead/steering/pause-end.png) phones. Swipe up on the
disabled keys to reach sound and credits if they fall below the fold.

Resume, tap Pitch and pause again. At 320 × 480 the
[old notice](lead/steering/pause-manual-before.png) ran through
the keys. The [new notice](lead/steering/pause-manual.png) says
who stopped the burn and how much remained. The same layout kept the
sight clear with a [20 px root font in WebKit](lead/steering/pause-large-webkit.png).

The lead captured the Chromium comparisons against `d131bc65` and
that build with the pause changes applied. The touch checks in
[control tray](../../../tests/e2e/control-tray.spec.ts) and
[pause and credits](../../../tests/e2e/pause-credits.spec.ts)
passed on Chromium and Linux WebKit, 14 each. A separate Chromium
swipe test returned from sound to the header. All 51 flight action
and cockpit unit tests passed, including restoring the physical
display. These checks used simulated touch on Boat.

## The default camera during Pause

Opus asked for the same test without first changing the camera.
In chase on a 320 × 568 phone the [summary blocked the timer](lead/steering/chase-tpa-before.png)
and [obscured the reason the engine stopped](lead/steering/chase-manual-before.png).
The disabled keys now sit below the [whole countdown](lead/steering/chase-tpa-after.png)
and the [manual takeover notice](lead/steering/chase-manual-after.png).
The same notice was clear at [375 × 553 in WebKit](lead/steering/chase-webkit.png).
The lead used `b05aab4f` with and without the CSS change in `ce9c7e58`.
Only the cockpit moves its instruments. The separate landing controls
keep their own placement.

All 15 steering and pause cases passed in each of Chromium and Linux
WebKit, as did the separate Chromium swipe test and the type checks.

## More time to stop on Io

In [matched approaches](G177/HANDOFF.md) the pilot waited four seconds
after the rough ground warning before selecting Zero rates. Across
three fuel levels and four directions, every attempt failed on the old
timing. Moving the stop cue from 5.2 m to 5.7 m during slow descent
let all 12 land, including one that used the last fuel on touchdown.
The earlier warning kept all 48 successes at shorter delays. At the
other rough starts, 22 of 24 four-second attempts landed, up from four.
Giving the same advice earlier in a hover lost two good routes, so
the hover and fuel limits stayed put. These are simulation results.
Terrain can change between readings.

## A fresh guest on a phone

Start on the [homepage](lead/first/home.png) in an empty browser at
375 × 667. Choose Play as guest, then Start tutorial. [Scan Earth](lead/first/scan.png)
and collect the sample. Turn the phone sideways to open Orbit, return
to portrait, choose 10 m/s prograde and add the burn. Spend 20 seconds
reading the [comparison](lead/first/compare.png). Tap Execute next burn
directly, without Review burn. Turn the phone sideways during
[countdown](lead/first/countdown-landscape.png) and back. At normal
speed the game [credited 35.4 km](lead/first/check.png) on the first burn.

Open Flights → New & saved flights. Check the [local save](lead/first/saved.png)
and return to the introduction. The [old line](lead/first/return-before.png)
under Continue playing said cloud saves synced automatically. The
[new line](lead/first/return-home.png) identifies this browser as
the home of the guest save. A selected pilot sees the sign-in
condition even if their session has expired. [Continue playing](lead/first/returned.png)
returned to Earth with Inspect, Replay lesson and no armed burn.

These Chromium captures use `8313df82` before and the product changes
through `9182489b` after. The lead drove the built game against the
local account host from [the first flight fixture](../../../tests/e2e/first-flight.spec.ts)
with the graphics override removed. The browser had no saved settings
and used its ordinary clock. The stored Earth record held one survey,
one sample and 17,943.74 kg after the burn. No account was selected
and no account or external request was observed. The fixture used
emulated touch and did not contact Clerk.

The lead repeated the same trip in Linux WebKit before and after the
copy change. Both runs credited the 35.4 km burn. In the repeat, the
archive held one survey, one sample and 17,943.78 kg. The [guest
line](lead/first/webkit-guest.png) appeared beside Continue playing,
then the ship [reopened in orbit](lead/first/webkit-return.png).
The tests for [account links](../../../tests/e2e/flight-cloud.spec.ts)
also check the note for guests and selected pilots.

## Pause on a taller phone

With a 20 m/s burn armed at 375 × 667, Pause kept the flight log
above the steering keys in both [chase](lead/stop/chase-paused.png)
and [cockpit](lead/stop/cockpit-paused.png). The lead used Chromium
on the build from `538e0deb`. Letting the log expire for 8.5 seconds
left the ordinary objective hidden while the tray was open. Pitch
cancelled guidance on resume. Pausing again kept the cancellation
readable. The lead also checked 700, 736 and 812 px heights. The
paused view scrolls to sound and credits.

The specific overlap suspected in OP122 did not occur. The lead added
375 × 667 to the [tray checks](../../../tests/e2e/control-tray.spec.ts).
Both tests passed in Chromium and Linux WebKit. The earlier unit
failures reproduced on the old HUD test double. All six tests in
[the file](../../../src/flight/play.test.ts) passed with a typed double
that starts with the tray closed.

## When to stop moving sideways

At 8 m the [old instruction](G178/HANDOFF.md) could tell the pilot
to stop over the same uneven patch they were trying to leave.
[Crossing](G179/crossing.png) now says **Zero rates once clear**.
At 0.3 m/s the [clear site](G179/clear.png) names Zero rates again.
At 0.5 m/s a caution replaced the action with a speed target.
The lead reproduced that missing command on `a14fdff7`. After
`af230976` it stayed visible at 1 m/s on a [small phone](lead/stop/short.png)
in Chromium and a [taller phone](lead/stop/tall.png) in Linux WebKit.
These are isolated instrument views with supplied readings. Both sizes
passed touch checks in Chromium, Firefox and WebKit, including either
side of 0.5 m/s and slight upward and downward motion.

In the [flight comparison](G180/HANDOFF.md) the pilot stopped a
6 m Settle after 0.3 seconds or descended at 0.2 m/s and took one
second to tap. In both groups, 17 of 24 landed with the old command
and all 24 landed with the new one. This assumes the pilot recognises
the stop instruction on clear ground. A separate slow southbound
pilot with three seconds between inputs landed four of six from
5.5 m, down from six. On Mars the clear site passed before the pilot
could start Settle. On the Moon the pilot missed a short warning on
the way down. These are selected routes. The instructions do not
choose a route or brake automatically.

## Closing the tab during the first countdown

On `50697699` a guest opened /play in Chromium at 375 × 667. A touch
swipe brought the full [unarmed plan](lead/first/chromium-scroll.png)
into view. The pilot reviewed the burn and chose Execute. The
[last picture before leaving](lead/first/chromium-leave.png) shows
49.2 seconds to ignition and the collected sample. The check then
read the Earth slot, opened a second tab and closed the flight tab.
Those steps took a few more seconds.

Continue playing from the homepage opened [Flight recovered](lead/first/chromium-return.png)
with zero thrust, no ignition timer and the same sample. **Review
saved burn** showed [42.45 seconds remaining](lead/first/chromium-remaining.png)
at 10 m/s prograde. After explicit execution the [measured rise](lead/first/chromium-done.png)
was 35.4 km, 0.14 m below the preview. The guest kept one survey and
one sample. This was an ordinary browser session with touch emulation
and a real-time countdown. No account or outside request was needed.

A separate test on that revision [lost the sample](lead/first/collect-lost.png)
on Linux WebKit. It collected and reloaded in the same task, five
seconds into a 2,700-second countdown. A competing archive reader
made the loss repeatable. [The transaction trace](G187/HANDOFF.md)
shows how an exit write could get stuck behind the read. With
[earlier capture](G186/HANDOFF.md) all six immediate reloads passed,
with and without a busy reader in Chromium, Chrome and WebKit.
**Inspect**, 4 data, 2 resources and the unarmed 10 m/s plan at
T+2695 survived. Those runs do not guarantee that an arbitrary
process kill will let IndexedDB finish.

### Reloading on the survey notification

[G189](G189/HANDOFF.md) found that a full disk could leave the
interruption copy one edit behind even after storage became available
again. The next update was looking for the ID of a failed write.
On `3a7c8786`, a retry checks the most recent confirmed copy for that
flight. All five overlap cases passed, including two consecutive
failures and a replacement by another tab.

[G190](G190/HANDOFF.md) reloaded four seconds into the long countdown,
when Survey had notified other tabs and the pilot had just chosen
Collect. On `200bcda6`, Chromium kept the survey but lost the sample
three times in three tries. The previous recovery copy still needed
an ownership check. Even without the extra reader, that check began
1.44 ms after Collect and never returned before the page closed.

On `01766bab` the current survey now finishes its cleanup attempt
before clearing the warning and notifying other tabs. The lead ran
the new receipt test three times each in Chromium, Chrome and Linux
WebKit. All nine retained the sample, survey, 4 data, 2 resources and
the disarmed 10 m/s plan at T+2696. The browser test deliberately
collects and reloads in the same task. A pilot who collects while
the previous reward is still saving should wait for **Wait to reload**
to clear. A failed cleanup leaves the ordinary save intact and keeps
the ownership check on the next edit.

## Stopping over rough or clear ground

Before the correction, a Moon flight stopped at 8.19 m on Linux
WebKit at 375 × 553.
The deck said to [choose Settle](lead/stop/missing-settle.png)
but showed only Zero rates and Pace. The panel used the 4 m
ground warning to decide when to reveal Settle. Approach normally
hands over near 8 m. The [phone test](../../../tests/landing-deck/panel.pw.ts)
now taps the control without asking the browser to scroll it first.
The two isolated panels show the row after stopping on clear ground
at [320 × 480](lead/stop/settle-320.png) and [375 × 553](lead/stop/settle-375.png).
They use supplied readings, with no scene behind the deck.

The [orbital flight](../../../tests/m6-onboarding/approach.pw.ts)
started at 100× and used the game’s Approach from lunar orbit.
In this Linux WebKit run the [hover](lead/stop/warp-hover.png)
was already over a clear site. The pilot chose
[Rate and Settle](lead/stop/warp-rate.png), then
[landed](lead/stop/warp-landed.png) with 7,150 kg and the instruction
to scan. Chromium also landed. A different start can require a sidestep.

Over rough ground, the same stop now brings the axes back into reach.
On `08f9dd8b` East was completely outside the visible area after a
climb on both short phones. At [320 × 480](lead/stop/axes-320.png)
and [375 × 667](lead/stop/axes-375.png) the pilot can now choose East
or North. A quick second tap where Zero rates used to be leaves the
ship hovering. The [Io crossing](lead/stop/io-moving.png) keeps
fuel in view as the row changes. The short climb, clear-site stop
and late Io sidestep passed all 24 checks across Chromium, Firefox
and Linux WebKit on `200bcda6`.

## Where to stop on a slope

Following the original instructions on [Io](G182/HANDOFF.md) led
to repeated stops on the same slope and an empty tank at 82.8 s.
From the same 8 m hover, a pilot tapping once a second now lands
with 103.17 kg. On [Mimas and Dione](G183/HANDOFF.md) the ship
could lean more than 10° as it turned. At 5.1 m, allowing that
normal turn until the footprint cleared brought the supported
landings from 12 of 24 to 24 of 24. [The touch checks](G184/HANDOFF.md)
exercise both warnings with measured readings.

A pilot too close to the slope can set Vertical to +1 m/s. The deck
says [when to stop climbing](lead/stop/climb.png) near the 8 m hover.
In [the Io flight](G185/HANDOFF.md), climbing after 7.5 s of Settle
and stopping on cue led to a landing with 68.05 kg. The prompt applies
to a slow climb. It leaves Launch and deliberate faster ascent alone.

Over clear ground a new fuel warning used to replace **Zero rates**
as the pilot reached for it. The [pending command](lead/stop/pending-stop.png)
now stays in view if the reserve still covers braking, two taps and
descent. On Mercury this kept the pilot on a clear site and left
49.86 kg. [G188](G188/HANDOFF.md) found four more supported
landings and two losses in 1,975 selected flights. On the two lost
routes, stopping still carried the ship onto rough ground. The
panel reads the current footprint. It cannot tell whether a clear
patch will still be there after a slow tap and a braking manoeuvre.
Opus also checked 624 approaches with the stop held and released.
Keeping the stop visible avoids changing commands during a tap.
It did not improve landing rates across the other sites tested.
The suspected hidden stop during a critical alert could not be set.
It requires a free, fuelled ship, which excludes each critical state.

The climb speed used to disappear when the pilot tapped + once
and reached +0.1 m/s. On 64 selected approaches, Opus found three
lost landings when pilots stopped adjusting at that point. Both
short Chromium panels reproduced the immediate change from a speed
to **Slope too steep**. On `030478d5` pilots see +1 m/s through the
intermediate taps until they reach +0.8 m/s or come within a metre
of the stop height. Low fuel keeps its own instructions. The
[new test](../../../tests/landing-deck/panel.pw.ts) updates the
readings between taps. All 27 browser checks and 104 targeted
simulation and panel tests passed.

Opus compared 256 pairs of simulated approaches on Io, the Moon,
Mercury and Mars with 60 or 90 seconds of fuel. The pilot tapped +
every 0.3 or 1 second while the deck requested +1 m/s. Keeping that
speed in view gained eleven landings and lost none in this sample.
The check used real controls logic with stand-in page elements.
It cannot predict the success rate of a new player.

A separate Io approach to site 1001 started with 38 seconds of fuel.
Responding within two seconds worked. With three seconds per tap, the
pilot reached a hover at 3.83 m with the ground still uneven. The
sideways instruction gave way to a hazard warning after one tap.
At 23 seconds, East and South worked but West and North failed.
By 26 seconds, all four failed. Settling also failed at that point.
Telling every pilot to settle over rough ground would have lost
all 80 ships in a further test at 3.8 m with 14 seconds of fuel.
The deck keeps the warning if it cannot identify an affordable move.

## Changing time warp during an autosave

One Chromium flight on `e26386c1` lost the sample at the survey
notification. All 12 immediate repeats passed. [G191](G191/HANDOFF.md)
showed that a notification from the earlier plan could also trigger
the test. The test now listens only after the single writer queues
the survey. It still clicks Collect and reloads in the same task.

Changing warp up and back after queuing the survey exposed a separate
problem. The survey was verified but its interruption had yet to
retire. The next write needed to check the old copy's identity and
the browser could abandon that check on reload. Both Chromium repeats
on the earlier product restored **Collect C** instead of **Inspect**.
The original run did not record enough to tell which ordering it hit.

With `df9bfe0a`, the lead's Boat `bx_3khynkg7` passed 567 focused
checks. All 18 receipt reloads kept both rewards, the verified copy
and a disarmed burn. These were three repeats with and without the
warp change in Chromium, Chrome and Linux WebKit. The three touch
takeover checks from OP133 also passed. The button was visible in
the tested layout. The visibility assertion alone cannot establish
contrast or rule out clipping.

OP134 also found two ways to retain an older interruption during a
warp edit. One flight had just resumed from it. The other had failed
to refresh it on a full disk. The lead's two tests on `138e8f7d`
confirmed that neither attempted cleanup. After `b4eb3044`, the
archive can retire a copy at or before the version it contains.
The newer warp change still needs saving. All 140 checks across
resume, checkpoint and archive lifecycle passed. Those last two
failure tests use controlled storage and time.

A competing tab may still own the only interruption slot. A failed
cleanup can also leave an identity check ahead of the next write.
Wait for the new reward's own warning to clear before leaving.
An ordinary receipt says nothing about a collection made after it.

## Waiting for rewards on a short phone

The full lesson replay in Chromium caught an [unsaved sample](lead/slow-reward/old-sample.png)
at 320 × 480. The HUD occupied 24,517 pixels, above the 23,040 limit.
Most replays miss that frame because the archive verifies quickly.
The [regression](../../../tests/m6-onboarding/lesson-view.pw.ts) delays the
browser digest through Scan and Collect. With the earlier build
`45b1ea56`, both pending stages exceeded the limit on both engines.

The lead ran the same case on Boat `bx_j5wcy3d9` with `df73d582`.
Both engines passed. Scan and its next actions kept their rectangle
and all five tap points. Height, the collection limit and the warning
stay in view. While the receipt is visible and the reward is unsaved,
centre distance and temperature remain in the accessible description.
Inspect also leaves out the duplicate sample line. All three readings
return when the save finishes.

| Engine | Survey pending | Sample pending | Verified |
| --- | --- | --- | --- |
| Chromium | [22,428](lead/slow-reward/chromium/survey-pending.png) | [22,720](lead/slow-reward/chromium/sample-pending.png) | [22,864](lead/slow-reward/chromium/sample-verified.png) |
| Linux WebKit | [22,368](lead/slow-reward/webkit/survey-pending.png) | [22,685](lead/slow-reward/webkit/sample-pending.png) | [22,821](lead/slow-reward/webkit/sample-verified.png) |

### Collecting before accepting the lesson

OP137 pointed out that a pilot can use Scan before accepting the
invitation. The lead delayed the same write on `df73d582`. The
320 × 480 phone has a limit of 23,040 painted pixels. The earlier
Linux WebKit run counted 28,657 at survey, 30,556 at collection,
29,433 after saving and 42,092 when coasting at 2× during the
write. The retained earlier captures are from Chromium, which
counted [30,780](lead/slow-reward/invitation/earlier/sample-pending.json)
while the [invitation and sample](lead/slow-reward/invitation/earlier/sample-pending.png)
were visible. Starting the lesson and increasing warp left
[42,325 pixels](lead/slow-reward/invitation/earlier/coast-pending.json)
on the [coasting screen](lead/slow-reward/invitation/earlier/coast-pending.png).

On `f4d04c5c`, the same 44 px actions and compact hints now work
before the pilot accepts the lesson. The [phone test](../../../tests/m6-onboarding/lesson-view.pw.ts)
also checks Height, the target range, the save warning and each next
action. The first three columns follow the invitation. For the last
one the pilot accepted the lesson and changed warp with the sample
still pending. All four runs passed on Boat `bx_j5wcy3d9`.

| Engine | Survey pending | Sample pending | Sample verified | Coast at 2× |
| --- | --- | --- | --- | --- |
| Chromium | [21,725](lead/slow-reward/invitation/chromium/survey-pending.png) | [22,899](lead/slow-reward/invitation/chromium/sample-pending.png) | [22,972](lead/slow-reward/invitation/chromium/sample-verified.png) | [21,978](lead/slow-reward/invitation/chromium/coast-pending.png) |
| Linux WebKit | [21,668](lead/slow-reward/invitation/webkit/survey-pending.png) | [22,861](lead/slow-reward/invitation/webkit/sample-pending.png) | [22,942](lead/slow-reward/invitation/webkit/sample-verified.png) | [21,939](lead/slow-reward/invitation/webkit/coast-pending.png) |

The six checks at `93f36766` against the same bundle included two
more runs. While verification was still blocked, [the receipt
expired](lead/slow-reward/invitation/chromium/expired-pending.png).
The pilot could still see the save warning and the correct distance
after choosing [the Moon](lead/slow-reward/invitation/chromium/moon-pending.png)
and [returning to Earth](lead/slow-reward/invitation/chromium/returned-pending.png).
Both engines passed. Only the eventual successful write removed the warning.

## Braking after an interrupted survey turn

On Enceladus an aborted turn left the ship moving sideways at
94.8 m/s. The [earlier refusal](G194/before.png) sent the pilot back
to the very control that had just refused. [G192](G192/HANDOFF.md)
followed the ground-relative drift instead. [G193](G193/HANDOFF.md)
tried handing over to Approach just below its limit. While coasting
the drift rose above 80 m/s on Enceladus and Mimas. Both ships crashed.
Waiting for 75 m/s led to intact landings on both moons.

[G194](G194/HANDOFF.md) flew the actual controls on the short phone
through [the early refusal](G194/refused.png), [the handover](G194/ready.png)
and [descent](G194/lower.png). The deck's tilt and site row can need
scrolling. The next action, fuel and drift stayed in view.
The earlier “Slowing” label in G194 is superseded. In OP135's late
stops the wait to reach 75 m/s took 5,203 simulated seconds on
Enceladus and 4,840 on Mimas. That is about 22 and 20 minutes
respectively at Pace 4×. The guidance now says this can take minutes.

The lead replayed two more cases on Boat `bx_j5wcy3d9`. These
[automated flights](../../../tests/surfaceSurvey.test.ts) use the real
burn, flight controls and mission ledger. The separate
[deck checks](../../../tests/landing-deck/panel.pw.ts) use supplied
instrument readings to check layout and touch targets. The images
below show that isolated panel at 320 × 480 on `c4978bdb`.

- After a 60% abort on Enceladus the pilot started Rate near 7 km.
  The first advice had been to cut and open Orbit. Now the panel
  says [coast to 4.5 km](lead/abort/chromium/high.png). On descent
  [Zero rates](lead/abort/chromium/brake.png) and
  [the drift goal](lead/abort/chromium/slowing.png) give way to
  [Approach](lead/abort/chromium/ready.png). The flight landed with
  full integrity and kept the first reading across reload.
- After an 85% abort the test sets fuel to 1,500 kg to exercise a
  lighter ship. The turn gave it a clear orbit. Leaving Rate on
  could spoil the pass. The [Cut cue](lead/abort/chromium/coast.png)
  preserves that orbit. The next cue now says
  [close the panel to scan](lead/abort/chromium/clear-orbit.png).
  The pilot recorded the second reading at 1×. A separate replay
  coasted another 1,800 simulated seconds and stayed clear.

The three flight and advice regressions first failed with a scan
cue that omitted the open panel. All 87 tests across the three
focused files passed after the fix. One WebKit mount exceeded
30 seconds during the concurrent run. Both WebKit cases passed
alone, then all six deck checks passed on the current fixtures in
Chromium, Firefox and Linux WebKit at 320 × 480 and 390 × 844.

### The landing panel and the second reading

OP138 found that closing Landing while Rate held the ship high
hid the Cut cue. The lead reproduced this on Enceladus at 60% of
the planned burn. Opening the panel still gave the right advice.
On `cd32343e` the warning included the route back to Cut. OP140
found that the pilot still saw **Surface assist on** instead.
The test checked the forecast without checking which message won.
The open panel retained the forecast without thrust.

The other replay used a 90% abort on Mimas. The pilot chose Zero
rates at about 6 km and Cut two seconds after the cue. At 100×
the coast ended at 4,494 m with 46.6° between readings. Scanning
two seconds later worked in the probe. It also removed the mission
cue while the ship was still descending. The dedicated test brakes
first, waits for vertical speed under 0.1 m/s, closes the panel and
scans while Rate stays on. The second reading counts. The mission
brief now explains that option. During the fall the warning calls
for braking. During the hold the forecast assumes thrust stops.
A completed reading does not make the orbit safe.

Both flight checks and the two mission brief checks failed on
`9268a0d7` before the change. All 154 tests in the flight, guide,
mission brief and surface survey files passed on `8470e11d`, as
did the three type checks. `44f681a8` wraps one line for Prettier.

## Moon coast after collecting dust

OP139 asked whether selecting the Moon while the sample receipt
was still visible would hide a button or the warning. It dismisses
the receipt. **Rewards unsaved** stays visible until verification
finishes. The pilot then engages Autopilot to the Moon without
answering the invitation to resume the Earth tutorial.

On `6f353209` the old invitation exceeded the 23,040 pixel limit
in chase view. The short portrait version now says **Target → Earth**
beside **Resume lesson** and **Skip**. The full instruction is the
accessible description of Resume lesson. The table gives painted
pixels at 320 × 480 on the same low setting. The earlier replay reached
the coast eight ticks later. The other columns are from `72feaa30`.

| Engine | Earlier chase | Target change | Chase | Cockpit |
| --- | ---: | ---: | ---: | ---: |
| Chromium | [24,293](lead/slow-reward/invitation/coast/earlier/chromium/chase.png) | [19,175](lead/slow-reward/invitation/coast/chromium/selected.png) | [22,756](lead/slow-reward/invitation/coast/chromium/chase.png) | [21,192](lead/slow-reward/invitation/coast/chromium/cockpit.png) |
| Linux WebKit | [24,234](lead/slow-reward/invitation/coast/earlier/webkit/chase.png) | [19,165](lead/slow-reward/invitation/coast/webkit/selected.png) | [22,704](lead/slow-reward/invitation/coast/webkit/chase.png) | [21,141](lead/slow-reward/invitation/coast/webkit/cockpit.png) |

All four new checks passed. With sound open in both cameras, Pause,
Disengage, the sound choices and the lesson buttons stayed reachable.
See [Chromium chase](lead/slow-reward/invitation/coast/chromium/chase-sound.png)
and [WebKit cockpit](lead/slow-reward/invitation/coast/webkit/cockpit-sound.png).
The open sound menu was checked for reachability and overlap, separately
from the ordinary view counts.

## Keeping the same controls after Pause

On `6f353209`, moving the Moon hover from 390 × 844 to 844 × 390,
pausing, opening and closing sound, then resuming intermittently
moved the landing controls in Linux WebKit. Six of eleven instrumented
runs lost 20 pixels of scroll. Before the next physics tick the
power reading fell from 16.2% to zero. The Settle hint vanished and
the controls grew from 146 to 170 pixels tall. The browser clamped
the scroll position from 148 to 128. Restoring the hint did not
restore the position.

The two timing assertions on `124057cd` failed at both 16.2% Rate
and 25% Level trim. On `cad32f79` the display keeps the assisted
reading until the next simulation step or a replacement command.
Input still clears. Cut and direct trim replace the reading without
waiting for a step. All 113 flight, action and tick tests passed.
Six repeats of the unchanged phone test and two instrumented runs
passed. The [test](../../../tests/e2e/landing-flight.spec.ts)
checked the selected East adjustment. The [scroll log](lead/paused-rate/scroll.txt)
records position 148 [before Pause](lead/paused-rate/original.png)
and [after Resume](lead/paused-rate/recovered.png). The same hint
and power reading are visible in both captures. OP141 also compared
612 paused flights to uninterrupted twins and found no discrepancies
in the readings, advice or warnings on Resume, or in the ship state
one and 60 steps later.

### A longer lunar crossing

One Chromium run at 375 × 553 still had [uneven ground](lead/paused-rate/rough-crossing.png)
after the 45 seconds allowed by the test. The pilot could see
**Zero rates once clear**, an 8.58 m gap and an eastward speed
of 0.30 m/s. Six more browser runs started on clear sites. A
separate controller replay used an 8.5 m hover above the Moon at
0.895281615° N, 12.275359781° W with the same speed and seed 1.
After 45 seconds the gap was 7.52 m and the site still too steep.
The first clear reading came at 59.05 seconds. Zero rates, then
Settle at 67 seconds, led to stable support at 86.10 seconds with
full integrity. This was a different patch on the same world.

The phone test now allows up to four 45-second legs, checking the
visible action at each one and stopping at the first clear reading.
The landing criteria, controls, terrain and pilot speed are unchanged.

I replayed both legs by touch in Chromium at 375 × 553 on `758b3592`.
For a repeatable slope I set the Moon archive's starting pose to
0.895281615° N, 12.275532952° W, 17,008 m above the site, moving
down at 72 m/s with 7,200 kg of fuel. The game loaded that guest
flight. I switched to Rate and then Approach. The [hover](lead/paused-rate/hover.png)
stopped above a 5.3° slope. I set [East to +0.3 m/s](lead/paused-rate/leg-0.png).
After [45 seconds](lead/paused-rate/leg-1.png) the slope was still 5.4°
and the gap was 7.11 m. At 62.6 seconds the display changed to
[Zero rates to stop drift](lead/paused-rate/stop.png). The gap was
6.69 m. I stopped, selected [Settle](lead/paused-rate/warp-rate.png)
and [landed](lead/paused-rate/supported.png) with 5,652 kg left.

## Finding Cut after closing the landing panel

OP140 reproduced a standing reminder that hid the next step after
the pilot interrupted a survey turn and selected Rate above Approach
range. Both the controller test on `f97a9dab` and a Chromium replay of
the previous build showed [the reminder](lead/landing/survey-reminder.png).
The warning was present in memory but absent from the flight screen.

On `84f34576`, resume the saved Enceladus bearing, fill the survey
course, execute and abort about 60% through the burn. Return to 1×
above 6 km. Open Landing controls and choose Rate and Zero rates.
The [open panel](lead/landing/survey-hold.png) named Cut and the
coast to 4.5 km. Five seconds after closing it, at a 5.958 km gap,
both [Chromium](lead/landing/survey-cut.png) and
[Linux WebKit](lead/landing/survey-cut-webkit.png) showed
**Impact risk · Landing → Cut · Coast to 4.5 km** on two lines
at 320 × 480. In each replay the pilot reopened the panel from
Flights and tapped Cut. Power fell to 0.0%.

A second check held Rate for 40 simulated seconds after closing
the panel. The same warning won over the reminder on closing and
at the end in all five cases. Distances below are gaps over terrain.

| Moon | Burn flown | Switch to Rate near | Panel closed | After 40 s |
| --- | ---: | ---: | ---: | ---: |
| Enceladus | 50% | 8 km | 7.445 km | 7.448 km |
| Enceladus | 60% | 7 km | 6.632 km | 6.639 km |
| Enceladus | 75% | 6 km | 5.796 km | 5.743 km |
| Mimas | 60% | 7 km | 6.994 km | 7.019 km |
| Mimas | 90% | 7 km | 6.968 km | 7.017 km |

The 60% Enceladus controller test continues to touchdown and checks
the first reading in the save. It also substitutes a periapsis in
the relief envelope to check the Terrain variant and a timed sample
receipt to check that the pilot still sees the reward. Those two
inputs are synthetic.

## Waiting for the second bearing in Rate

OP142 found two ways to miss feedback in a powered hold. On
`758b3592` the Cut instruction still covered a refused heading
change, and the standing surface reminder returned at 45°. In
the controller replay, the pilot could still take the reading and
finish the survey at full integrity. The controls worked, but the
pilot had to guess when to use them.

On `1e2e46d5` the warning displaces only the routine surface
reminder during this hold. The test takes the first reading on
Enceladus, stops the turn at 75%, drops out of warp near 6 km,
arrests the descent with Zero rates, then closes the panel.
Stop rotation briefly explains why it cannot take over. After
four seconds the Cut instruction returns. If the pilot keeps
hovering, the bearing can reach 45°. The warning keeps the
forecast and names Scan at 1×. The test takes the second reading,
checks the receipt and confirms the return of the surface reminder.

That replay also revealed a throttle display problem. The pilot
could see the fuel count fall while the whole-percent gauge read
zero. A separate controller replay from the browser archive measured
0.189% power six seconds after the refused hold and 0.195% at the
second reading. Both the flight readout and the cockpit glyph test
failed before `680f01fb`. Now a positive value below 1% reads
**<1%**. The cockpit test decodes the selected texture coordinates
for low power, one per cent and an empty tank, including the last
fraction of a kilogram. The panel test supplies less than a tenth
of one per cent, a normal correction, a cut and an empty tank in
Chromium, Linux WebKit and Firefox. All three passed.

For the phone replay I used the [saved flight and touch steps](../../../tests/e2e/manual-coast.spec.ts)
at 320 × 480. Flying 528 ticks of the turn, then 832 ticks at
100×, left a 5.96 km gap in Rate. Stop rotation gave feedback and
the next cue led back to Cut. Both the open and closed panel read
zero afterwards. In a second, temporary variant I used 660 ticks
and 1,032 ticks respectively. I left Rate on, waited for the Scan
cue, scanned and filed the report for 5 merit. These four runs used
the same production sources as `680f01fb`. The older pictures show
the corrected Scan cue before the throttle change.

| Moment | Chromium | Linux WebKit |
| --- | --- | --- |
| Holding after 60% of the turn | [Power](lead/high-rate/power-chromium.png) | [Power](lead/high-rate/power-webkit.png) |
| Holding after 75% of the turn | [Cut cue](lead/high-rate/closed-chromium.png) | [Cut cue](lead/high-rate/closed-webkit.png) |
| Stop rotation while Rate is active | [Refusal](lead/high-rate/refused-chromium.png) | [Refusal](lead/high-rate/refused-webkit.png) |
| Previous gauge at the second reading | [Rounded to zero](lead/high-rate/old-chromium.png) | [Rounded to zero](lead/high-rate/old-webkit.png) |
| Corrected gauge at the second reading | [Scan](lead/high-rate/ready-chromium.png) | [Scan](lead/high-rate/ready-webkit.png) |
| Second reading accepted | [Receipt](lead/high-rate/receipt-chromium.png) | [Receipt](lead/high-rate/receipt-webkit.png) |

## Drift and a clear orbit

With Rate still on after closing the panel, the pilot could miss
the drift goal, the need to Cut to keep a clear orbit, or the need
to retarget before scanning. Tests covering all three cases failed
on `680f01fb`. On `0f345d0e`, the Mimas pilot sees the drift goal.
The lighter Enceladus ship reaches a clear orbit and the pilot sees
**Landing → Cut · Keep this orbit**. Changing targets at the second
bearing brings up **Target this world to scan**. Switching back to
Enceladus restores the Scan cue.

For the [phone replay](../../../tests/e2e/manual-coast.spec.ts),
I continued the 60% stop after Cut. I increased warp three steps
until the ship slowed to 1× at 4.5 km, chose Rate → Zero rates
again and closed Landing. These [Chromium](lead/high-rate/drift-chromium.png)
and [Linux WebKit](lead/high-rate/drift-webkit.png) captures show the
goal at 4.43 km. Both use the 320 × 480 working build before narrowing
the retarget change to Rate. The test follows the visible controls
and reads the same line the pilot sees.

I also compared the controller before and after this change using
the 30° S start, interrupting the actual guided burn at 50%, 60%,
70%, 75%, 80%, 85% and 90%. At 85% I set fuel to 1,500 kg before
the descent. I used 100× until automatic slowdown, waited five
seconds, chose Zero rates and closed the panel after six more
seconds. I sampled the assignment, flight log, forecast and
urgency each second for four simulated minutes. The earlier build
showed the surface reminder at all seven stops. The later build
left the clear orbit instruction visible at 85% and showed the
drift goal with the forecast at the other six stops. All 132 tests
in the survey, mission brief and flight action files passed.

### Coasting under Rate control

Rate can stop the engine while gravity slows a climb. Pressing Thrust
then gives the pilot manual control. In a first-reading replay on
Enceladus, OP144 saw **Thrust off** for the entire minute after selecting
Zero rates. The pilot needed the way to Approach. I repeated this
[with the flight controller](../../../tests/surfaceSurvey.test.ts) at
30° S. After six seconds of slowing, the ship was still climbing at
9.3 m/s. On `53c79649`, the closed view points to **Landing → Approach**
at 0% throttle. Before the stop it keeps the reminder for finding
Landing controls. All 133 tests in the survey, mission brief and
flight action files passed.

For the [touch replay](../../../tests/e2e/manual-coast.spec.ts), I
resumed the 60% stop at the drift goal. I chose a +2 m/s vertical
target for eight seconds, tapped Zero rates, closed Landing and
advanced six seconds. Compare the [old Chromium reading](lead/high-rate/coast-before.png)
on `0f345d0e` with [Chromium](lead/high-rate/coast-chromium.png) and
[Linux WebKit](lead/high-rate/coast-webkit.png) on `53c79649`.
All three show Rate, 0% and 117.0 m/s. Only the first tells the pilot
“Thrust off”. Both corrected views keep **Drift goal ≤75 m/s**.
An earlier +5 m/s setup reached the 4.5 km boundary and could call
for a different step. The test now checks the altitude before it
asserts the drift instruction.

## Choosing Approach before the ship climbs out of range

On `60e8143f` a pilot following the first warning on
[Mars](G195/mars-before.png) had just 68 kg left. On
[Io](G195/io-before.png) the same decision came with 33 kg.
Both ships crashed. In the [phone trials](G195/HANDOFF.md),
the warning appeared at 2 km while the pilot still had a choice.
[Auto](G195/mars-auto.png) exposed Approach and [Rate](G195/mars-settle.png)
led to Settle at the hover. These images show the trials identified
in G195. The [dense air checks](G196/HANDOFF.md) then found false
warnings on Venus and Titan. The estimate on `1ac6bc4d` accounts for
drag at the current speed during a steady Rate descent. OP150 landed
135 of 135 simulated Rate flights including 104 that used the cue.

A fixed throttle poses a different problem. As fuel burns off the
ship gets lighter. A pilot who chose Level in a hover can find the
ship climbing. It keeps climbing for a while even after engine cutoff.
In the [Level trials](G199/HANDOFF.md), tapping Approach immediately
was already too late in two flights. The controller either refused the
command above 5 km or accepted it and then cancelled on crossing 5 km.

On the second trial all 24 responses at three or five seconds ended
with full support. Sixteen well-fuelled controls stayed quiet. Ignoring
both prompts and climbing through the ceiling could leave a gap in
the warning on return. The final change keeps the caution while the
ship coasts back, with an urgent braking command first. It only offers
a manoeuvre while the fuel estimate supports it.

The [regression flights](../../../tests/landingReserve.test.ts) wait
five seconds before acting on six climbs across Earth, Mars, Io and
Mercury. Three more miss the first prompt, use Cut, then wait for
Approach. All nine failed against the old warning and landed on
`eb9d1588`. A healthy climb and a rapid fall above 5 km also passed.
The full landing reserve and risk suites passed 88 tests. A warning
cannot guarantee recovery after a delay. One very late Mars trial
ran dry just 11 cm above the surface.

### Flying the climb by touch

On `c2f0ad66` the [first prompt](lead/level/webkit-early-first.png)
offered Approach. In a second flight I kept Level engaged until
[the instruction changed to Cut](lead/level/chromium-late-cut.png).
The ship was 4,955 m above the pads and still climbing at 6.85 m/s.
After another five seconds I tapped Cut. The panel showed
[Coast to peak](lead/level/chromium-late-coast.png), then
[offered Approach again](lead/level/chromium-late-return.png) on the
way down. At the 8 m hover I deliberately waited for the
[low fuel reminder](lead/level/chromium-late-hover.png) before using
Rate, then Settle. Both flights in Chromium and both in Linux
WebKit reached [full support](lead/level/webkit-early-support.png)
with 100% hull and 20–23 kg left after that extra wait. In the
independent OP154 replay, settling promptly left about 258 kg on the
early flight and 165 kg after Cut. The warning about reloading in
flight reflects the pause in saving during the manoeuvre.

These four 320 × 480 touch tests used the development build on Boat
`bx_2t94attv`. To reproduce the start, open
`/play?seed=1&body=mercury&lat=0&lon=0` on low detail. In the test
setup before creating the flight ticks, raise the ship 4,775 m to
a 4,800 m pad gap and set fuel to 1,100 kg. Command Rate with three
zero targets, wait three seconds and tap Level. In the early cases
wait 2.5 seconds each before tapping Auto and Approach. On the
return after Cut, allow 1.5 seconds for each tap. Hold at 8 m until
the panel says **Low fuel · Rate → Settle −0.5** at 110–113 kg.
This took about 52 seconds on the early route and 31 seconds on the
late route in the replay. Then allow 1.5 seconds each before tapping
Rate and Settle. The test used the lunar
clock and checked the warning fit and control reach before tapping.
Only the initial position, fuel and Rate setting were supplied by
the test. The pilot still had to act on each warning.

The [paused panel checks](../../../tests/landing-deck/panel.pw.ts)
also cover 300 kg remaining on the Moon, rising at 3 m/s from
1,600 m. With three seconds at full thrust the simulated ship reached
114 m/s and its estimated peak passed 5 km. At 13% thrust it reached
13 m/s with a peak under 1.7 km. A test that expected both climbs
to be clear now requires a warning for the full burn and checks a
900 kg control. The manual takeover test now supplies the bound orbit
that a live flight carries. Both changes are confined to the tests.
The full panel suite on `eaf9efbc` passed all 78 tests in Chromium
(`bx_mf4jscu2`), Firefox (`bx_cmmeppqr`) and Linux WebKit
(`bx_43frfvue`). The final two assertions on `2623baba` check the
pilot's **Low fuel · Cut · Approach on descent** instruction as well
as the forecast, and verify that the clear climbs have no instruction.
All 234 panel checks passed again on `bx_jqby5h3h` using
`xvfb-run -a pnpm exec playwright test -c tests/landing-deck/playwright.config.ts --workers=2 --output=artifacts/check/landing-deck`.
These repeat the same cases and count only once in the run totals.

The five-second response above applies to slowly rising Level trim.
In the Moon replay with 300 kg and full manual throttle, Cut after
1.5 seconds led to a landing with 23 kg. Waiting two seconds led to
a crash. Cut immediately when the warning appears.

## Taking the second reading with the engine off

At 1× a coasting pilot saw [an impact forecast](G198/before.png)
through the entire Scan window. [The warning](G197/HANDOFF.md)
keeps the risk and shows [when to scan](G198/scan.png) or
[which world to target](G198/retarget.png). The
[seven touch flights](G198/HANDOFF.md) reached five merit in five
Chromium and two Linux WebKit runs. A dry ship can also scan.
Immediate collision warnings still take priority.

OP151 found that selecting 100× again after the reading or filing
could carry the ship into the surface about 10 to 32 real seconds
later. On `55c1c0ec`, the [eight phone replays](G200/HANDOFF.md)
include both moons, two engines and direct play or a reload.
The ship [slowed to 1×](G200/slowdown.png) near 4.5 km and
[refused another increase](G200/refused.png) on all 32 attempts.
The [impact warning](G200/urgent.png) stayed visible on the low pass.
The phone runs stopped before touchdown.

In three separate flight simulations the pilot filed at Enceladus
after 88% and 92% of the turn and at Mimas after 98%. The slowdown
left 4,474 m, 4,474 m and 4,497 m to the ground. After three seconds
the pilot selected Landing, Rate and Zero rates. Pace at 4× let the
drift fall below 75 m/s. The pilot then chose Approach, waited for
Hover, and used Rate and Settle at −0.5 m/s. All three reached stable
support with five merit, full hull and no reported save error. Earlier
attempts to skip the drift or hover step did not complete this route.
A pilot who ignores the slowdown can still crash.

## From the guest briefing to a responsive ship

All 25 [cold launches](lead/startup.csv) on `c2f0ad66` opened the
Earth briefing, chose **Fly on my own**, reached the high-detail
flight and accepted and released thrust. The clock starts at navigation
and includes the automated choice. Every transfer stayed below 4 MB
at flight readiness. The target is 15 MB and six seconds.

The first pass on Boat used software graphics. Linux WebKit and
Firefox took 9.13 and 8.27 seconds. I repeated the same five-browser
check twice on each of two more sandboxes, using fresh browser
profiles each time. All five Chromium, Chrome and Edge runs per
browser met the time target. WebKit and Firefox each missed it
three times in five runs, with medians of 7.04 and 6.01 seconds.
Each median mixes two conditions. All six misses came on the first
pass in a sandbox. The second pass had a fresh browser profile on a
machine that had just run the test. These Linux software runs cannot
establish the time to flight on a pilot's own device.

| Browser | First pass in each sandbox, seconds | Second pass in the same sandbox, seconds |
| --- | --- | --- |
| Linux WebKit | 9.13, 7.04, 8.68 | No repeat, 2.07, 3.19 |
| Firefox | 8.27, 6.01, 6.57 | No repeat, 2.07, 2.54 |

Launch times varied before these repairs. The [M8 release](../m8-release/HANDOFF.md)
records WebKit at 1.69 and 4.99 seconds and Firefox at 2.82 and 4.30.
The [M8 delivery test](../../w10/m8-finish/HANDOFF.md) recorded 3.45
and 2.15 seconds respectively. In the [orbital graphics pass](../orbital-light/HANDOFF.md)
one WebKit launch took 8.27 seconds and all 12 launches in an alternating
comparison met the target. Those runs had different assets and code.
None isolates what changed in this pass.

To repeat the check, run `xvfb-run -a node tools/perf/release/browser.ts`
after bundling. The test checks the initial response sizes and
separately records the time to flight. A successful exit alone
does not establish that the flight was ready within six seconds.

### Running the two builds side by side

I compared `28e6e9c2` and `c2f0ad66` with the same browser script
and fresh profiles. I checked the source revision and the hash of
the full file list on each switch. Each [pair](lead/startup-pairs.csv)
is two consecutive groups of five browser launches on one sandbox.
An early setup mistake left the old inventory beside the new bundle.
The host refused to start those three groups. I kept the inventory
with each build and restarted the entire comparison.

- Pairs 1–3 ran on the sandbox used for preparation. The previous
  build ran first, then the repair build ran first, then the previous
  one again. All 30 launches took between 0.78 and 1.78 seconds.
- Pairs 4–7 each ran in a separate new fork. The previous build went
  first twice. WebKit took 6,000.72 and 10,658.06 ms and Firefox took
  3,600.76 and 6,761.14 ms on those first runs. The repair went
  first twice. WebKit took 4,054.46 and 3,658.64 ms and Firefox took
  4,851.02 and 2,637.06 ms. Both browsers were faster on the second
  pass in all four forks, whichever build went first.
- All 35 repair launches and 32 of the 35 previous launches met
  six seconds. The repair transferred 47,580 more bytes at readiness
  in each comparison. The median of the seven time differences per
  browser ranged from 55 ms faster in WebKit to 159 ms slower in
  Chromium.

On the slowest WebKit launch, the boot script and stylesheet had
arrived by 1.11 seconds. The first sky submission took until 10.48
seconds and the ship was ready at 10.66. In the slow Firefox case
the same points were 0.86, 6.70 and 6.76 seconds. These marks narrow
the interval to investigate. They include other data requests and
work to prepare the scene, so they cannot assign the delay to any
one of them.

The previous build can also miss six seconds. The measurements are
sensitive to the order of the runs and the machine. They do not isolate
a cause or establish a speedup. They do not supersede the six slow
openings above. Measure a genuinely new visit on a real phone and
desktop before relying on the time target.
