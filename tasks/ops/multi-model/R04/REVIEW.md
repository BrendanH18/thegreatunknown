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

## Recheck of a7ab3823

**Changes needed.** All ten original reproductions improved as intended.
The automatic slowdown still misses real ground contacts at 100× on
several moons. Two existing browser tests also cannot enter their setup
burn. The flight and test details below are for `a7ab3823` in Boat
`bx_umqrzrgf`. I checked the source and test trees against the checkout.

### 1. Replay of the ten findings

| # | Verdict on the original case | Result |
| --- | --- | --- |
| 1 | Fixed | All seven fresh Moon falls from 2,531 m pad gap asked on the first request. The 5,031 m fall slowed at 4,920 m clearance. Mercury also prompted. See A for a separate loss on a perturbed orbit. |
| 2 | Fixed | With the unarmed +1 m/s burns at T+912 on the Moon and T+583 on Mercury the guard slowed at +773.41 s and +327.26 s. Actual retrograde braking to 15 m/s left 25.2 km and 70.9 km respectively. |
| 3 | Fixed | Immediate Rate and Approach at the lunar fast-descent cue showed the red turning warning from the first tick at 24.53 m, 61.2° of tilt. It lasted 319 ticks. The early takeover recovered with 20.6 m left. |
| 4 | Fixed | All four +6092, +18, +4 sequences now refuse the last burn before alignment. Across four directions, 24 near-empty cases at 1–6 kg were refused and 40 allowed burns at 8–18,000 kg completed. See C for a different problem between burns. |
| 5 | Fixed | The Rhea ridge in the report warned on all 717 outbound ticks. Both Rhea, both lunar and two additional Miranda ridge crossings warned through contact. |
| 6 | Fixed | The first press after a powered recovery prompted on the Moon, Mercury, Europa and Rhea. The −250 m/s burn and a fresh journey at the same state both required another confirmation. |
| 7 | Fixed | At the original cue and again when the pilot reported little braking room, the deck kept the red warning and showed the 1× refusal separately. |
| 8 | Fixed | Delete and Clear worked on five restored plans in Chromium, including +665/+1, +677/+1, +650/+8/+9 and a late second burn. Removing +1 left the +665 executable and the +677 blocked with a reason. |
| 9 | Fixed | Both mobile sizes in Chromium and WebKit showed **Impact risk · Press again to warp** and **Impact risk · Warp limit 100×** with the deck shut. |
| 10 | Fixed for sustained warp | At 6 km and 100,000×, 55 uninterrupted ticks averaged 4.64 ms CPU versus 4.31 ms on the pre-repair build. V8 sampling including collected objects estimated 0.30 MB per guard check, previously 1.92 MB. At 11.5 km the estimate was 0.23 MB. At 2.5 km it still reached 2.10 MB when forcing 100,000× back on every tick. Both versions dropped warp on all 40 of those steps, so this was not a sustained rate. CPU times are from a shared Boat run. |

The isolated guard at 100,000× averaged 154 terrain reads and 0.58 ms
CPU at 6 km, 68 reads and 0.34 ms at 11.5 km, and 1,116 reads and 4.07 ms
at 2.5 km. At 200 km it took 1.16 µs with no terrain reads. At 11.5 km
and 1,000× it cost 29 µs.

### 2. Can warp still lose the ship?

**A · Must-fix · A 100× coast can reach the surface without slowing.**
I saw the general terrain and impact warnings. I did not see a completely
silent loss. The automatic return to 1× and its ground message never came.

1. In Sol, seed 1, make a Sandbox flight with
   `circularStart(miranda, 21074220, 3000, 0, 0, 90)`. It passes
   `checkOrbit`. Leave the stock ship unpowered, without nodes or assists.
2. Press `]` through 2×, 5×, 10× and 100×, allowing five 1/60 s ticks
   at each rate. Coast without further input. Repeat on Mimas at 2,600 m.
3. Expect one automatic slowdown with time to act. Instead, in the full
   flight loop Miranda ended in a hard landing at +3729.75 s and Mimas
   in surface impact at +3714.60 s. On those same trajectories a new
   guard queried every 20 ticks had already found the danger by +3674.75 s
   at 200 m and 314 m clearance respectively.

I saved each starting orbit through the game and resumed it in WebKit.
Both went from 100× to hull 0% without a slowdown, at 135.3 and 109.1 m/s.
The HUD said **Terrain risk** and then **Impact risk · Check periapsis**.
The Flight log never said **Back to 1× · ground ahead**. This happened
on 6 of 10 deliberately low circular starts on Miranda, Enceladus, Mimas
and Deimos. Three slowed and one was still clear at the end of the run.
Of 210 additional low-orbit starts, a coarse screen flagged 39. I replayed
the first three flagged on each of the four affected moons in the real
flight loop and confirmed all 12. That selected sample is not a population
failure rate.

`src/flight/groundGuard.ts:81–89,119–125` reuses an unperturbed conic
for up to `r * sqrt(r / mu)` seconds. At 100× the ship takes the numerical
path with other bodies' gravity (`src/flight/ticks.ts:435–451`,
`src/physics/integration.ts:180–196`). At Miranda that cache can live
about half an hour of simulated time. A safe stride along the cached
path gives no bound on the ship's displacement from it. Recheck close
passes from the live state when the numerical path can diverge. Keep
both circles as integrated regressions.

**Independent controls.** I integrated 4,158 two-body starts over spinning
terrain by fourth-order Runge–Kutta, allowing for the 8 m gear offset.
There were 2,882 detections and 1,276 clear results, no misses or timing
errors over five seconds late. This covered elliptic, hyperbolic, radial,
near-radial, grazing, slow and rising starts, safe orbits and flybys in
both directions, including a generated binary. It tests the search on a
fresh path. The numerical flights above test reusing it.

I independently sampled 700,900 terrain pairs and searched locally for
steep rises on 530 airless terrain bodies, 21 in Sol and 509 generated,
in 66 systems including 12 binaries. The largest short grade was 0.559.
The largest rise relative to the longer-distance bound was 0.486.
No measured terrain height changed after map preparation. Airless
flight uses analytic terrain (`src/planet/flightGround.ts:6–35`).
This samples actual worlds and seeds and cannot prove every possible
seed meets the bounds.

The 0.5 kg lunar fall slowed at 32.95 km at every rate from 2× through
100,000×. All six directed SOI entries interrupted warp before ground,
including two very fast approaches to Deimos. Cancelling an armed burn
at +100, +740, +775, +835 and +873 s returned control at 1×. Five ticks
of main thrust, surge or strafe required a fresh warning. Pitch, yaw
and roll alone kept the answer for the same fall.

### 3. Unnecessary slowdowns and warnings

**B · Minor · The same stale prediction can stop a safe pass.**
Start a seed 1 Sandbox ship with
`circularStart(rhea, 21074220, 1200, 20, 40, 90)`, set 100× and
resume 100× after each interruption for three orbits. Expect an
uninterrupted coast. The ship dropped to 1× for **ground ahead** at
+3218 s and +32082 s. The whole three-orbit minimum clearance was
79.6 m. With heading −90° the same run stopped once at +6661 s and
never came within 283.6 m of the surface. A fresh guard returned no
imminent contact at all three stops. One press resumed the coast in
each case. See the same source lines as A in
`src/flight/groundGuard.ts:81–89,119–125`.

I saw no repeated refusal for a single uninterrupted fall and no stuck
warp. Four orbits each way at 3.5, 6 and 11.5 km over the Moon and 3
and 7.8 km over Rhea ran at 100× without interruption. The 7 km lunar
coast also stayed clear for more than 15 orbits apiece at 1,000×,
10,000× and 100,000×. The new outbound rule did not add a terrain
warning during the ordinary Rate climbs or Approach runs on the Moon,
Deimos, Miranda, Enceladus, Rhea, Mimas and Europa. I also landed and
launched on all seven. I saw no new outbound alert on those climbs.
To orbit completed on the Moon and Europa. I stopped the Rhea run
during its coast to apoapsis. On the smaller moons I observed departure
or a continuing Rate climb. The bearing tests also flew and filed the
surveys on Deimos, Miranda, Enceladus and Mimas.

### 4. Plans and older saves

**C · Minor · A second manoeuvre can become unavailable even though
both burns fit and the ship can fly them.** In a fresh Earth Exploration
flight execute +6092 prograde at T+600. Reopen Orbit and execute +16
normal at T+600. Now enter two +1 prograde burns together at T+600
and T+1400. The ship has 7.342 m/s remaining. The pair fits the
2.342 m/s editing allowance. Execute the first and reopen Orbit.

Expected a warning up front if the second burn is likely to be refused.
The first completed with 3.976 m/s remaining. The second could no longer
be armed because it had to leave 5 m/s again. Both burns flew on
`891ea1cc`, finishing with 2.703 m/s. This also happened with +15
normal instead of +16, and in six of six deliberately tight two-burn
cases at 8–25 kg. In less constrained cases the whole sequence flew.
No failed ignition or lost save was needed to reproduce this. Delete
and Clear remain available.

`src/core/burns.ts:11–14` and `src/flight/planning.ts:223–229,261–267`
budget for one turn and then require the full minimum at each new arm.
The chart checks the same total at `src/ui/orbit.ts:279–293`. Keep the
ignition safeguard. A warning that later burns may need more steering
fuel would explain the trade-off. On the earlier save with +665 and +1,
both burns completed. The oversized plans could be reduced or cleared.

### 5. Tipped lander

In 240 recoveries across the Moon, Mercury, Europa, Rhea and Mars I
tested both pitch directions and both Rate and Approach. All 156
crashes had an impact warning. No run switched the turning warning on
twice. Measuring the advice call 32,000 times on tipped lunar states
gave 5.5 µs CPU on average. Ten ordinary Rate and Approach controls
showed no false turning warning.

**D · Minor · A turn through upside down can briefly predict the wrong
recovery.** From the seed 1 Rhea practice hover at 15°, 112°, wait 30
ticks, pitch for 180 ticks, release, then select Rate with zero targets
28 ticks after the first fast-descent cue. At 60 Hz, a 165.5° tilt and
23.9 m gap, the panel said **Impact risk · Turning upright** for 22
ticks. It cleared as the ship rotated through 180°, and the pilot
recovered with 8 m to spare. I expected a quiet recovery given the
3 m threshold. The 160-tick hold with a 10-tick delay also warned
in both directions, for about 70 ticks, and recovered with 4.5 m left.
Twelve of 48 Rhea trials showed the alert with over 4 m remaining at
the lowest point. I repeated both timings with Rate and Approach in
both directions and reproduced it in all eight runs. These were extreme
attitudes. I saw none in normal use. The estimate at
`src/ui/landingRisk.ts:680–689` takes the absolute
angle and continues steering back the long way if the rotation carries
the ship past π.

### 6. Messages on phones

I inspected the open deck and closed strip in Chromium and WebKit at
320 × 480 and 390 × 844. The red turning warning and the refusal beside
the gauge were both readable without scrolling or overlap. The lower
pilot note itself can be below the fold. The danger was still visible
at 3.21 m and 7.75 m/s down. With the deck shut the alert explained
both the first refusal and the cap. I paused the simulation clock for
the 390 px cap capture because a 100× coast from a 25 m hover can end
before a second viewport is captured.

### 7. Full retrograde on a grazing orbit

I found no worsening from `891ea1cc`. In 12 deliberately grazing starts
at 10,000×, 11 triggered the new ground slowdown. One hit the existing
approach stop on both builds. From each of the 11 identical slowdown
states I waited 15 s, selected Retrograde, allowed 25 s to turn and
held full throttle to 15 m/s or contact. Ten crashed on both builds.
The remaining Miranda ship stopped on both. Matching outcomes included
time, clearance and speed. With Level and outward thrust instead,
all 11 were climbing with positive clearance after 65 s of thrust.
Starting the old build back at the original orbits gave ten late
approach interruptions and two direct impacts.

The HUD said **Back to 1× · ground ahead** and **Terrain risk · Check
predicted path**. Neither directed the pilot to brake retrograde.
One short hint for a grazing pass would be **Ground ahead · Thrust away
from the surface**.

### 8. Test regressions and verification

**E · Must-fix · Two tests cannot add their setup burn.** Run
`tests/e2e/flight-recovery.spec.ts:183` and
`tests/e2e/jump-readiness.spec.ts:226` in Chromium and WebKit.
Both enter 6117 prograde and click Add burn. The expected journey
adds a valid plan, spends fuel under manual thrust and checks recovery
or the jump refusal. All four engine/case pairs timed out on the
disabled button. The chart showed **Δv 6117.0 / 6092.7 m/s** and
**Plan exceeds available Δv · keeps 25 m/s for steering**.
The stale assumptions are at `tests/e2e/flight-recovery.spec.ts:191–201`
and `tests/e2e/jump-readiness.spec.ts:233–241`. Reducing the burn
alone would let the old 15 kg thrust threshold leave too much fuel
to test an over-budget plan.

In disposable copies outside the project I entered 6092, changed the
fuel threshold to 17,800 kg, allowed 60 s for the fuel poll and checked
the same threshold on reload. Both tests reached their original
assertions and passed in both engines, 4/4. No project tests were edited.

**Verification.** I ran the related unit groups and browser suites in
parallel in the supplied sandbox. I reused the running Vite servers for
the extra browser suites after Vite declined a second server for the
same project. The test sources and engine settings stayed the same.

* All 174 unit files passed, 2,627 tests passed and one cloud test was
  skipped. This included the flight, game, UI, physics, autopilot, ship,
  core, autopilot journeys, top-level tests and lunar course.
* All 156 landing-deck component runs passed, 78 in each engine.
* All 14 planner editor and elapsed-time runs passed, seven in each
  engine. All eight onboarding burn runs passed, four in each engine.
* The main browser run took 48 minutes. Chromium had 86 passes and one
  failure. WebKit had 82 passes, one failure and four existing skips.
  Both failures were the jump case in E. The run covered all Autopilot
  specs, flight-warnings, impact-alerts, landing-controls, landing-flight,
  landing-holds, manual-coast, orbit-lesson, orbit-colour, chart-reuse,
  countdown-save and jump-readiness. All 15 lesson cases and all eight
  Autopilot cases passed per engine.
* I also ran the two over-budget cases in E together against each engine
  with a 12.5 s action timeout. The separate recovery failure is outside
  the 174 main browser runs. Every failed setup was visibly blocked at
  Add burn. The repeated jump failures agreed with the 180 s suite runs.

**Limits.** I used Boat browsers and emulated viewport sizes. I did not
run native phones, GPU benchmarks or a production flight, enumerate
all generator seeds, replay the builder's exact 47 grazing states, or
rerun unrelated suites. I sampled the two-body search separately from
the actual perturbed trajectories. The relative frequencies in the
deliberately low and tipped samples are specific to those selections.

Boat confirmed `bx_umqrzrgf` **stopped** at 2026-12-31 06:37:57 UTC.
This review is my only checkout change. No commit or push.

## Recheck of 3d688274

**Changes needed.** The original A, B, D and E reproductions are
fixed. One new must-fix remains. A pilot can follow the normal jump and
Autopilot controls into a clear orbit and then be told repeatedly to
thrust away from a surface the ship will miss by kilometres. Following
that advice can create a real impact trajectory. I also found two
minor limitations and confirmed the previously accepted C.

I compared `a7ab3823` with `3d688274`. I checked the imported source
and test trees against the checkout. All flights, calculations and
project tests for this pass ran in Boat `bx_tad8hzv7`.

### F · Must-fix · The guard tells a pilot in a safe orbit to thrust

1. Use The Great Unknown, seed 0, at the normal insertion time
   21074220 s. Resolve `gen/1/11,-2,2/0` and use the normal jump
   insertion over its first planet. For a fixture use
   `insertion(system, destination, arrivalTime)` and
   `openJourney(system, 0, 'unknown', {ship, time: arrivalTime})`.
   No ship edits, custom manoeuvres or short fuel load are needed.
2. In Autopilot select **Change altitude**, enter **30 km**, get the
   quote and engage. Let it finish. It reports **Circular orbit at 32 km**.
   Coast at 100×, with no nodes or thrust. Use 60 ticks/s.
3. Expect a coast without a ground warning. About 1,218 s after the
   program ends, with over 38 km clear, warp drops to 1× and the HUD
   says **Ground ahead · Thrust away from the surface**. Resume 100×.
   The next two stops were at +6,312 and +11,435 s.

Without any burn the ship's minimum clearance was 18.55 km in
15 nominal orbital periods. My independent integration gave 18.52 km.
There were nine ground stops. Repeating the journey with the previous
guard, ticks and actions from `a7ab3823` gave zero. On
`gen/1/11,-1,0/0` after **Change altitude** to 50 km the count rose
from zero to 22 in 15 periods with 18.96 km to spare. On
`gen/1/11,-1,1/0` at 50 km it went from five to 20, minimum gap 8.86 km.

**Consequence.** I repeated the first journey continuously from
arrival using four faster commands with a tick between them. On the
first stop at +1,218.63 s I waited 15 s, selected Landing → Level,
allowed 25 s to turn, applied 100% throttle for 5 s, then used Cut
and closed the deck. This spent about 275 kg including the turn.
The new coast hit the planet 3,139.78 s later. Doing the same turn
with no throttle left a clear path. A second unedited arrival,
`gen/1/12,-1,1/0` at 30 km, gave the same result, with impact
3,016.09 s after the burn. The guard **did** slow again for the
new danger in both cases. I deliberately resumed to measure the
contact. The bad advice creates a hazard that was absent before the
pilot acted. It does not make the subsequent crash unavoidable.

**Frequency.** For catalogue seed 0 I resolved `gen/1/x,y,z/i` for
x from 11 to 16, y from −2 to 1, z from 0 to 2 and i of 0 or 1.
All 93 available
destinations had an airless insertion and accepted the 30 km request.
I flew the program, then coasted for three nominal orbital periods at
100×, resuming after every stop. Nine reached the ground and all nine
warned. **15 of 84 clear flights warned, 13 of them repeatedly.**
Fourteen of the 15 stayed more than 11 km clear. This sample describes
low orbits in one part of the catalogue. It is not an estimate of the
percentage of all players affected.

The separate RK4 screen from ideal 30 km circles flagged 49 of
1,392 clear orbits in those systems, 47 repeatedly. Eight other orbits
hit terrain and all warned. This screen sampled the guard at intervals
of up to 35 s over two periods or 24,000 s, whichever came first.
At 200 and 400 km I found no such alerts in 932 and 816 completed
comparisons respectively. I skipped weak-tide controls at those two
higher altitudes. In a separate continuous 100× replay of a 30 km
retrograde circle over `gen/1/11,-1,1/0/disk/p0`, all 25 false stops
also refused 1,000× with a 100× limit. Resuming 100× always worked.

**Cause.** At `src/flight/groundGuard.ts:85–107,114–128,143–155` the
allowance for other bodies can subtract tens of kilometres of clearance
from a near-star planet's predicted path. A possible loss under that
estimate becomes a definite impact instruction at
`src/flight/actions.ts:152–157,673–676`. When periapsis rises clear
of the cutoff, `src/flight/ticks.ts:435–443` rearms the slowdown.
A shorter numerical check of the real forces would let the game
distinguish a close call from a confirmed impact before directing
thrust. Retain the real Miranda and Mimas safeguards.

### Other findings

**Minor · A Mars save close to Phobos can still warp into the moon.**
This is an existing exception outside the primary-ground repair. It
requires a close Mars-frame encounter, not a normal start at Phobos.
At epoch 21074220 in seed 1 Sandbox, take the position and velocity of
Phobos relative to Mars. Keep the ship in the Mars frame, add 12,080 m
to position.z and subtract 12 m/s from velocity.z. It passes
`checkOrbit`. Take a flight record, reopen it and select 100,000×.

Expect a warning or approach stop before contact. The request succeeded
and the next tick ended in **Surface impact** at +81.31 s. Direct
starts did this at all five tested relative speeds of 12, 100, 500,
1,500 and 3,500 m/s. I also repeated the 12 and 500 m/s cases across
a save and reload. From 25 km above Phobos the approach did stop the ship
2,770 m above the reference radius, leaving 5.53 s at 500 m/s and
0.79 s at 3,500 m/s if the pilot resumed. Phobos has a 7,235 m SOI
inside an 11,080 m radius and can never become primary. Mars has air,
so `src/flight/groundGuard.ts:75–77` skips it. In
`src/physics/stepper.ts:93,151,499,517–520` a start inside the
approach sphere selects numerical motion and disarms its entry event.

**Minor · The stated drift bound fails near a neighbouring moon.**
The comment at `src/flight/groundGuard.ts:111–128` promises an upper
bound. The half-separation floor at line 123 stops the allowance
growing when the ship is close to a third body. For a reproducible
counterexample, open catalogue seed 0, `gen/1/12,-2,1/0/disk/p5` at
277660174.2114872 s. Let P and V be its m0 moon's state relative to
p5. Start at P × (1 + 1.1 × SOI(m0) / |P|) with velocity V/4.
Integrate both the primary conic and the differential gravity of all
bodies, sampling their ephemerides at each RK4 substep.

At 75 s the measured clearance loss was 5.82 m against 0.0154 m
allowed. At the actual 588.97 s search end it was 307.49 m against
1.18 m. The 75 s estimate was exceeded in 457 of 483 deliberately
near-moon comparisons at 1.1, 1.55 or 3.6 moon SOI radii. This
start did not encounter an inbound approach event. It stayed
over 51,200 km above the primary through the search at 100×, 1,000×
and 100,000×. I found no resulting ground miss. Qualify the comment
or prove the relevant near-ground condition separately before relying
on this estimate in other contexts.

### Independent flight screen

I integrated Cartesian position and velocity using RK4, the ephemeris
at each substep and the differential attraction of every other body
off rails. On rails I used primary gravity alone. I rotated the
terrain into the body frame and tested 8 m below the centre. I compared
that crossing with the live journey, stepper, pilot, controls and gear
at 60 ticks/s, deliberately reselecting 100× after the warning. I did
not use the guard's coast routine to calculate the reference crossing.

| Screen | Starts | Reference crossings | Missing slowdown or prompt | Shortest lead in s |
| --- | ---: | ---: | ---: | ---: |
| Numerical 100× | 170 | 109 | 0 | 66.15 |
| 1,000× | 124 | 89 | 0 | 60.51 |
| 10,000× | 124 | 89 | 0 | 60.04 |
| 100,000× | 124 | 89 | 0 | 60.04 |
| Rate changes | 124 | 86 | 0 | 59.75 |

The high-rate rows reused the same 124 initial states. The switching
case alternated 1,000×, 100,000×, 10,000×, 100×, 10×, 1,000×, 100×
and 10,000×. There were 1,915 warp dispatches including re-entries.
The numerical row took 615,417 live ticks over as much as 1.25 periods.
No repeated ground stop in these 666 runs. One Mercury skim in each of
the four high-rate rows reached the reference gear threshold briefly
but missed contact in the live stepper. Counting these as false gives
four stops in 666 runs, all on the same path. The other 458 reference
crossings ended in contact. No other clear pass stopped for ground.
Some high-rate attempts hit the existing terrain-probe **approach**
limit first. I counted the actual stop and subsequent confirmation or
100× limit in those cases. Eight runs ended their observation early
on other events. I did not count those as evidence of safe complete orbits.

I also aimed at every Sol body. Of 64 direct runs on 32 primaries,
22 stopped at air. All 42 airless contacts prompted or slowed, three
on the first request. The shortest moving lead was 60.12 s. Another
44 directed airless flights all warned, with 60.17 s or more for the
41 already coasting. Phobos requires the separate Mars-frame check
above. Four generated binary systems contributed 48 mixed-rate runs,
32 contacts, no missed stop and a minimum moving lead of 77.23 s.
Eight alerts went 1,230 s without contact. Extending the independent
coast by up to a period found five later crossings. The separate long
runs above establish that some warnings really are false.

The drift estimate covered 340 near-surface comparisons and 340 more
at 98.7% of the primary's SOI, using 20, 61, 95, 145 and 185 s. The
largest inward losses were 34.0% and 34.9% of the allowance. Each
group included 105 binary cases. The closest companion in 17 generated
binaries was 64.64 AU away. Playable stellar pairs are deliberately
wide, at least 64 AU and 20 disk radii at periapsis
(`src/universe/flightBinary.ts:55–64`). I did not invent an unsupported
close stellar orbit. The neighbouring moon comparison above gives a
counterexample to the unrestricted mathematical claim.

### Two ridges and the direction hint

**One confirmation can cover a second ridge.** I would keep this
behaviour for these cases. I tuned the height to skim a crest and hit
another 24–116 s later. Ten passes met the spacing and clearance
criteria. All ten asked once and all ten kept a terrain or impact alert
on screen after resuming 100×. In a separate untuned screen of 5,492
eligible low passes, 773 had a reference contact. Of 19 possible
two-crest cases I reproduced three
with one confirmation and a distinct later hit in the live loop. All
three retained the standing alert. This selection looked for a gap
under 12 m, a rise of over 12 m, and a hit 22–120 s later. It is a
sample of unusually low passes, not an exhaustive count.

To replay one, use seed 1, Tethys at 52229742.833878845 s,
`circularStart` with height 131.93471395 m, latitude 41.59122411°,
longitude 132.02646579°, heading 17.89698165°. Multiply the velocity
by 1.001123072945 and add −0.183169198 m/s radially. Select 100×, then
confirm 100× at the +19.76 s slowdown. The gear cleared the first ridge
by 0.29 m at +101.43 s. Clearance opened to 31.94 m and the ship
hit the second ridge at +146.14 s. **Terrain risk · Check predicted
path** remained visible. This is only 0.45 real seconds between
ridges. The usable decision is at the first slowdown. See
`src/flight/groundGuard.ts:12–15,98–108` and `src/flight/ticks.ts:435–443`.

The grazing rule in `src/flight/actions.ts:152–157` uses radial sink
as a fraction of inertial speed. At 9.9% the full HUD said **Ground
ahead · Thrust away from the surface** and at 10.1% it gave the
ordinary slowdown on the Moon, Mercury, Rhea, Mimas, Deimos and Europa.
I waited 15 s, flew the Level turn for 25 s and applied full throttle.
All twelve climbed clear. The minimum was 7.96 m on Deimos. The
separate periapsis alert agreed. The hint can also appear while still
climbing, as it did after Cut at 3,017 m over the Moon. The ship was
falling back and outward thrust worked. Four other hops slowed on the
descent and a shorter Europa flight asked at the initial request. A
terrain-probe **approach** interrupt or an already imminent first
request can give the ordinary warp prompt or cap instead of the
direction hint. Those paths still required an explicit decision.

### Flight replays

* **A fixed.** At 100× the original Miranda circle slowed at +3661.36 s
  and Mimas at +3647.40 s. I deliberately resumed 100× and reached
  contact 68.33 and 66.66 s later. The same 12 failures selected by the
  earlier seeded screen on Miranda, Enceladus, Mimas and Deimos each
  slowed once, 61.66–73.33 s before contact.
* **B fixed on the reported orbits.** After three orbits in each
  direction the two 1,200 m Rhea starts had zero interruptions and
  minimum clearances of 79.58 and 284.13 m. The retrograde Enceladus
  control stopped for a real impact. The 5 km Miranda control stayed clear.
* **D fixed.** I flew 48 Rhea and 48 lunar recoveries, including the
  160/10 and 180/28 tick sequences, both pitch directions, Rate and
  Approach. No false turning cue with over 4 m in hand, no flicker and
  all 36 crashes warned. Two Rhea Rate recoveries came within 1.2 m.
  The 3 m caution in those cases is reasonable.
* **E fixed in both engines.** The revised 6,092 m/s setup and 17,850 kg
  threshold let both tests exercise the over-budget assertions. I kept
  the shipped setup and timeouts for both engines.

* Seven first warp requests at 2× through 100,000× on the 2,531 m
  lunar Cut all prompted. The 5,031 m case slowed at 4,920 m
  clearance. Mercury prompted. With the unarmed T+912 and T+583
  burns, the Moon and Mercury slowed at +773.41 and +327.25 s.
  Flying retrograde to 15 m/s left 25.2 and 70.9 km respectively.
* The powered hover recoveries required fresh confirmation on the Moon,
  Mercury, Europa and Rhea. The −250 m/s burn and a fresh journey at
  that state both prompted. The six directed SOI entries all interrupted
  warp before ground. The two fast Deimos entries required a confirmation
  at the next request. Cancelling ignition at +100, +740, +775, +835
  and +873 s stopped the coast and warned or kept warp locked. Five
  ticks of throttle, surge or strafe required a fresh confirmation.
  Pitch, yaw and roll broke warp and retained confirmation for the same
  fall. At 1× the calculation resets, translation forgets acceptance,
  and selecting another warp rate rechecks the ship.
  Reopening actual records from the Moon, Europa and Mercury also
  produced a new prompt on the first request.
  Below the terrain envelope on Rhea, Miranda and Mimas, the checkpoint
  correctly refused to save. I found no stuck warp or skipped danger
  due to `checked`.
* The +6092, +18, +4 sequences in all four directions refused the
  final burn before alignment. Of 64 low-fuel trials in four directions,
  24 were refused at 1–6 kg and all 40 accepted at 8–18,000 kg
  completed. The +665/+1 and +650/+8/+9 plans flew. The computer
  refused +677/+1. **C remains minor** as
  documented above. A restored 1,000 kg ship with +673/+1 completed
  +673, then could not re-arm +1 with 5.392 m/s left. The 5 m/s
  steering reserve and reason were shown.
* The isolated guard on a shared machine at 100,000× averaged 0.52 ms
  of CPU and 154 terrain reads at 6 km. At 11.5 km it took 0.33 ms
  and 68 reads. At 2.5 km it took 3.51 ms and 1,116 reads. At 200 km
  there were no terrain reads. These measure CPU time only.
* The two Rhea, two lunar and two Miranda outbound ridge crossings
  kept a critical warning through all 6,752 sampled outbound ticks.
  The original Rhea case accounted for 718 of those ticks.
* The desktop and phone deck refusal cases, both closed-deck cap
  messages, the 320 × 480 grazing case and the lesson's Earth-impact
  message are covered by the browser checks below. I relied on the
  last pass for the five individual restored-plan edits and allocation
  sampling. This time I exercised the restored-plan cases in the
  shipped manual-coast tests and measured CPU time and terrain reads.

### Verification and limits

* The 174 related unit files covered flight, game, UI, physics,
  Autopilot, ship, core, the Autopilot journeys, top-level test files
  and the lunar plan. **2,638 passed and one was skipped** after
  retries. The first run had 2,635 passes and three timeouts on the
  shared four-core machine. The two interplanetary correction cases
  passed in 38.4 and 40.7 s with the original 60 s limits. The lunar
  3,500 m Rate case passed in 2.43 s with its original 5 s limit.
* The main Playwright run passed 87 in Chromium and 83 in WebKit on
  the first attempt. The four existing WebKit skips were two
  sound-inset cases and two landing-engine availability cases.
  Coverage was flight-recovery, jump-readiness, flight-warnings,
  impact-alerts, landing-controls, landing-flight, landing-holds,
  manual-coast, all four Autopilot specs, orbit-lesson and orbit-colour.
* The planner editor and elapsed suites passed seven in each engine.
  WebKit then passed 16 extra editor cases. I saw **0 crashes or hangs
  in 20 WebKit editor runs** here. The builder saw 4/20 on this revision
  and 7/20 on the previous one. I did not repeat the entire previous
  matrix. The previous recheck had four clean editor cases. My sample
  gives no evidence of a new WebKit regression.
* The chart-reuse, countdown-save and last-jump group added eight
  passes in each engine. The onboarding burn suite added four more in
  each engine. Under load the first Chromium countdown, last-jump
  and late-abort runs timed out. All three passed at their original
  limits. I stopped redundant or overloaded runs, kept the completed
  cases and ran the outstanding checks separately. I reused the
  existing Vite servers when the second preview was locked. No game
  code, shipped tests or timeouts were edited.
* I ran independent groups together. The main browser run alone
  took about an hour, exceeding the 25-minute review target. I used
  the simulation and HUD fixtures for the new generated-world
  reproductions. Browser coverage used the shipped Playwright cases.
  I did not run unrelated unit suites, every landing-deck component,
  native devices or a new full production build. Sampling generated
  systems cannot prove the guard safe for every seed.

Boat confirmed `bx_tad8hzv7` **stopped** at 2026-12-31 09:31:38 UTC.
Only this review changed in the checkout. No source edits, commits or pushes.

## Recheck of 86a91c15

**Approve.** F is fixed in the original 93 arrivals. Zero of 84 clear
flights warned, down from 15. All nine contacts warned. I found no
new blocker in the delta from `3d688274`. Two very close passes
still warned early. One test comment has the wrong time.
The previously accepted small-tank limitation C remains.

### Findings

**Must-fix.** None.

**Minor · Two grazes warned a pass early.** This is the close-call
limitation already noted in the handoff. Use seed 0,
`gen/1/11,-1,2/0`, insertion at 21074220, then **Change altitude**
to 30 km. Once it finishes, coast at 100×. At +14,450 simulated
seconds change to 1,000×. In a second flight switch at +14,050 s
to 10,000×. I used 60 ticks/s. Expect the definite instruction to
thrust on the pass that hits. Instead **Ground ahead · Thrust away
from the surface** appeared at +14,565.39 and +14,565.86 s.

Resume 100× without thrust. Both passed the next ridge. RK4 from
the actual warning state at three step sizes gave about 6 and 10 m
of minimum gear clearance. Both ships hit on the following orbit,
6,753 and 6,749 s after the first alert, each with a new warning.
At each warning I also tried a 15 s wait, 25 s in Level and a 5 s
full burn from the same ship state. It brought the next impact
forward to 3,575 and 3,413 s after Cut. The ship still
warned before both. There was real danger on each course and little
room on the first pass. These cases differ from F's clear orbits.

I changed rates from 37 points on this one arrival, 50 s apart from
+13,600 through +15,400 s, at 1,000×, 10,000×, 100,000× and a mix.
Of 148 runs, 26 warned. The first pass had 22 live impacts, two more
reference gear crossings and the two clear grazes. No contact lacked
a warning. I repeated the two clear cases from insertion and with a
longer observation window. The prediction at
`src/flight/groundGuard.ts:114–120,204–217` leads to the categorical
instruction at `src/flight/actions.ts:152–157,673–676`.

**Minor · The example in `tests/groundArrivals.test.ts:88–97` puts
the Kepler impact too late.** Use the first tuple under the comment,
seed 0, `flightSurface(0)` and `circularStart` as in the test.
Advance the unpowered ship with `createOrbitStepper`, allowing rails
and resuming on each approach. The comment says 1,500 s. The stepper
reached the surface at **+852.463 s** in all three runs, with steps of
1,000/60, 10,000/60 and 100,000/60 seconds. Independent RK4 put the
gear crossing at +852.42 s. This matters when reproducing the test
because the conic contact is already within the 900 s braking lead
at the start. At +644.20 s on the 10,000× run, switching to all
bodies' gravity instead gave about 592 m of clearance on this pass.
The test's assertions still exercise the intended behaviour. Correct
the comment to about 852 s, or omit that time.

**Existing minor C.** Restore the 1,000 kg Earth ship with +673 and +1
m/s at +600 and +1,400 s. Execute the first and try to execute the
second. The pair initially fits the restored plan. Re-arming the second
needs a fresh 5 m/s reserve and fails with 5.392 m/s left.
The refusal explains why. This repeated on the tight pair.
The +665/+1 and +650/+8/+9 controls completed.
See `src/core/burns.ts:9–15` and
`src/flight/planning.ts:262–267`. The earlier caution about warning
up front still applies. This delta leaves the planner unchanged.

No preference requests.

### Original flights and guard behaviour

* I used my prior catalogue loop over seed 0, x 11–16, y −2–1, z 0–2
  and member 0 or 1. I flew each normal insertion through **Change
  altitude** to 30 km and then three periods at 100×. The nine
  reference contacts had 831–905 s of notice, each with one ground
  warning. Three also had an approach stop just before contact.
* At the old warning times, +1,218.63 s on `gen/1/11,-2,2/0` and
  +1,151.97 s on `gen/1/12,-1,1/0`, the ship was still at 100×.
  There was no instruction to thrust. I deliberately turned as before,
  with 15 s delay and 25 s in Level. With no throttle the flights
  stayed clear for four periods. Five seconds of full thrust still
  created impacts at +3,139.78 and +3,016.09 s after Cut. Both warned
  again about 900 s before contact. I resumed warp to observe the hits.
  The two 15-period retrograde controls at 30 and 48 km over
  `gen/1/11,-1,1/0` had no ground stops.
* I used an independent Cartesian RK4 with rotated terrain, the gear
  8 m below the centre, primary gravity on actual rails segments and
  the differential pull of every other source off rails. I sampled
  the ephemeris at each RK stage. The original Sol screen used steps
  of at most 3 s, shorter near ground. I recorded what the live stepper
  accepted, since a high warp request can now fly numerically.

| Original Sol screen | Starts | Reference crossings | Missing warnings | Shortest moving lead |
| --- | ---: | ---: | ---: | ---: |
| 100× | 170 | 109 | 0 | 65.56 s |
| 1,000× | 124 | 89 | 0 | 60.23 s |
| 10,000× | 124 | 89 | 0 | 60.23 s |
| 100,000× | 124 | 83 | 0 | 60.23 s |
| Changing rates | 124 | 82 | 0 | 60.23 s |

The high-rate rows share initial states. No repeated ground stop.
I extended the short observations, including six paths with 6–10
approach stops. Those six stayed clear. My previous review stopped
observing Mercury 320 s after the warning. Continuing all four versions
of that skim resolves the apparent false positive. The reference gear
threshold was reached around +2,072 s, then the live hull hit at
+2,139 s. Gear and hull times also differed on shallow approaches to
Callisto and Dione. All 452 reference crossings had a live contact
after the extended checks.

* The direct screen covered 32 Sol primaries. All 22 atmospheric
  entries interrupted warp and all 42 airless contacts warned, as did
  another 44 directed contacts. Six SOI approaches interrupted warp.
  In the four original generated binary systems all 36 contacts in
  48 mixed-rate runs warned. All 12 clear passes stayed quiet. I also
  replayed the prior p5/m0 close companion at 1.1 moon SOI radii. It
  stayed over 51,200 km above p5. The former drift bound is gone.
* I added 175 eccentric starts on Sol bodies and in five generated
  systems, including 102 outbound, 73 inbound, 91 retrograde and terrain
  envelopes up to 16 km. Six were stress inputs outside the save
  validator. At 100× through 100,000×, all 102 contacts warned, with
  at least 60.22 s while moving. No other pass warned. RK4 steps here
  were at most 1.3 s.

### Switching, confirmation and planned burns

* All 16 paired replays were exactly equal in recorded times, positions,
  velocities, fuel, rates, solver choices, reasons and messages. In one
  copy of each there were 4,103 step calls, 20 high-rate calls with
  rails deliberately disabled and no stalled step. Against a separate
  RK4 from each previous state with at most 0.8 s steps, the largest
  single-step position difference before contact was 0.21 mm.
* I instrumented the journey fixture in the sandbox. No stale epoch
  entered the solver. I also compared every body position and velocity
  in the paired runs with an independent tree at the committed epoch.
  No stale sample survived. At `src/flight/groundGuard.ts:116–138`
  only the relative-position reads use the temporary epochs before
  restoration. Presentation has separate frames and can reuse a solve
  only at the exact same epoch (`src/physics/ephemeris.ts:74–82,183–215`).
* At `gen/1/13,-1,1/0/disk/p2` the approach stop at +239.78 s
  no longer consumes the warning. A visible ground stop followed at
  +324.49 s. The next press gave 2×, requests above 100× explained
  the cap, and another 540 ticks ran at 100× before contact. On
  `3d688274` only the approach and a cap message appeared.
* I armed +1 m/s in seven start and deadline combinations, at the offered
  rate and with manual switches up through 100,000×. All 14 histories
  matched their repeats. Twelve finished with identical time, fuel,
  position and velocity to `3d688274`. Over the compact planet at
  12,380 m with ignition near +710 s, the offered coast now completes
  the burn where the earlier false warning interrupted it. Forcing a
  faster coast stopped on approach on both builds, with no fuel spent
  and an explicit cancellation. Aborting the lunar burn at +100, +740,
  +775, +835 and +873 s still caused a slowdown, a fresh prompt or
  the near-ignition lock.
* A and B remain fixed. Miranda and Mimas gave 68.33 and 66.48 s,
  and all 12 earlier missed contacts gave 61.67–71.66 s. Both
  three-orbit Rhea controls at 1,200 m had zero interruptions, with
  79.58 and 284.13 m minimum clearance. D remains fixed. In 48 lunar
  and 48 Rhea recoveries all 36 crashes warned. The two tight Rhea
  recoveries finished within the existing 3 m caution margin.

### Cost

I interleaved identical starts on `891ea1cc`, `3d688274` and
`86a91c15`. These are median main-thread CPU milliseconds per full
`play.step(1/60)` after warm-up. For the three-way comparison I set
the rate directly at the tick controller, since the previous UI
refused the 12 km orbit. The ordinary controls were also flown through
the action dispatcher on the base and candidate.

| Flight | 891ea1cc | 3d688274 | 86a91c15 |
| --- | ---: | ---: | ---: |
| `gen/1/11,-2,2/0/disk/p0`, 12 km, 100,000× | 3.31 | 6.73 | 5.33 |
| Same planet, 32 km, 100,000× | 0.25 | 0.22 | 0.50 |
| Same planet, 12 km, 100× | 0.053 | stopped | 0.065 |
| Moon, 6 km, 100,000× | 3.85 | 4.25 | 4.58 |

At 12 km, 100,000×, epoch 21074220 and equatorial heading 90°, all three builds
reached the same single approach stop after 469.6 simulated seconds.
Across five headings the candidate medians were 4.50–5.33 ms. The
90° candidate mean under concurrent load was 9.57 ms wall time over
55 identical starts. I found a costlier case on the 1,917 m
approach fixture at `gen/1/13,-1,1/0/disk/p2`. Interleaving four
consecutive pre-step states from that pass, each ten times at 100,000×,
gave 41–51 ms mean CPU per state on the candidate, 17–21 ms on
`3d688274` and 2–3 ms on `891ea1cc`. They end immediately in
approach or ground stops. This low initial orbit fails `checkOrbit`.

I also flew the closest of the 84 clear arrivals continuously and
changed speed at +14,850 s. At 100,000×, eight calls averaged 7.75 ms
of CPU and peaked at 18.52 ms. There were seven approach stops.
At 1,000×, 73 calls averaged 8.67 ms, with 17 over 16.67 ms and a
peak of 21.9 ms. A full tick can exceed a frame's time on a tight
skim. No stall or missed stop followed. The base hit that planet
from a state about 600 s before closest passage at both rates.
The previous repair refused the warp. I found no sustained regression
on ordinary flights.

### Verification and limits

* I compared `git diff 3d688274 86a91c15` with the handoff and
  verified the sandbox source and test trees. All six new
  `tests/groundArrivals.test.ts` cases failed on the old source for
  the intended reasons and passed on this revision.
* The full unit suite ran 313 files. Initially 3,534 passed, three
  skipped and the Io station-service case in
  `src/ui/jumpReserve.test.ts:203` exceeded 5 s under load. I ran
  just that case again. It passed in 959 ms with the same limit,
  for **3,535 passes and three skips** after retry.
* E remains fixed. The flight-recovery and jump-readiness setup
  tests passed in both engines at 6,092 m/s and 17,850 kg. The planner
  editor and elapsed specs passed seven cases per engine and onboarding
  burn passed four per engine.
* The main Playwright group passed 95 in Chromium and 91 in WebKit.
  The four existing WebKit skips cover two sound-inset cases and two
  landing-engine availability cases. I ran flight-recovery,
  jump-readiness, flight-warnings, impact-alerts, landing-controls,
  landing-flight, landing-holds, manual-coast, all four Autopilot specs,
  orbit-lesson, orbit-colour, chart-reuse, countdown-save and last-jump.
  Including the separate planner and onboarding groups, the browser total
  was **208 passed and four skipped** with no failures.
* I ran independent groups concurrently. The main browser group took
  53.9 minutes, exceeding the suggested review window. The new generated
  cases used the running flight loop and controls in Boat fixtures. I
  used the supplied production build for browser tests. I did not do
  another build, a native-device pass, a repeat WebKit startup stress
  run, an exhaustive seed sweep or a fresh Mars-frame Phobos replay.
  The earlier Phobos limitation is outside this primary-body change.
  The timing samples measure simulation work on shared hardware, without
  a native GPU frame-time measurement.

Boat confirmed `bx_xn3a5ev2` **stopped** at 2026-12-31 11:45:03 UTC.
Only this review changed in the checkout. No source edits, commits or pushes.
