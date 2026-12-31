# M02 · First flight on desktop

Reviewed `891ea1ccd23b971aab9f91694ed4cf4254b1c78d` on Boat `bx_qxrkdtv8`.

## Confirmed

### Misleading · The return objective tells a ship parked at the Moon to track Earth range

1. Survey and collect dust at Earth and the Moon. After the lunar sortie,
   file Ground truth and follow Fuel for Earth to Far Lantern. Use Service
   ship, Depart, Move clear, then close the station controls.
2. Follow Target Earth in the target selector. Leave Autopilot off. Watch
   the objective, advance time and open Orbit. Return to flight. Switch
   the target to Moon and back to Earth. Finally open Autopilot.

**Expected** a departure instruction while the ship is still bound to
the Moon, such as Autopilot → Fly to… → Earth. Tracking distance alone
cannot start this transfer.

**Observed** “Track Earth range for return” at 1×, 1,000× and 10,000×.
The distance rose and fell but the Moon altitude stayed at 4,378 km.
Orbit showed no planned burns, Pe and Ap both 6,116 km from the Moon's
centre and a closest Earth range of 357,511 km over the next 11 h 55 min.
Closing Orbit brought back the same objective. Autopilot had a viable
Earth route for 3,727 of 6,109 m/s, including a 546 m/s departure burn.
Choosing Engage on this plan delivered the ship to a 385.3 km Earth orbit.

**Frequency** 2/2 selections of Earth on the same serviced flight. This
persisted after checking the forecast and returning warp to 1×.

**Source** `src/game/guide.ts:690–703` handles an unplanned outbound
flight explicitly, but sends the inverse trip to the range-only fallback
when there is no forecast. Leaving Orbit calls `planning.close()` in
`src/flight/actions.ts:211`, which clears the trajectory at
`src/flight/planning.ts:80–87`. This is the normal state in flight.

[Objective](targetEarth.jpg) · [Closed lunar orbit](return-map.jpg) ·
[Available return plan](return-plan.jpg)

### Rough · The tutorial hides predicted surface contact on a wrong-way burn

1. Start the Earth tutorial as a guest. Press F, wait for the survey, press C,
   then M. Leave T+ at 60 s. Enter −350 in Prograde and choose Add burn.
2. Wait for the forecast. Compare the result with Flight model and units
   expanded, or choose Skip without changing the plan.

**Expected** the pilot could read that this specific plan reaches Earth's
surface before deciding whether to execute it.

**Observed** the lesson correctly says to use +10 m/s instead, but the
visible forecast just says “Forecast ready”. The line on the plot ends at
Earth and Execute next burn is enabled. Only expanding Flight model and
units or skipping reveals “surface” and the closest approach to Earth's
centre of 6,371 km at +0:18:47 on the fresh flight. In the other flight I
chose Execute. The countdown began immediately, and the explicit air entry
and impact warnings appeared during thrust, after the orbit had changed.

**Frequency** 3/3 profiles. Fresh Earth plans at 1440 × 900 and 1280 × 800
and an edited plan after a previous wrong-way burn at 1366 × 768. Switching
the lesson off exposed the same paused plan's forecast in both attempts
where I tried Skip. At 1280 × 800 I chose Use 10 m/s and Update burn and
got a valid +35.4 km preview. The problem is the visibility of the hazard.

**Source** `src/flight/planning.ts:146–150` correctly treats a path ending at
the surface as a completed prediction. `src/ui/orbit.ts:496–507` applies
the teaching layout on a ready forecast. `src/ui/orbit.css:341–370`
supplies the generic label and hides the forecast, route and closest approach.
`src/ui/orbit.ts:95–96,669–675` puts those readings in the collapsed details.
`src/ui/orbitPlot.ts:244–250` drops the Closest marker in the lesson when
the target is Earth, even when the path ends at the surface.

[Tutorial](hidden-surface.jpg) · [Same plan after Skip](plain-surface.jpg) ·
[Impact risk during the burn](thrustDanger.jpg)

## Suspected

None.

## Preferences

None recorded.

## Coverage

Playwright 1.66 drove Chromium with keyboard and mouse on the built game.
The main flight and a separate recovery flight used new 1366 × 768 profiles
on the local preview. Its guest entry says Play now. Two more profiles used
the account-enabled homepage with the local test host and fixture issuer
at 1440 × 900 and 1280 × 800, choosing Play as guest. A fifth profile used
Sandbox for the hard landing and retry. Only graphics settings
were seeded (Low at 0.5 scale). No saved flights, game clock or flight state
were injected.

- Started from the Earth briefing, chose Fly silent, scanned and collected,
  planned a +10 m/s burn, compared the orbits, paused and resumed the
  countdown, then checked the lesson's result. The predicted and measured
  apoapsis both read 435.4 km, with −0.19 m difference.
- Tried C before and during Scan, M before surveying, and flew −10 m/s.
  The lesson returned to planning. Aborted the next burn, encountered
  Meridian and followed Clear all burns and Move clear. At 100,000× warp
  the lesson still offered another plan. Steering with W cancelled the
  next attempt and Review saved burn reopened the comparison.
- Flew the −350 m/s edit. The game locked warp at 1× in air. The heat shield
  ablated and the hull failed at 20.2 km. Load earlier checkpoint restored
  the 399.3 km flight with a sound hull, 17,879 kg of fuel, Earth surveyed,
  the sample collected and the old burn disarmed.
- Chose Preview Moon trip and Engage. Scanned and collected during lunar
  capture and accepted Ground truth. Reload loses rewards cleared on
  arrival. The guest autosave listed Moon orbit with two worlds surveyed.
  The ship reached 108 km with 3,882 kg left. Approach refused the descent
  on that tank. Followed the mission's refuelling route through Space
  stations, a quoted transfer, Guided approach, Capture and Service ship
  at Far Lantern. Depart and Move clear allowed Change altitude to 104 km.
- Used Landing controls → Auto → Approach, then Rate and Settle −0.5
  over clear ground at an 8 m hover. Waited for support and stepped out.
  Walked with Shift+W, used Face target and the site selector, checked
  early and duplicate collection, took two different samples with C,
  checked the field log, and boarded from 8.1 m after 54.4 m on foot.
- Launch established the promised 3 m/s climb. Auto → To orbit reached
  40 km. The [filed report](filed.jpg) agreed with the field log
  (684.4 m and 683.8 m, 0.6 m lower). Filing awarded four merit and
  Surveyor. The second Far Lantern visit refilled 867 kg to 18,000 kg.
- Flew the Autopilot return to Earth, then chose Jump drive 1 from the
  survey guide's suggestions. It cost the quoted two data and one resource.
  Continue playing at the homepage restored Earth orbit at 385.3 km with
  4,440 kg of fuel, two surveys, the [level 1 drive](savedUpgrade.jpg),
  eight data and three resources. Reports still showed both Moon samples
  and four merit.
- In Sandbox → Landing → Moon, cut thrust at 25 m and ignored the warning.
  A hard landing destroyed the hull. Try again restored the 25 m hover.
  After a second cut, following “Rate to brake” stopped the fall at 22 m.
  Settle −0.5 landed the ship at zero drift with 100% hull.

## Limits

One complete Exploration round trip. The hard landing used the practice
start. Desktop Chromium with software rendering only. I did not test touch,
hardware performance, other browsers, live sign-in or cloud sync.
