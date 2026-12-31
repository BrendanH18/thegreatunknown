# V04 independent review of R04

**Changes needed** at `99605e22` against `97677c54`. Seven must-fix
findings and three minor findings. The highest risk is silent loss of
the ship during an ordinary fall from a hover.

I ran the game and tests on Boat `bx_t8gdjgse`. I verified the `src`
and `tests` Git trees against both revisions and confirmed the sandbox
stopped after testing.

## Original cases

| Item | Verdict | Replay |
| --- | --- | --- |
| M04.1 | Partly fixed | Seed 1 Rhea, T+62, −160 prograde. The Chromium HUD kept the impact warning on rails at 10,000× and 1,000× and slowed at 36.3–36.4 km, 507.2 m/s. The next press selected 2×. All 20 original integrated falls on the Moon, Mercury, Callisto and Rhea slowed with full hull. Findings 1, 2 and 6 still put other flights at risk. |
| M04.2 | Partly fixed | In fresh Earth Exploration, +6117.7 and +6117.5 at T+600 and −6117.7 at T+700 were refused with the 25 m/s explanation. +6092.7 was editable. All 90 original near-limit inputs were refused at 100–18,000 kg. All 18 revised slider maxima completed. See finding 4 for the remaining small-tank failure. |
| M04.3 | Fixed | Y over Mars (−4.5, 137.4) and Moon (15, 112) showed 33.0 m AGL for a 25 m pad gap with the 8 m ship offset. After Settle −0.5 at Pace 4× the Mars gap was 0.03 m and Y read **Landed on Mars**. |
| M05.5 | Partly fixed | Immediate Rate at the original cue still failed. A 0.27 s delay produced the turning warning at 19.3 m and 4.13 m/s down in Chromium. See finding 3. |
| M05.6 | Fixed for the original case | In the 25 m Moon hover, `]`, the increase-warp button and Flights → Space stations all explained the refusal on the open deck. See findings 7 and 9 for separate priority problems. |
| M12.1 | Fixed | With +10 at T+60, a second burn at 1e308 was refused before Add. T+9999999 produced **Partial path**, **1 of 2 burns covered** and **Forecast ends before burn 2**. Execute remained enabled and alignment began. |
| M02.2 | Fixed | In the first-flight lesson, T+60 and −350 prograde produced **Impact risk · Path reaches the ground on Earth** and **Check path**, with Execute still available. The warning was in view at 844×390, 1280×800 and 390×844. −100 warned about air, +10 restored **Forecast ready**. |

## Confirmed findings

### 1. Must-fix · Warp can still fly straight through a fall from a hover

On `/play?seed=1&body=moon&lat=15&lon=112`, use Rate with Vertical +10 m/s
and zero sideways targets. At 2,500 m pad gap choose Zero rates. Wait seven
seconds, Cut, close the deck and press `]` through 2×, 5×, 10× and 100×.
I allowed six ticks per rate. At Cut the pad gap was 2,531 m and the
inertial speed was only 4.48 m/s.

Expected the ground prompt on the first request or an automatic slowdown
with room to brake. Instead the burn-free fall ended in **Surface impact**
after 56.07 simulated seconds, without a prompt or slowdown. All seven
Moon attempts lost the ship. Three stopped increasing warp at 2×, 5× and
10× and reached the contact solver too fast. Four reached 100× and hit
the surface before any further increase. A 5,000 m climb also failed
(1/1). A 300 m climb correctly prompted (1/1). These flights used the
real pilot, landing controls, terrain and stepper from a fresh practice start.

I also flew it in Chromium at Pace 4×. I chose Zero rates at 2.521 km
pad gap, Cut at 2.552 km, closed the deck, then stepped up to 100×.
The log said **Impact risk · Check periapsis** throughout. It never
slowed. The ship hit at 91.2 m/s, hull 0% (1/1).

At `src/flight/groundGuard.ts:120–122` the next sample is half the
clearance divided by **current** speed plus surface rotation. From the
hover the first stride is about 139 s. Gravity accelerates the ship into
the surface long before then. The guard caches the whole skipped interval
as clear. Recalculate the bound with acceleration, including near the
top of a climb.

### 2. Must-fix · A late unarmed node suppresses the ground slowdown

Use the same stock Moon fall as `tests/groundWarp.test.ts` at 200 km,
latitude 20°, longitude 40°, heading 70°, speed 0.8 times circular.
In Orbit add +1 m/s prograde at T+912 s. Let the forecast finish, return
to flight **without** executing, and coast at 10,000×. Immediately on the
drop select Retrograde, allow 15 s to turn and hold full thrust.

Expected the earlier of the two safety stops. With no plan the ground
stop came at +773.4 s, 59.1 km up. Braking reached 15 m/s with 25.2 km
to spare. With the node, the first stop was **approaching burn** at
+871.95 s, only 20.9 km up. The ship crashed still doing over 1,060 m/s.
The equivalent Mercury test (T+583 s, impact at +592.95 s) crashed above
2,200 m/s instead of slowing to 15 m/s with 70.9 km left. Both paired
flights failed with the node and succeeded without it. Earlier nodes
still slowed the flight normally.

`src/flight/ticks.ts:417–429` passes the time to *alignment* as the
search limit to `src/flight/groundGuard.ts:61–63`. A contact just beyond
that limit is ignored even when the pilot has not armed the node and
must start braking well before alignment.

### 3. Must-fix · Selecting Rate at the original cue still gives a speed target until impact

From the Moon practice link above hold W for 1.75 s. Let go and select
Rate as soon as **Fast descent · Rate to brake** appears. In Chromium this
was at 24.5 m, 0.74 m/s down and 62° tilt, matching M05.5.

Expected an impact warning while the engine was inhibited and the ship
could no longer recover. Instead **Slow descent to 0.5 m/s** remained
above **Turning upright · thrust off**. The new warning never appeared.
About 4.6 s later the lower note changed to **Impact risk · little room
to brake** while the speed target stayed on top. Hard landing at about
5.2 s. Reproduced 1/1 in Chromium and 1/1 in the integrated flight test.
The same immediate takeover with Approach also crashed without the turn
warning. Delaying Rate by 16 more ticks did trigger it. Choosing Rate
16 ticks after releasing W, well before the cue, recovered at 20.6 m.

`src/ui/landingRisk.ts:655–666,681,707` assumes the ship is already
turning the right way at 0.3 rad/s and can give full upright lift as soon
as the engine restarts. Here the ship is still pitching **away** from
upright. The tests in `tests/tippedDescent.test.ts` wait 3–5 s after W
and miss this earlier takeover. Cover the first actual cue and account for
angular motion and available lift.

### 4. Must-fix · The planner still accepts burns it cannot ignite on a small tank

Start stock Earth Exploration. Make three separate one-burn plans, each
at T+600 s from the new planner opening. Execute each before entering the
next. Set Prograde +6092, then Normal +18, then Prograde +4 m/s. These
are the respective slider maxima. No fuel or attitude was injected.

Expected an up-front refusal with the required margin, or ignition. The
first two completed. The third showed ready and armed with 7.267 kg
and 5.342 m/s left. It spent fuel aligning, then stopped with **Not enough
fuel · 4.000 m/s remaining**, 5.429 kg left and no main thrust. All four
sequences of slider maxima failed on burn three, including Normal → Radial
→ Prograde, Prograde → Radial → Normal and Normal → Prograde → Normal.
Separately all 32 near-limit burns at 1, 2, 3, 4, 5, 6, 8 and 10 kg
failed to light across prograde, retrograde, normal and radial directions.

`src/core/burns.ts:11–13` scales both margins down to a quarter of
remaining Δv. At 7.267 kg this allows only 1.34 m/s for steering. Turning
costs more than that. `src/flight/planning.ts:216–220,253–258` accepts
the plan and `src/ship/guidance.ts:73–77` then stops it. The improved
failure message is accurate. The reserve needs to cover the actual turn
before offering execution.

### 5. Must-fix · The terrain warning disappears on a climb into a ridge

Reproduce in `openJourney(solarSystem(), 1, 'sandbox', start)` with a
stock, unpowered Rhea ship at epoch 21073920 s, inertial position in m
`(-718926.3440649217, 175582.07640090934, 216908.32501329435)` and
velocity in m/s `(103.76038984629393, 508.73893142477885, -254.1253252505515)`.
This is an inbound flyby starting above the terrain envelope. It passes
`checkOrbit`. Select 1,000×, let the guard slow the ship, then coast at
1× past periapsis with the deck closed.

Expected **Terrain risk** until clear of the ridge. The guard slowed
correctly and the HUD warned on the way in. At periapsis, still only
145 m above terrain, the warning vanished. For all 717 remaining ticks
the new HUD reported no hazard. The old guide on the same samples
warned on all 717. Hard landing 11.9 s later. Reproduced on both Rhea
and both Moon passes flown from above the terrain envelope. A further
12 low outbound starts on six worlds all struck rising ground without
a warning.

`src/game/guide.ts:115–123` treats the whole outbound arc as safe
when apoapsis exceeds the sphere of influence. Distance to the centre
increases while terrain clearance can still decrease. The guard at
`src/flight/groundGuard.ts:51–53` accounts for this distinction. Keep
the Deimos escape case quiet while checking the path through the
remaining terrain.

### 6. Must-fix · An old warp request authorizes a new fall after powered flight

From the same Moon practice hover, Cut, wait eight ticks and press `]`
**once**. The game records **Ground ahead · Press again to warp**
(see finding 9 for visibility). Do not confirm.
Use Rate +3 m/s for eight seconds and Zero rates for 20 s. At the new
stable hover, Cut again, wait eight ticks and press `]` once.

Expected a fresh warning on the new fall. The first request immediately
engaged 2× without a message. Reproduced on the Moon, Mercury, Europa
and Rhea (4/4), at new pad gaps of 49–64 m. I also let the Moon fall
in finding 2 slow normally, executed −250 m/s prograde at T+45 and
requested 2×. It went straight through after the burn. A fresh journey
from the identical post-burn ship and time required confirmation.

`src/flight/ticks.ts:227–238,420–429` remembers acceptance while
`src/flight/groundGuard.ts:25–28` resets only the search times. A powered
recovery at 1× can end the original danger without clearing that flag.
Invalidate the acknowledgement when thrust changes the trajectory.

### 7. Must-fix · A warp refusal hides the only live braking warning on the deck

Repeat finding 3 in the Moon hover. Select Rate immediately at the
first fast-descent cue. Keep the deck open. As soon as the lower line
says **Impact risk · little room to brake**, press `]`.

Expected the impact warning to remain visible. At 2.83 m above the
ground, 7.47 m/s down and 43° tilt, **Landing controls · Warp locked
at 1×** replaced it. The top line still said **Slow descent to 0.5 m/s**.
The ship crashed. Reproduced 1/1 in Chromium. In the delayed takeover
control the red turning warning stayed on the top line.

`src/ui/landing.ts:1015–1025` replaces the note whenever any caution
and a refusal coexist. A speed target on the top line does not mean
that the note is safe to replace. Give a live braking warning priority
over the refusal, or use a separate location.

### 8. Minor · An executable saved plan can lose the Delete control for its smaller burn

Use the old-save setup from `tests/e2e/manual-coast.spec.ts:47–67` with
1,000 kg in lunar orbit. Put +665 and +1 m/s prograde at T+900 and
T+2300. Select burn 2. The planner allows execution of 666 m/s and shows
**using steering reserve**. Expected to be able to remove 1 m/s and
execute the safer remainder. **Delete** is disabled with no reason.
The same happened with +650, +8 and +9 at 1,400 s intervals when
selecting the last burn (2/2 executable plans). With +677 and +1 the
plan correctly could not start, but deleting just the 1 was again
blocked. +654 and +1 allowed deletion. **Clear all burns** worked.

`src/ui/orbit.ts:301–307` and `src/flight/planning.ts:216–220` require
the full editing margin even for a deletion that reduces cost. The
execution check allows the smaller arming margin. Let pilots trim
older plans one burn at a time while retaining the execution check.

### 9. Minor · Confirmation and the 100× limit can both be invisible

Open the same Moon practice start, Cut, close the landing deck, wait
about half a second, then press `]` six times in quick succession.
Expected the ground warning to stay visible and a separate indication
of why warp was refused. The only text on the first and last presses
was **Impact risk · Thrust off**. The HUD showed 1×, 2×, 5×, 10×, 100×,
100×. The first silent refusal had already enabled the second press.
Reproduced 1/1 in Chromium and 1/1 through the flight and HUD models.
On the higher Rhea fall the cap message was visible.

`src/flight/actions.ts:509–511` issues the two refusals. The
`unsafeDescent` priority in `src/ui/index.ts:210–215` hides both while
`src/flight/ticks.ts:236–238` counts the first as seen. Keep the critical
warning and put the reason by the warp control.

### 10. Minor · Sustained low lunar warp allocates megabytes per tick

Start a stock ship with `circularStart(moon, arrivalTime, 6000, 20, 40, 70)`
and select 100,000×. Time 55 successive 1/60 s steps through the cockpit
and separately sample the guard on successive states of the initial conic.
Expected a small, bounded addition to the tick cost on a safe coast.
The whole step averaged 9.08 ms of CPU against 5.67 ms before R04.
All 55 ticks stayed at 100,000×, covering 91,667 s with at least 4.7 km
of clearance. At 11.5 km the corresponding means were 6.63 and 4.47 ms
over 65 uninterrupted ticks.

The guard alone averaged 951 terrain probes and 1.87 ms of CPU per
check at 6 km, 492 and 1.23 ms at 11.5 km. A separate V8 allocation
sample including collected objects estimated 1.92 MB and 1.06 MB per
check respectively. At 2.5 km the guard alone averaged 4.66 ms across
75 checks. The solver already drops warp frequently that low in both
builds. At 200 km the fast path averaged 0.74 µs with no terrain reads.
At 11.5 km and 1,000× the guard took about 40 µs. These are Boat CPU
and allocation measurements. I did not measure device frame rates
or establish a memory leak.

`src/flight/groundGuard.ts:114–120` repeatedly calls the allocating
Kepler solver (`src/physics/kepler.ts:9–25,66,83–87`) and terrain
sampling inside a single tick. The samples attributed most allocations
to terrain height, noise and Kepler calculations. Reuse state and
bound the search cost without skipping a possible contact.

## Other coverage

### Warp and terrain

* I integrated inertial motion independently with fourth-order Runge–Kutta,
  using the game's rotating terrain for height. Seed 42100 yielded 4,158
  usable starts out of 4,500 draws. I compared crossing times over 1,667 s
  plus the stock braking lead with the guard's predicted time before
  subtracting that lead. The sample covered both headings, spin, elliptic,
  hyperbolic, vertical and near-radial falls, grazing and high terrain,
  Deimos through large planets, and the generated binary `gen/1/11,0,1/1`.
  Of 920 near-rest or climbing starts, 204 predictions were over 5 s late
  and one missed outright. This measures prediction error, not 205 crashes.
  There were no false positives in 456 safe orbit and 470 flyby samples.
  One grazing pass within 5.23 m triggered a conservative warning.
* Under full flight dynamics at 100×, 15 of 20 low orbits completed four
  revolutions. The other five, on Miranda and Enceladus, slowed 67–69 s
  before actual ground contact, including a pass 1.85 orbits out. The
  7 km lunar orbit ran 15.3 revolutions at each of 1,000×, 10,000× and
  100,000× without a false stop. Departures from Deimos, Rhea and the
  Moon stopped for the change to Mars, Saturn and Earth respectively.
  A Moon fall with 0.5 kg of fuel slowed 71 s before contact at each
  of 2×, 5×, 10×, 100×, 1,000×, 10,000× and 100,000×.
* I found no recurring 1× loop or stuck warp. An uninterrupted high
  Rhea fall stayed fast until the braking window. The cap was clear
  when I tried to exceed it there. Even a 900 s window takes only 9 s
  at 100× if the pilot chooses to continue. A fresh journey forgot the
  previous warning. Frame changes reset it in `groundGuard.ts:34–38`.
  Powered recovery in the same frame is the exception in finding 6.

### Programs and controls

* Compared the old and new cockpits on all eight Autopilot programs.
  Descend to 250 m on the Moon and 500 m on Rhea, then Ascend to
  100 km, reached the same hover and orbit. Earth → Moon and Moon →
  Earth transfers ended at 98 km and 385 km respectively. Elapsed
  simulation time differed by less than 0.001 s and fuel by less than
  0.001 kg. Planning varied by up to 11 ticks. Altitude, Coast,
  Circularize and Fly burn plan (80, 40 and 30 m/s) matched exactly.
  Plane change agreed to within 0.001 s.
* Normal Rate landings and Approach to an 8 m hover produced no false
  turning warnings in ten flights across the Moon, Mars, Mercury, Europa
  and Rhea. On the delayed takeover the warp refusal occupied the note
  while the red turning warning stayed visible above it.
* The full suite included the Moon course, surface survey and survey turn,
  Pace, station approach and Earth Return. I did not find a new failure
  in those journeys. The flight tests covered manual braking with the
  stock engine as well as coast predictions.

### Partial forecasts and saves

Executing a covered burn does not authorize travel along the unknown
part. With +10 at T+60 and +10 at T+9999999 the first forecast covered
90,430 s. Guidance stopped after 60.5 s, leaving one unarmed node. The
next projection covered zero burns and refused execution. With +60 at
T+60, +20 at T+900 and +10 at T+9999999 I had to execute each covered
burn separately. The third was again blocked. A first −350 m/s burn
that predicted surface contact before the distant burn blocked the pair.
An air-grazing −100 m/s first burn could still be chosen. The prediction
is ballistic. The check limits automatic execution. Pilots still need
to review the path as more of it comes into range.

I resumed four archived lunar plans and one with a second burn at
epoch 10¹⁰ s. All five could be cleared. Removing the distant burn
left Execute enabled for the first. A deliberately injected 1e308 epoch
was rejected at load by the existing save validator, which requires
distinct 1/60 s ticks. It cannot be entered through the repaired UI.

### Changed expectations

Both edits are justified. The 6107 + 10 m/s checkpoint plan would violate
the 6092.7 m/s limit on entry. The 6080 + 10 plan is admitted and 3 s of
thrust still drives it over budget, exercising the same autosave and
editing assertions. The revised checkpoint test also passed on old source.

The Deimos climb at 3 m/s from latitude 15°, longitude 0°, Cut at 89 m,
had an apoapsis of 8,960 m, beyond the 8,143 m sphere. I followed it to Mars
after 840 s without impact. Slower climbs at 1.5 and 2.5 m/s still warned.
The Enceladus control warned before its unpowered fall back in 304 s.
The Deimos example is correct. It does not cover the outbound ridge
in finding 5.

## Test evidence

* Full unit suite and browser groups ran concurrently. All 312 unit
  files passed, with 3,476 passes and three skips.
* Ran `flight-warnings`, `impact-alerts`, `orbit-lesson`, `landing-controls`,
  `landing-flight`, `manual-coast` and all four `autopilot` specs on
  Chromium and WebKit. The initial run had 115 passes, four expected
  WebKit skips (two safe-area and two fault-injection tests) and
  one Chromium timeout waiting on the clock in `flight-warnings.spec.ts:152`.
  That test passed in isolation with its original timeout. Final results
  were 60 Chromium passes and 56 WebKit passes. All 12 new cases
  passed on the first run.
* Against a separate build of the old source, all six new browser
  cases failed in both engines (12/12). The open deck missed the reason
  at all three sizes, the saved burn was executable, the 1e308 edit was
  still a draft and the lesson lacked the impact warning.
* Nine affected unit files against old source gave 29 failures and
  140 passes. I excluded the direct guard test because the module did
  not exist. Eleven of 14 runnable warp cases and the three late-turn
  cases failed. Safe controls passed. Some old-source failures were
  missing exports (`steeringReserve`, `whereabouts`, `pathDanger`).
  Supplying only the reserve formula in the test harness still gave
  seven behavioural failures in eight reserve cases. The two-burn
  control passed on both versions.
