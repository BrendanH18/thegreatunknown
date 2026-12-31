# V03 independent review of R03

**Changes needed** on `6950336a`, reviewed against `fdeb4fac`. Three findings need a fix and four are minor. I tested the candidate on Boat `bx_gzvy7kf9` and confirmed the sandbox stopped after verification. No game or test source changed in this checkout.

## Findings

### Must-fix — the way home can send the pilot straight to a refusal

1. Survey Earth and the Moon. In a circular 104 km lunar orbit with a full stock ship, target Earth. Plan a 624 m/s prograde burn 90 seconds out, execute it and wait for “Burn complete”.
2. With no nodes left, read the objective and try **Autopilot → Fly to… → Earth**. The [verified save after the burn](repro/v03-moon-return.json) reproduces this after reload.

**Expected** — Ask the pilot to circularize before offering the transfer. **Actual** — The objective names that transfer. Autopilot immediately says “Autopilot off · Circularize first”. The resulting orbit was 104 × 37,782 km, eccentricity 0.911, with about 14,834 kg left. The recommendation stays after refusal.

**Frequency** — 3/3 executed departures (624, 630, 640 m/s). Also 7/7 direct quote comparisons in a 60,000 km circular orbit and 104 × 35,000, 50,000 or 64,439 km orbits in both directions. `src/game/guide.ts:655–659,698–703` tests capture. `src/autopilot/departureCourse.ts:124–127` also rejects eccentricity above 0.9 or apoapsis beyond 90% of the sphere of influence. No route search is needed to check these two limits.

### Must-fix — the board deducts a second landing from a ship already down

**A fresh flight reproduces this without a save editor.** Open either shared Sandbox approach on the candidate.

- `/play?seed=19&body=gen/1/0,0,10/0/disk/p0&lat=0&lon=0`
- `/play?seed=20&body=gen/1/10,0,0/1/disk/p0&lat=0&lon=0`

Use Rate to settle at −0.5 m/s. Check the board before and after landing. Both times the old board offered Ground truth and the new one offered only First light. Both starts had 18,000 kg at 25 m, then 16,245 and 16,266 kg on the pads. The calculation assumes the pilot still needs to brake from orbital speed.

Using each prior order with the real tracker, I walked both sites, boarded, launched, selected Level, cut at Up 560 m/s and used Sandbox service above the terrain. I jumped to Sol and back, paying both fares, and filed both reports for +4 merit with 17,667 kg left. Both saves passed verification. The game opened both links through its real location parser and journey, with display, sound and storage substituted in the test.

**A stock Exploration ship also reproduces this.**

1. In The Great Unknown, seed 1, land the stock ship on World 4 a with about 358 kg remaining. The [grounded v7 save](repro/v03-pad.json) starts here. Load it with the guest resume helper in `tests/e2e/resumeGuest.ts`.
2. Open **Flights → Missions** and look for Ground truth. Compare with the previous board on the same save.
3. Take the prior board's order, walk to two distinct sample sites, collect both, board, launch and select **Auto → To orbit** once clear.

**Expected** — The board offers a mission completable with the fuel aboard. **Actual** — Only First light is available. With the same ship, accepting the prior order through the tracker and flying the rest on the candidate earned +4 merit with 128.52 kg remaining. Both the [accepted order](repro/v03-accepted.json) and [filed report](repro/v03-filed.json) are saved as reproductions. The finished save passed verification.

**Frequency** — 2/2 fresh shared approaches plus five omitted missions to verified reports in six low-tank trials. The other ship really was too short for assisted ascent. Successful cases were seed 1 World 4 a and World 3 a, seed 3 World 4 a, seed 4 World 3 b and seed 5 World 5 a. These were controlled final approaches from 25 m. No fuel was added after touchdown. `src/game/missionOffers.ts:70–76` calls `src/game/missionLaunch.ts:212–232,242–248`, which budgets descent and ascent regardless of landing state. Grounded checks need the actual launch cost from this site. The same applies to a final approach where most braking is already complete.

### Must-fix — the two jumps can strand the pilot at the wrong planet

1. Open `/play?seed=42&body=gen/1/10,-1,1/0/start/p1&lat=0&lon=0`, the Sandbox approach to World 2. Accept Ground truth. The warning says to refuel if needed and jump away and back.
2. Settle, collect the two samples and launch. Select Level and full thrust at 6 m, cut at Up 500 m/s, coast clear and refuel via Service. Jump to Sol and back after cooldown.
3. On the [return save](repro/v03-world2-after.json) select the mission target, then follow “Autopilot → Fly to the target”.

**Expected** — The proposed route should reach an orbit that counts, or the board should warn that a further transfer is required and might be out of range. **Actual** — The jump inserts at World 1. Both samples remain, with no orbit proof. Even with Engine 3 and 17,667 kg, Autopilot refuses “Needs 10,480 m/s · 6,586 available after margins”. The mission keeps repeating the same command. This can send a pilot away from the very world they need, even after a successful launch.

**Frequency** — 2/2 real paired jumps from World 2, accepting once before landing and once on the pads. I separately checked four dates including day 0, 14, 90 and 360. Full-tank quotes still required 10,480–11,700 m/s, with 6,654 available after margins. I have not ruled out every manual trajectory. The displayed route fails.

`src/game/missionLaunch.ts:232–235,279–286` prices the fares without checking the insertion body. `src/flight/journeyOrbit.ts:112–124` chooses Earth or the system's arrival planet. `src/game/missionTracker.ts:162–165` requires the sampled body. `src/game/missionBrief.ts:595–597` suggests a transfer without checking reachability.

**Titan has the same detour.** I flew the two samples out of Titan's atmosphere, refuelled in Sandbox, jumped to `hyg/16496` and back to Sol. The ship returned to Earth, with two proofs and “No completed report to file”. Trying Titan gave “Fly to Saturn first” (1/1). On the [same coast](repro/v03-titan-coast.json), I instead refuelled and flew one local burn, +1,695 m/s prograde 650 seconds out near apoapsis. The 420 km low point cleared the air. I filed for +4 with 10,925 kg left. Those numbers apply to this save only. See also `src/game/missionBrief.ts:629–632`.

### Minor — grounded Sandbox pilots can accept an impossible order

1. Land a Sandbox ship with very little fuel. I used a supported Titan ship with 500 kg and a Moon ship with 110 kg, setting the tank once on stable pads to isolate the board.
2. Open **Missions**, accept Ground truth, collect both samples and board.

**Expected** — Withhold the order or explain the fuel shortfall before accepting. **Actual** — An ordinary offer with no fuel warning, then “Low fuel · Check saved flights” and “There is no fuel service on the ground.” The Titan ship has under 390 m/s of ideal delta-v for a 300 km atmosphere. The Moon ship has under 90 m/s to get above 13.9 km of relief. Neither can reach service even in a drag-free instantaneous vertical launch.

**Frequency** — 2/2. `src/game/missionLaunch.ts:242–249` substitutes 18,000 kg when service exists even on the pads. `src/game/missionBrief.ts:394–402` suppresses the warning there. `src/flight/journeyService.ts:80–86` and `src/flight/journeyRecord.ts:100–105` block the assumed refuel. I did not establish when this behaviour began.

### Minor — Titan's live instructions change the throttle schedule mid-climb

**Steps** — Start on Titan in Sandbox with two samples, a full tank and Landing controls open. Launch, choose Level at a 6 m pad gap and hold 20% as instructed. Watch the live mission line through 50–55 km.

**Expected** — Keep the instructed 20% to 120 km and then call for full throttle. **Actual** — It starts alternating between the 120 km instruction and “Full throttle to Up 1.000 km/s” near 50 km. Taking the first full-throttle cue at 50,087 m and holding to Cut left 65 kg above the air. Holding to the original 120 km transition left 1,978 kg. Both ships got out. The real risk is losing nearly the entire margin while following the display.

**Frequency** — The early cue appeared on all seven gentle climbs. `src/game/missionLaunch.ts:122–137,519–533` switches to full as soon as a fresh estimate of that option fits, even while following the earlier gentle plan.

### Minor — a late To orbit command still contradicts the landing panel

1. After collecting both Ground truth samples on the Moon, launch. Select Level and apply full thrust to Up 90 m/s. Cut and wait one second.
2. Follow “Auto → To orbit · Clear the terrain”. Read both the mission line and the rejection. Wait until Up is below 50 m/s and try again.

**Expected** — Tell the pilot to slow the climb or reach a low hover first. **Actual** — The command says “Start ascent from rest or a low hover” and the mission still recommends the rejected button. The same button works after slowing.

**Frequency** — 3/3 with actual touchdown fuel, on the Moon, Callisto and Europa (88–89 m/s at refusal). The original small-moon case is fixed. The fallback at `src/game/missionBrief.ts:611–619` uses `src/game/missionLaunch.ts:23–44`, which misses the 60 m/s limit in `src/ship/landingAscent.ts:88–89`.

### Minor — the flight warning loses the way to Survey course

**Steps** — Resume [M07's Enceladus save](../M07/repro/field-enceladus.json), read the active briefing and launch. At a 6 m pad gap choose Level and use full throttle to Up 100 m/s. Cut and [coast](v03-rise.jpg), then close Landing controls as prompted.

**Expected** — Keep the impact warning and name the available remedy, as on Two bearings. **Actual** — [Impact risk · Check periapsis](v03-hud.jpg) replaces the instruction. A returning pilot who forgot the briefing can miss the short turn. I could still find [Survey course](v03-course.jpg) through Maps → Orbit and [file the report](v03-filed.jpg).

**Frequency** — 1/1 desktop Chromium journey, 1280 × 800. `src/ui/index.ts:73–82,192–193` requires a first bearing to add the remedy. Ground truth has two surface samples instead. `src/ui/lunarDraft.ts:65–81` already supports this case. I would keep the hazard visible.

## Original cases

| Case | Result on this commit |
| --- | --- |
| M07.1 | **Fixed** on the reported Exploration trip. I flew from 2 km clear of Shepherd to a 372 × 11,236 km Titan orbit with 535 kg. After scan and dust the board only offered Two bearings. The original landed and sampled records opened. The latter correctly warns that the ship cannot get back and describes backup recovery. The Sandbox cases above are separate. |
| M07.2 | **Partly fixed**. The missing warning is fixed on the seed 42 World 2 record at 60 km with 18,000 kg. The brief now names Engine 2 and Jump drive 3, backup and both fares. Acceptance gives “No return to orbit on one tank · See Missions”. Descend still refuses “Too heavy to hover here”, as expected. The named jump route can leave the player on World 1 as described above. |
| M07.3 | **Fixed** for the original refusal. Starting with the two collected samples in the supplied save, the desktop run used the briefing, Level, Cut, Survey course, Fill draft, Add burn, execute and File report. One 152.8 m/s burn gave +4 merit with 16,651 kg left. I used the repository's clock fixture to pause between inputs and read the screen. No flight state was injected after resume. Chromium took 15.2 minutes on software graphics. The HUD gap is minor. |
| M07.4 | **Fixed** on all three scripted journeys. At the old stopping point after 29 jumps, seed 42 still had 12,333 kg and six choices beginning at index 32. Regions had reachable surveys after the list emptied. |
| M02.1 | **Partly fixed**. An ordinary 104 km circular lunar orbit now gives an actionable flight to Earth. The high and eccentric cases above still show an unusable command. |

## What else I checked

### Cost and reachability

I enumerated real offers with a full tank, stock engine, Jump drive 1 and 40 merit. The removed counts matched the handoff, 398 of 2,039 field worlds across starting seeds 0–299 and 160 of 240 Survey targets arrivals across seeds 0–39. At zero merit I got 404 and 160. I also checked an upgraded ship, Relay, Sandbox, 145 bodies in binary systems, 218 in Regions and 27 in Sol.

For a [separate estimate](repro/v03-feasibility.test.ts.txt) I screened airless worlds with surface orbital speeds over 3 km/s. I integrated thrust and changing mass backwards from a prograde equatorial touchdown to a circular orbit, with prescribed smooth radial motion, spin and finite braking thrust. I then integrated a vertical burn and ballistic coast past the relief bound. I varied site height and compared the remaining mass with both fares or free service. My atmospheric check integrated gravity, rotating air, quadratic drag and fuel use over throttle, changeover height and starting fuel. Neither calculation called the route estimator or the builder's scripts. The board supplied the classifications only. I tested small moons directly in flight.

For ten borderline airless bodies I used the actual terrain to find high, safe equatorial pads, positioned the ship at 25 m with the modelled remaining fuel and flew landing, launch and coast on the game modules. Site heights were 417–2,617 m. At −0.5 m/s throughout the final approach, all ten fell short of the 16 km envelope. At −5 m/s, switching to −0.5 at 4.1 m and launching promptly, nine cleared it. Seed 192 World 6, omitted, had 262 kg left against a 267 kg two-fare budget. Seed 18's offered Survey target had 271 kg. The close margins are sensitive to the approach, site, arrival speed, rank and equipment. A failed trajectory cannot prove a world impossible. I did not establish a blanket yes or no for every paid orbit-to-ground-to-orbit trip. The shared approaches and stock missions above are actual counterexamples to the offer rule.

On Triton, full thrust to Up 1 km/s and a coast cleared 170 km with 13,081 kg left. On Venus a powered launch from 2,095 m peaked at 8,485 m with an empty tank. Even from the 16 km relief ceiling, the ideal vertical climb with gravity at the top and 24 t mass throughout requires about 14.1 km/s just to offset gravity and drag, versus 6.73 km/s available. This uses the integral of the minimum of `g/v + 6ρv/m` over height. I found no viable Venus exit or offer. `README.md:27,102,211,229` and `public/about.html:157,237` allow practice and liftoff without promising a Venus return mission.

### Titan

The original instructions work with some tolerance. From the pads I flew 20% to 120 km, then full to Up 1 km/s and coasted through 301 km. Variants at 19%, 21%, 17,500 kg, 17,900 kg with 3 s late switches, and 10 s late to full plus 6 s late to Cut all made it with intact hulls and 1,657–1,978 kg left. Full from launch ran dry and peaked at 55 km. I sampled live advice every half-second. A separate run used real sample collection, a serviced checkpoint and both paid jumps.

### Saves and guidance

- I replayed five supplied checkpoints and twelve staged v7 states through the journey recovery path with real verification, a substituted view and in-memory storage. Titan Ground truth covered accepted, landed, one sample, two samples, aloft with both samples and the completed orbit proof. Second camp, Special delivery and Station to station each covered before and after the first proof. All unfinished orders could be abandoned. The 2 merit already earned stayed, Two bearings was available and the replacement save verified. A report with the final orbit proof correctly required filing and reached 6 merit.
- Below 9,000 kg the lunar objective pointed to stations. A planned node, a path crossing the sphere of influence and a landed ship did not get the new offer in their active flight guidance. An interrupted return at 104 × 741 km still quoted successfully. At Far Lantern the underlying objective continued to name the transfer and a forced dispatch answered “Depart the station first”. The station deck hides that objective and control (`src/ui/hud.css:1694–1698`). I found no player-visible conflict there. After departure the quote worked.

### The Great Unknown

I used real catalogue generation, insertion, survey progression, upgrades, cooldowns and quoted jump debits. I reopened the chart at each step. In each journey the objective expanded at 16 visited systems to “Maps → Galaxy → Browse stars → Survey targets or Regions”. When the pool was exhausted the list said “No new targets left · Try Regions”. I jumped to and surveyed additional worlds there.

| Seed | Loaded pool including added home | Survey jumps | Entries used beyond first 32 | Extra Regions jumps | Median chart open | Median list / slowest list |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 43 | 40 | 9 | 1 | 0.30 ms | 16.37 / 68.91 ms |
| 42 | 41 | 36 | 7 | 1 | 0.17 ms | 13.30 / 32.49 ms |
| 1030 | 23 | 19 | 0 | 16 | 0.14 ms | 11.62 / 21.21 ms |

Seed 1030 had fewer than 32 loaded entries. Regions carried the run to 35 jumps. Cold setup took 247, 110 and 50 ms respectively. Empty list calls took 18, 13 and 13 ms. I saw no persistent slowdown or unreachable next step in those paths. These are module timings with jobs in process, excluding rendering and network.

### Hint cost

I sampled V8 heap allocations including collected objects and timed warmed calls using thread CPU time. These are estimates, not retained heap or a browser frame benchmark. Unchanged missions refresh at most every 0.2 s (`src/flight/missionOffice.ts:42–49`). Times per frame assume 60 fps and five refreshes per second.

| Orbit and mode | Median CPU per hint | Allocated per hint | Approximate CPU / allocation per frame |
| --- | ---: | ---: | ---: |
| Moon, Exploration | 0.53 µs | 147 B | 0.04 µs / 12 B |
| Seed 42 World 2 | 5.61 µs | 4,385 B | 0.47 µs / 365 B |
| Seed 42 World 6 | 4.53 µs | 4,183 B | 0.38 µs / 349 B |
| Earth, Exploration | 38.61 µs | 41,228 B | 3.22 µs / 3,436 B |
| Titan, Exploration 535 kg | 27.09 µs | 33,236 B | 2.26 µs / 2,770 B |
| Titan, Sandbox | 253.82 µs | 272,831 B | 21.15 µs / 22,736 B |

The direct Titan Sandbox route call measured 301 µs and about 273 kB. Most allocation was in the climb loop and air calculation. At the observed cadence this could allocate about 1.36 MB/s. In a second run at V8's one-byte sampling interval I counted about 17,000 allocation events per Titan route call or 17,012 per full hint. That averages about 1,418 per frame at 60 fps, concentrated on refresh frames. This includes small internal allocations such as boxed numbers and the profiler can affect optimisation. I did not demonstrate a visible hitch or leak.

### Regression suites

The 15 changed tests failed against the previous source. Fourteen failed their assertions and one reached a missing export, `returnWarning`. The same fifteen passed on the candidate.

The related unit run covered `src/game`, `src/autopilot`, `src/flight`, `src/ship`, surface survey, M6 destinations and progression, transfer flights and the survey journey. It passed 1,418 of 1,421 immediately. The Mimas abort and two long transfer flights exceeded the 120 s and 60 s limits under load. All three passed in isolated copies with longer time limits and unchanged assertions. The mission panel and route group passed 7/7. With longer limits I also flew the two paid lunar round trips and the stock Meridian to Far Lantern delivery through the existing journey tests. Both passed, including the transect and station circuit reports. I reopened and verified all six saved reproductions.

I ran `mission-flight`, `mission-atlas`, `atlas`, `landing-flight` and `manual-coast` in Chromium and WebKit, overlapping independent groups. The first run had 27 passes, nine timeouts and two explicit WebKit skips in `landing-flight`. Chromium `mission-flight` passed a normal retry. The remaining eight passed in sandbox-only copies with longer wall-clock limits. Only import paths and timeouts changed in those copies. All eight finished inside their original test time budgets under the lighter load. Across runs that is **36 passed, two skipped**. The sandbox and checkout had identical `src` and `tests` tree IDs. The failures described above need additional test coverage.

## Recheck of edc7f5bd

**Verdict — changes needed.** The seven original reproductions improved. The jump problem persists on other routes. The new board still advises abandoning flights that I finished. One existing test now throws. I compared against `6950336a` on Boat `bx_bh46qgq9`, verified the candidate's `src` and `tests` tree IDs and confirmed the sandbox stopped. Only review material changed in this checkout.

### Original findings, in order

| # | Result on the original case | Evidence |
| --- | --- | --- |
| 1 | **Fixed** | Replayed the lunar save and flew the 624, 630 and 640 m/s burns. With the plan clear, all three said “Change altitude, then Earth” when Fly to required circularization. I also repeated the high and eccentric quote checks, the interrupted return and station cases. |
| 2 | **Fixed** | Both original seed 19 and 20 links offered Ground truth at 25 m and on the pads. On the 358 kg Exploration save the board offered it, I accepted, walked both samples and filed for +4 with 121 kg. See B for a different low approach that still fails. |
| 3 | **Fixed on the original routes, partly fixed overall** | Seed 42 World 2 no longer offers the bad jump from the link or the pads. Its saved return warns that the target is out of range. Titan directs the pilot to local service and a sideways burn at Ap. A and E show remaining problems on other jump routes. |
| 4 | **Fixed** | Neither the 500 kg Titan nor 110 kg Moon ship could accept Ground truth on the pads. |
| 5 | **Fixed** | Two Sandbox Titan climbs, including one starting at the actual touchdown fuel. No early full-throttle instruction in 6,107 readings below 120 km. Both cleared 300 km with 1,978 and 1,801 kg. |
| 6 | **Fixed for speed** | Moon, Callisto and Europa all said to slow to 60 m/s after the late cut. To orbit worked once slowed. F covers a separate attitude check. |
| 7 | **Fixed** | On desktop Chromium at 1280 × 800 I resumed the two-sample Enceladus save, followed the briefing and [new flight warning](revisit/v03-hud.jpg), executed the Survey course burn and [filed for +4](revisit/v03-filed.jpg). Six minutes with the repository clock fixture, no state injection after resume. |

All six prior saves opened in Chromium and in the module checks. The new JSON files below are flight records for the guest resume helper in `tests/e2e/resumeGuest.ts`.

### A · Must-fix — a successful climb and refuel turn the new jump briefing into “Abandon mission”

1. Open `/play?seed=10&body=gen/1/10,-1,1/0/start/p1&lat=0&lon=0`. Accept Ground truth. The offer says to climb clear, refuel if needed, jump away and back, refuel at World 1 and fly to World 2.
2. Settle at −0.5 m/s, walk and collect both samples, board, launch, choose Level and full throttle at a 6 m gap. Cut on the live cue, close the panel and use Service at 1× once clear. Reopen Missions. The [seed 10 save](revisit/10-aloft.json) and [seed 263 save](revisit/263-aloft.json) start here.
3. Ignore Abandon. Jump to Sol, wait out cooldown, jump back, refuel, target World 2, engage Fly to and file.

**Expected** — Keep the remaining jumps and transfer on screen. **Actual** — At 2/3 complete, already climbing around 18 km with a full tank, the [phone](revisit/10-aloft.jpg) and [desktop](revisit/263-aloft.jpg) briefs say “Don’t land. The ship would not have enough fuel to climb back out. Choose Abandon mission to take another.” The step says “Raise the low point above the terrain”. The two actual returns reached 424 × 20,074 km and 406 × 18,598 km orbits, each with about 1,136 kg left and +4 merit.

**Frequency** — All 12 newly offered jump-and-transfer worlds from the low hover. The unchanged seed 92 control kept its jump instructions. Two browser reproductions and two complete flights on real modules. `src/game/missionBrief.ts:404–412` tests the plan's first step even when both samples are complete. After service `src/game/missionLaunch.ts:699–700` stops supplying the climb step. The board then estimates a fresh landing from orbit at `missionLaunch.ts:295,350–358,427–428`.

### B · Must-fix — viable low approaches and pad upgrades get abandonment advice

**Sandbox** — Open `/play?seed=291&body=gen/1/10,-1,1/0/start/p3&lat=0&lon=0`. Close Landing, [accept the plain offer](revisit/291-hover.jpg), return to flight for 14 seconds in the starting hover, then reopen Missions. The [same screen](revisit/291-warning.jpg) says both “Don’t land … Choose Abandon mission” and “Land via Flights → Landing controls”. Without accepting, the offer disappears. Settle at −0.5, take both samples, launch and select Auto → To orbit. The plain offer returns at touchdown if unclaimed.

**Expected** — Price only the remaining descent and retain a viable route. **Actual and frequency** — Reproduced in Chromium at 390 × 844. All six module flights checked at 0, 15, 45, 60, 90 and 120 seconds of extra hover lost the offer before touchdown. With zero extra hover it disappeared at 21.2 m gap. The first five filed directly, with 426–956 kg left. The [15-second case](revisit/291-p3-normal-15-pads.json) landed with 16,539 kg and filed with 866 kg. At 120 seconds the ship needed a different climb. I saw no autonomous changes while the board was paused. `src/game/missionLaunch.ts:290–299,350–375,427–428` charges a fresh 60 seconds of gravity losses during each low-approach estimate, then none at touchdown. The altitude term uses mean radius even with only metres of terrain clearance.

**Exploration** — At the same site I staged a stock ship at 25 m with a full tank, Jump drive 1, 18 data and 6 resources. Accept the warned order and settle before fitting the engine. With two samples and 16,756 kg, the step says “Can’t reach orbit here · Abandon mission”. Close Landing, buy Main engine 1 and 2 in Flights → Upgrades, then Launch → Auto → To orbit. The purchases cost 9 data and 3 resources. The step changed to To orbit and I filed for +4 with 675 kg. **Expected** — Name the affordable repair. **Frequency** — 1/1 staged approach using real upgrade actions. `src/game/missionLaunch.ts:366–367,802,844–852` rules out an engine purchase on the pads. `src/flight/journeyPanels.ts:645–658` and `src/game/index.ts:368–395` permit it.

### C · Must-fix — ordinary descents on four service routes end with a spurious recovery instruction

1. Open `/play?seed=2&body=gen/1/10,-1,1/0/start/p1&lat=0&lon=0`. Accept Ground truth, settle at −0.5 from the initial 25 m, collect both samples and board. See the [pad save](revisit/2-p1-normal-0-pads.json).
2. Read the active step. Ignore it, launch, choose Level at 6 m, full throttle, Cut at Up 330 m/s on this flight. Coast above 16 km and refuel. When Up falls to 60 m/s use To orbit.

**Expected** — Explain the climb and refuel. **Actual** — [“Low fuel · Check saved flights”](revisit/early-brief.jpg) with 16,616 kg, followed by instructions to find an earlier checkpoint. After launch the live climb instructions resume. All four flights filed for +4 with 1,132, 1,413, 1,111 and 1,271 kg left, respectively.

**Frequency** — 4/5 low-hover Sandbox service routes. World 2 on seeds 2, 43, 126 and 149 failed. World 5 on seed 149 kept the launch instructions. The speed cue rose by 10–20 m/s during the climb. Both the initial and final cut cues got these ships above the terrain. `src/game/missionLaunch.ts:131–142,226–229,375–378,839–856,882–885` uses different cut targets for the offer and the pad estimate. The pad check can reject the coast to its rounded gap even when the craft has ample propellant and can reach service.

### D · Must-fix — an existing mission-routes test now crashes

Run `pnpm exec vitest run tests/mission-routes/returns.test.ts`. **Expected** — All seven tests reach their assertions as on `6950336a`. **Actual** — The first one throws “Cannot read properties of null (reading 'periapsis')” at `src/autopilot/orbits.ts:84`. **Frequency** — 2/2 candidate runs, including an isolated rerun. Previous source passed 7/7. `tests/mission-routes/returns.test.ts:96` uses the precision fixture's Earth child with a null orbit (`src/render/precision/route.ts:55–64,82–83`). The new call at `src/game/missionLaunch.ts:362` runs `needsSurveyTurn` and then `farSide` on that child. Use an orbital fixture or handle this case. I saw this in the test only.

### E · Minor — a transfer on the new jump route can exceed the tank at the actual return date

Resume the [day 360 save](revisit/263-jump-360.json). Alternatively use seed 263, body `gen/1/11,-1,1/0/start/p1`, at 0°, 0°. Follow A, but coast in Sol to 360 days from the start before returning and refuelling. Target World 2 and open Fly to.

**Expected** — Tell the pilot to check the transfer window and wait or replan if the quote fails. **Actual** — [The mission](revisit/263-task.jpg) directs the pilot to Fly to. [Autopilot](revisit/263-refused.jpg) disables Engage, needing 6,860 m/s with 6,654 available after margins. The recommendation persists. Day zero on this same route succeeded. **Frequency** — One refusal in 65 quotes across the 13 low-hover jump routes on days 0, 14, 90, 360 and 720. A finer seed 263 sweep refused 12/181 dates, every second day from 338 through 360. Confirmed after both real jumps and on reloading the save in Chromium. `src/game/missionLaunch.ts:497–519` uses 1.4 times an ideal cost. `src/game/missionBrief.ts:517–530,669–673` still recommends the transfer when the actual quote exceeds this estimate. I found no permanent lockout here.

### F · Minor — two combined HUD actions lead directly to refused commands

- **Service** — On C's seed 2 climb, close Landing immediately after Cut. At 9.548 km above mean radius the [phone HUD](revisit/early-hud.jpg) says “Impact risk · Flights → Service → Refuel”. Open Flights → New & saved flights → Service and it [refuses](revisit/early-denied.jpg) until above the 16 km terrain bound. **Expected** — Keep “Coast clear” until service is available. **Frequency** — All five low-hover service routes, plus four staged final approaches on other service worlds and the phone replay. `src/ui/index.ts:72–80,193–200` reduces “Coast clear · Service → Refuel” at `src/game/missionLaunch.ts:726–732` to its last action. `src/flight/journeyRecord.ts:99–105` still blocks service.
- **Attitude** — On the Moon after both samples, launch, Level to Up 90 m/s, cut, close Landing and pitch for 2.2 s each way to stop tipped over. Wait until Up is about 53 m/s. **Expected** — Ask for Level first. **Actual** — “Impact risk · Landing → Auto → To orbit” at 69° tilt. The command says “Level the ship before launch” and the mission repeats its instruction. Level for nine seconds and it works. **Frequency** — 3/3 on the Moon, Callisto and Europa. `src/game/missionLaunch.ts:60–75` checks speed and height, missing the upright and angular-rate limits at `src/ship/landingAscent.ts:96–98`.

### G · Minor — the orbital board hides a noticeable number of finishable Sandbox orders

**Steps** — Use a full Engine 3 ship in a low circular prograde equatorial orbit around seed 28 World 6. Inspect Ground truth, then use the earlier order through the tracker, brake into a low approach, settle and collect both samples. Launch vertically, cut early enough to coast just above 16 km, use Sandbox service, slow to 60 m/s and use To orbit. A run from 21 km cut at Up 390 m/s, reached service with 475 kg and filed for +4 with 912 kg. A second run from 60 km also earned +4 with 921 kg. Its [record before filing](revisit/sixty28p5-0-sb-complete.json) has the three proofs. The assist cautioned “Orbit not safe” at a 34.8 km low point, which still clears the field mission threshold.

**Expected** — Distinguish a difficult manual route from impossibility, particularly for an existing order. **Actual** — No offer even on the upgraded ship, and a prior order gets “Don’t land … Abandon mission”. `src/game/missionLaunch.ts:303–320,352–378` tests a stationary pole for the assisted finish aloft. That discards spin, and a skilled pilot can also steer a lower manual orbit that qualifies.

**Frequency** — See the [450-world flight inventory](revisit/checks/hidden.csv). At least 15/368 newly hidden Exploration orders and 70/82 Sandbox orders were physically finishable on this rig. Those are 14 and 64 distinct seeds out of 300. Only pilots who reach those particular worlds from orbit can notice this. Exploration requires very precise fuel use and a full tank on arrival, which I did not establish for every world in normal progression. In Sandbox an open-space refuel is available. More than a third of the removed Sandbox set worked even with assisted final ascent.

The distinction also matters to older orders. Four successful manual Exploration ascents had an explicit Abandon cue after sampling, including seed 37 World 2 with 5,978 kg on the pads, 80 kg at filing and a 20.49 km low point. Twenty-two successful Sandbox flights said “No way back to orbit from here”. On seed 52 World 7 I reached service with 6 kg, refuelled and filed manually with 626 kg. These were narrow margins. I would keep an explicit warning.

### Method and coverage

I generated the 1,738 non-arrival field worlds in starting seeds 1–300 and compared both boards at 60 km above the air and 25 m near the surface. The same 368 and 82 disappeared. I sorted each group by draws from `createRandom(20261230)` and used the first 40, or all members for smaller groups. I scored the entire population as well. All newly hidden worlds were airless.

The [independent calculation](revisit/checks/study.test.ts.txt) integrated a finite braking arc backwards with a cubic altitude profile, changing mass, prograde spin and limited thrust, then modelled either a rising prograde burn or a ballistic climb through the terrain ceiling followed by a serviced prograde burn. Board calls provided classifications only. The estimate was optimistic on turning, terrain, contact and hover time.

| Newly hidden from orbit | Positive estimates in random 40 | Filed in random 40 | Positive estimates in group | Real flights attempted | Filed via To orbit | Filed manually |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exploration | 3 | 1 | 30/368 | 30 | 11 | 4 |
| Sandbox | 40 | 32 | 81/82 | 82 | 33 | 37 |

For the [flight runs](revisit/checks/flight.txt) I started at 21 km on the same ship model with a full tank and Engine 3. I rehearsed the terrain height and supplied a steering target to the pilot at 60 Hz. The real attitude, thrust, fuel and orbit stepper handled the braking. Rate finished the approach. I supplied the prior order at low altitude to exercise hidden missions, walked both sites, boarded and launched. Sandbox service used a recovered checkpoint. If To orbit refused, I tried continuous prograde steering through the pilot and stepper and submitted the orbit to the tracker. Only a filed report counts. Failures include uneven ground, poor aiming and running out of fuel. They cannot prove impossibility. This measures physical reachability under precise scripted control, not the success rate of ordinary players.

**Newly plain and warned offers**

- All 294 newly plain stock and 314 newly plain Sandbox hovers, including both random samples, had positive independent ascent margins. I flew eight stock and eight Sandbox low approaches, including the four smallest estimated margins per mode, using −0.5 m/s and up to 15 extra seconds holding. All 16 filed with Auto → To orbit. Some offers vanished during the descent as in B.
- Of 32 Exploration worlds now warning about an engine in orbit, I attempted all 32 at the named level. Twenty-four filed with To orbit and one manually. Two ran dry on my trajectory and five attempts did not produce a usable final approach. I did not establish any as impossible. On a separate seed 107 World 2 trial spending an extra 260 kg left 6,128 kg on the pads and an Abandon cue. There was little room for error.
- All 314 orbital Sandbox service estimates had positive climb and serviced ascent margins. I flew seeds 24 World 3, 159 World 3, 107 World 6 and 259 World 4 from 60 km through filing. I separately staged the last 25 m with 0–130 kg extra spent and followed the displayed cut cues with 0.3–1.4 s of delay. All four reached service after coasting, then filed with 929–1,683 kg. The pilot must wait through the refusal in F. A and C cover every newly warned low-hover jump route and all five low-hover service routes.
- I compared full old and new transfer results for 266 quotes across 153 seed/system combinations, including 38 successes and 228 refusals. I compared 1,581 insertions in 511 seed/system combinations at day 0, 14 and 360, including generated homes, Survey targets, binary and Regions lists and Sol. No changed quotes, insertion states or predicted arrival bodies.
- I measured the active Enceladus warning and inserted the combined texts into a copy of the real HUD element at [320](revisit/w320.jpg), 360, 390 and 430 CSS pixels. All stayed on one line. The widest measured 249 pixels. Across three moons, six actions and two urgent conditions, all 36 alert comparisons kept “Thrust off” or “In atmosphere” as appropriate.

### Cost and regression checks

Warmed median thread CPU time over three batches and V8 sampled allocation including collected objects. The largest cost I measured was the full-tank Exploration Titan case with an active order. Times exclude rendering. A live unchanged mission recomputes every 0.2 seconds. The board paints when opened and again when the return list resolves, with no repeated estimate while left alone (`src/flight/missionOffice.ts:42–49`, `src/flight/missionTools.ts:41–44,81–98`).

| Titan, 18 t | One live hint | Per second at 5 Hz | One empty / active board build | Active board per second if opened once and repainted once |
| --- | ---: | ---: | ---: | ---: |
| Exploration | 665 µs, 909 kB | 3.33 ms, 4.54 MB | 728 / 1,885 µs, 924 / 2,749 kB | 3.77 ms, 5.50 MB |
| Sandbox | 161 µs, 227 kB | 0.80 ms, 1.13 MB | 321 / 490 µs, 468 / 699 kB | 0.98 ms, 1.40 MB |

I saw substantial temporary allocation in the climb and air work. I did not establish a visible hitch or retained-memory leak.

- The candidate's four changed test files against `6950336a` produced 17 failures and 126 passes. The same checks passed on the candidate. Some are changed expectations on prior tests.
- Independent related groups ran concurrently. The first passed 1,369/1,369 in 83 files. The second passed 351/352 in 26 files, including the paid lunar round trips, delivery, transect and circuit. D was the only failure.
- Chromium and WebKit ran `mission-flight`, `mission-atlas`, `atlas`, `landing-flight` and `manual-coast`. First pass 35 passed, two explicit WebKit skips in `landing-flight`, one Chromium 180 s timeout at `manual-coast.spec.ts:242`. It passed alone with the original assertions and timeout. **36 passed, two skipped** across runs.
- [Replay notes](revisit/checks/README.md) accompany the review helpers. I also restored and reran the original independent feasibility check.

## Recheck of e05cb7c4

**Verdict — changes needed.** The old cases work. Two instructions on ordinary Sandbox flights can still send the ship back into the ground. I also found two exceptions to the impossibility rule, a misleading ascent message and an artificial cache collision. This is V03, against `fe3a449a`. All runs were on Boat.

### 1. A–G replays

| Previous finding | Result on the reported case |
| --- | --- |
| A | **Fixed.** After both samples and Service, all 12 affected missions retained the return route, as did the unchanged seed 92 control. The [seed 10 briefing](third/phone-10-aloft.jpg) names the arrival planet and the remaining transfer. Seeds 10 and 263 both filed +4 at about 1,136 kg after the two jumps and Autopilot. |
| B | **Fixed.** Seed 291 World 4, equator, −0.5 m/s descent after 0, 15, 45, 60 and 90 extra seconds hovering. All five filed. The [phone run](third/phone-hover291.jpg) kept the order. A staged Exploration ship with 18 data and 6 resources bought Main engine 1 then 2 on the pads as directed and filed with 675 kg. |
| C | **Fixed on the original five.** World 2 on 2, 43, 126, 149 and World 5 on 149 retained the climb, reached Service and filed +4 with 1,132, 1,413, 1,111, 1,271 and 1,027 kg using the live cuts. Repeated with the five numbers printed before launch. All five filed. See J for other worlds. |
| D | **Fixed.** All seven return list tests pass. The first still throws on the absent orbit on the base. |
| E | **Fixed.** The same day 360 seed 263 departure still needs 6,860 m/s against 6,654 available. The [brief](third/phone-263-jump-360.jpg) now says to check and wait for another window. I verified the warning, refusal and successful original window, without waiting out an entire synodic period. |
| F | **Fixed.** All five C flights said “Impact risk · Coast clear” before the terrain threshold. With 69° tilt and Up 53 on the Moon, Callisto and Europa the instruction named Level. The premature command refused, then all three started after nine seconds levelling. |
| G | **Fixed on the reproduced cases.** All 82 Sandbox worlds now offer cautions. Of 368 Exploration worlds, one is plain, 75 give an existing order a caution and 292 give outcome 3. All 15 prior Exploration completions retained a way back. Replayed seed 28 World 6 with To orbit and filed at 921 kg. The seed 37, 42 and 52 completions required steering beyond the brief, described below. |

### 2. Can the impossibility rule be beaten?

**H · Minor — braking can include a service stop.** Start with an existing [seed 238 World 3 order](third/split238p2-0-sb-orbit.json) in Sandbox. The 60 km prograde equatorial orbit has a full tank. The [board](third/case-split238p2-0-sb-orbit.jpg) rules out landing and advises abandonment. Brake with enough upward thrust to hold height. At about 4 km/s relative to the ground, cut and release controls at 1×. [Refuel](third/split238p2-0-sb-brake.json) with 8,875 kg still aboard. Continue braking, land, take both samples, climb, refuel above the 16 km terrain envelope and accelerate prograde while holding height. I refuelled again at 23.7 km. Periapsis reached 19,011 m and the report filed for +4 with 9,821 kg. Repeated twice. This needs precise manual steering. The earlier order was staged through the tracker. The new board hides it.

Expected a caution for that existing order. `src/game/missionLaunch.ts:504–545,573–596` subtracts the entire brake from one tank before allowing any Service. `src/flight/journeyRecord.ts:99–105` and `src/flight/journeyService.ts:80–88` permit the earlier stop. Keep the decision to offer a new order separate from a claim that an existing one cannot be completed.

**I · Minor — Stormwatch can rescue a mission labelled out of range.** With both samples aboard in Exploration, resume the staged [Callisto](third/callisto-ordinary-release.json) or [Ganymede](third/ganymede-ordinary-release.json) ordinary departure from Jupiter. Open Missions. [Both say to abandon](third/case-callisto-ordinary-release.jpg). At the [serviced berth](third/callisto-stormwatch.json) the description says the same. Expected the high-orbit option. Choose Quote high orbit → Confirm departure for 500 kg. From [high orbit](third/case-callisto-high.jpg), Fly to the sample moon. Both arrived and [filed +4](third/case-callisto-filed.jpg), with 3,046 and 1,317 kg respectively. Verified the saved records in the game. The flight from the station through filing used the actual tug, Autopilot and tracker. I staged the prior visits and samples on G16 checkpoints. This is an uncommon detour.

`src/game/missionBrief.ts:535–551,572–577,702–706` considers only the present departure radius for a direct hop to a non-station moon. The 0.9 margin still rejects both. `src/flight/portControl.ts:270–296` has a cheaper departure. I found no additional false negative attributable to the air term or `bestTank`.

### 3. Are the cautions safe to follow?

**J · Must-fix — the printed cut speed can leave Service out of reach.** Open `/play?seed=41&body=gen/1/10,-1,1/0/start/p1&lat=0&lon=0`, accept Ground truth, descend at −0.5 m/s, collect both samples and board. Or resume [the pads](third/41-p1-manual-0-pads.json). Follow [Missions](third/case-41-p1-manual-0-pads.jpg) exactly. Launch, choose Level and full throttle at 6 m pad gap, cut at Up 290 m/s, then coast to 18 km pad gap for Service.

Expected a coast above 16 km mean altitude. At 290.08 m/s the ship peaked at **13,830 m**. Refuel refused with “Wait for touchdown or climb above high terrain”. Even 300 m/s peaked at 14,775 m. The live instruction changed from 300 to 310, 320, 330 and finally 340 m/s. Following that last cue reached Service. The issue occurred on **4 of 21** new worlds from the shared hover. World 2 on seeds 12, 41, 98 and 285 peaked at 15,321, 13,830, 13,952 and 13,301 m using the printed cuts of 290, 290, 270 and 270 m/s. `src/game/missionLaunch.ts:142–152,935,979–984,1075,1109` recalculates the speed as fuel burns. Tell the pilot to keep burning until the live Cut cue or give a speed that accounts for that mass loss.

Chromium at 390 × 844 reproduced it. I chose Level at 6.01 m, then cut at [290.4 m/s with 340 now showing](third/exact41-climb.jpg). The [coast](third/exact41-peak.jpg) was almost over at 14.9 km pad gap. [Confirm service refused](third/exact41-denied.jpg).

**K · Must-fix — following “burn sideways” flies a full ship into the ground.** Open `/play?seed=42&body=gen/1/10,-1,1/0/start/p1&lat=0&lon=0`. Accept [the offer](third/phone-link42.jpg), land at −0.5, collect twice and board, or [resume here](third/42-p1-manual-0-pads.json). Launch, Level, full throttle, follow the live Cut cue, coast clear and refuel. At Up 58, Auto → To orbit refused with 6,874 m/s needed and 6,729 available. Refuel again as told. It says “Tank already full”. The [remaining brief](third/phone-split41p1-0-sb-up.jpg) gives only a generic low-point goal and repeats To orbit. Close Landing and burn at full thrust along the rotating equator. I used the real pilot and stepper, continuously targeting local horizontal in the correct direction, with actual turn time.

Expected instructions that let a pilot stay aloft while building orbital speed. Instead the ship fell back through 16 km after 47 s and hit after 94 s at 1,415 m/s sideways, 486 m/s down, with **13,332 kg left**. The same happened on World 2 on 41 and World 7 on 52, plus a staged order on 238 World 3. All four hit again at 10° above horizontal. The seed 28 World 6 control went straight through the assist and filed. On the old Exploration order on seed 37 World 2, “Tight fuel · Launch → Level → Fly by hand” with the turn at 30 or 100 m pad gap hit in 53 or 65 s. The order gave no useful turn height.

`src/game/missionLaunch.ts:630–643,1114–1118`, `src/game/missionBrief.ts:410–417,560–562,721–729`. Keep the manual instruction through the return step. Explain that the pilot must pitch up enough to keep Up near zero or positive while gaining horizontal speed. In Sandbox, stop to refuel while still clear if needed. On 37, 42 and 52, steering to support the ship against gravity until orbital speed increased was enough to file at 80, 1,081 and 626 kg respectively.

**Between burns.** The earlier seed 42 return save still needs 10,480 m/s against 6,654 on a full tank. Autopilot declines. I executed separate manual 120 and 160 m/s nodes, each followed by a successful refill with both samples intact. The step works with independent burns. It requires ending guidance and clearing the plan (`src/game/sandbox.ts:75–92`). I did not complete a hand-plotted interplanetary transfer from that old save.

### 4. The 21 new Sandbox offers

**All 21 filed for +4.** See [the measured flights](third/flights.csv). The earlier −272 to +24 kg estimate assumed the whole descent before the next refill. I used the H procedure, with a verified Service stop partway through braking, a second stop just above the terrain and a third during the supported sideways burn. From a full 60 km circular start I used real thrust, mass flow, turns, generated ground, contact, walking, samples and the orbit test. I scripted steering and retried the approach aim height from the same orbit to find a clear site. The runs establish physical feasibility. They do not establish that an ordinary pilot would discover the route.

On 41, 285, 263, 6, 139, 57 and 71 I repeated the climb with both the live and printed cuts after refuelling during braking. Both sets of seven filed. Without that braking refill my same 60 km approach produced four hard landings and three touchdowns with only 7, 44 and 52 kg. None got back to Service. The seed 139 launch crashed before reaching the helper's 6 m checkpoint.

**Recommended line.** Keep these as advanced Sandbox offers if the description tells the pilot *before descent* to pause braking and refuel above high terrain, and explains the supported climb in K. As written `src/game/missionLaunch.ts:635–644` mentions only refuelling near the top after takeoff. Until there is a usable route in the briefing, reserve these for existing orders. A negative estimate for an uninterrupted descent is insufficient to tell an owner to abandon.

### 5. Cache

**L · Minor, synthetic only.** Compute `returnRoute` for landed Sandbox seed 44 World 2 at mean radius, dry mass 6,000 kg and fuel 900 kg. Immediately compute it for seed 92 World 2 in the same state. Both share an ID. Expected seed 92's tight jump warning. Actual result drops the caution. Change fuel briefly to evict the entry and the warning returns. In 867,258 deliberately matched ordered comparisons with different uncached answers I saw 445 differences, zero changes to or from “none”. No stale result in 1,524 ordinary paired orbit and low approach checks. `src/game/missionLaunch.ts:199–225` indexes by the engine actually passed, including the trade case, but reuses the body ID between seeds. Keying by body identity would remove this risk. Terrain relief is supplied synchronously from radius at `src/flight/telemetry.ts:133–137` and `src/planet/flightGround.ts:15–16`. I found no late-tile change or natural New flight or Atlas reproduction.

### 6. Advice during flight

No repeated back-and-forth on the normal approaches or climbs I logged. J is a moving target. On Titan the 20% cue held through all 6,107 readings below 120 km. Both climbs crossed 300 km and Service opened with 1,983 and 1,807 kg before refill.

**M · Minor — a successful assisted ascent reports an unsafe orbit.** Follow C on seed 2 World 2, using the live Cut, refuel just above 16 km and engage To orbit as Up drops to 60. Expected a successful orbit or the actual shortfall against the assist's planned altitude. Instead the landing panel says “Orbit not safe · check periapsis” while the mission says “File report”. It persists after three seconds. This happened on **5/5** C routes. I coasted each for a full period and filed all five. Their periapses were 31.1–35.1 km, well above the 16 km terrain limit. `src/ship/landingAscent.ts:145–152,195` judges a missed insertion target, while `src/game/missionOrbit.ts:36–54` checks for a clear bound orbit. This is an existing assist message exposed by these routes.

### 7. Phone wording

Chromium, 390 × 844. The warnings were readable in a 376 px wide dialog. The [jump](third/phone-link10.jpg) and manual offers needed 124 and 103 px of vertical scrolling to reach [Accept mission](third/case-link42.jpg). All four fresh offers tested could be accepted. No horizontal overflow. The main issue is the absence of the manual procedure when it is needed. The generic instruction to board and launch also survives into orbit.

### 8. Original cases, cost and regression checks

| Original case | Recheck |
| --- | --- |
| 1. Moon | **Fixed.** On the three 624, 630 and 640 m/s departures, the cleared plan and eccentric orbit got Change altitude exactly when the quote required circularization. Checked high, near-escape, low fuel, planned, interrupted and Far Lantern states as well. |
| 2. Removed orders | **Fixed.** Seed 19 and 20 both offered from 25 m and the pads. The 358 kg Exploration checkpoint filed +4 with 121 kg. |
| 3. Wrong jump | **Partly fixed.** The original seed 42 jump is gone, the old remote order stays open and Titan directs the pilot to local Service. Seed 42's replacement advice fails in K. |
| 4. Empty pads | **Fixed.** No Ground truth at 500 kg on Titan or 110 kg on the Moon. |
| 5. Titan throttle | **Fixed** in both replays above. |
| 6. Late assist | **Fixed.** The Moon, Callisto and Europa called for slowing at 88–89 m/s. All accepted at 50 m/s. |
| 7. Small moon | **Fixed.** From the two-sample Enceladus save, desktop Chromium at 1280 × 800 showed [Impact risk · Orbit → Survey course](third/v03-hud.jpg). I followed the visible controls through the burn and [filed +4](third/v03-filed.jpg) in 4.6 minutes with the repository clock. |

Across 511 seed and system combinations, 1,581 insertion comparisons and 266 Autopilot estimates or refusals matched the base. The predicted arrival always matched the inserted body. All 36 combinations of urgent impact or air warnings against six competing assignments on three moons kept priority.

I checked 1,738 non-arrival generated worlds in both modes, plus all 300 home arrival planets in both modes. All 600 arrival offers remained. I sampled 148,680 equatorial terrain heights including Sol and ran the independent finite-thrust estimate at high sites. The Sol checks included the five station bodies where applicable, airless small moons, thin air on Mars and Triton, thick air on Earth, Venus and Titan, and pad fuel from 110 to 18,000 kg. Venus stayed hidden. I found no new direct Exploration orbit from the sampled high sites that disproved outcome 3. The search did not cover every latitude, interplanetary transfer, save history or steering law. I did not replay the whole previous legacy-save matrix, every Atlas list or a native phone. The [review helpers](third/checks/README.md) detail fixture boundaries.

**Cost.** Warm median CPU over three batches and V8 sampled allocations including collected objects, without UI rendering. The worst hint here was a staged two-sample Exploration Titan order on the pads with a full tank. Its paid and unpaid estimates displace each other. The isolated route is much cheaper when repeated. I found no visible stall. The live office recomputes at 5 Hz or on revision (`src/flight/missionOffice.ts:42–49`). The last column amortizes the hint over 60 frames per second.

| Case | Route µs and kB/call | Hint µs and kB/call | Hint µs and kB/frame |
| --- | ---: | ---: | ---: |
| Moon, 17,900 kg, Exploration orbit | 2.0 / 2.0 | 0.8 / 1.2 | 0.07 / 0.10 |
| Titan, full Sandbox orbit | 1.4 / 2.0 | 1.7 / 1.9 | 0.14 / 0.16 |
| Titan, full Exploration orbit | 8.9 / 17.3 | 9.6 / 17.0 | 0.80 / 1.42 |
| Titan, 535 kg, Exploration orbit | 193 / 374 | 208 / 375 | 17.3 / 31.2 |
| Titan, full Exploration pads | 5.0 / 4.8 | 289 / 497 | 24.1 / 41.4 |

**Tests.** Concurrent independent groups passed 1,377, 294 and 73 tests, **1,744 in 107 files**. They included mission routes, M6, surface survey, survey journey, Autopilot, ship, flight, landing and warning tests. Replaying the four changed suites plus the unchanged return list suite against `fe3a449a` gave 21 failures and 113 passes. Eight of nine new cautions failed there. The seed 126 synthetic pad case already passed on the base. The five requested Playwright specs passed 36 tests on Chromium and WebKit, with the two deliberate WebKit skips in landing-flight. Both engines also passed all 20 flight-warnings and impact-alerts tests. See [replay and test results](third/checks/replays.txt).

Boat reported `bx_uq2tcd54` **stopped** at 06:06:51 UTC on 31 December 2026. No source edits, commits or pushes.

## Recheck of 2ff00c17

**Verdict — approve.** I found no remaining must-fix on the requested flights. J and K are fixed. One minor issue remains on a detour with an unfinished order. I compared the fourth pass with `e05cb7c4` and ran the independent checks on Boat.

### N · Minor — Stormwatch can send an inner-moon pilot back for the same lift

1. In Exploration, resume [the Io high-orbit checkpoint](fourth/io-high.json) with two samples, Engine 3 and 17,500 kg. Open Flights → Missions. At 6 million km above Jupiter [the brief](fourth/1280-io-highbrief.jpg) says to dock at Stormwatch, service and buy the 500 kg high-orbit departure. The ship is already there.
2. Target Io and ask Autopilot to Fly to it. It needs 8,360 m/s with 6,552 available after margins. I took the tow back, approached, captured, serviced and repeated the lift. At the berth the step had changed to “Depart the station”. After following the original high-orbit instruction it said to dock again. Fly to still needed 8,340 m/s.
3. With [Europa samples at the berth](fourth/europa-stormwatch.json), follow [the high-orbit instruction](fourth/1280-europa-ordinary-releasebrief.jpg). After departure [Missions asks for another refuel](fourth/1280-europa-highbrief.jpg). The first quote needed 6,870 m/s, the second 6,860. Both lifts leave 6,552 available. [Resume after the first lift](fourth/europa-high.json).

**Expected** — Only recommend the lift where it helps. Once there, state that the direct flight still needs more fuel if the quote fails. **Frequency** — Both actual departures for each inner moon failed. The game also refused all 11 sampled departure dates per moon over 360 days. Io's ideal cost from high orbit alone is 7,749 m/s. I did not establish that every possible Europa window or manual route fails. The visits and samples were staged on verified G16 records. The tug, docking, fuel use, quotes and refusals were real. This requires leaving a sample moon before earning its orbit proof and diverting to Jupiter. I would not hold the merge for it.

`src/game/missionBrief.ts:556–564,584–598,679–683,711` chooses the lift from the cost at the **current** radius without checking the destination from the release orbit. The refuel advice also assumes a full tank is available there. `src/flight/portControl.ts:268–290,318–334` requires a full tank at the berth and charges 500 kg on release.

### J and K · Following the instruments

I used an independent pilot with Landing commands, throttle trim and opposing yaw buttons. From each equatorial shared hover I accepted Ground truth, settled at −0.5 m/s, walked to both sites, sampled, boarded and launched. At 6 m I selected Level and full throttle, used the earlier of the printed speed and the live Cut cue with one second to react, coasted to the displayed pad gap and refuelled. I waited for Up below 30, selected Manual and full throttle, and turned east using the printed tilt. I read Up and Tilt about once a second between turns, nudged the nose using the trend, stopped each turn with the opposite input and cut for further service as directed. No scripted attitude target or fuel edits on these flights. Seeds 308 and 403 came from an additional search beyond the original 300.

| Seed and world | Printed Up, m/s | Initial Tilt | Fuel at +4 filing, kg |
| --- | ---: | ---: | ---: |
| 41 World 2 | 340 | 40° | 11,609 |
| 12 World 2 | 320 | 45° | 12,682 |
| 285 World 2 | 320 | 35° | 11,710 |
| 42 World 2 | 330 | 50° | 1,028 |
| 52 World 7 | 330 | 55° | 13,545 |
| 154 World 7 | 320 | 55° | 13,069 |
| 308 World 2 | 330 | 35° | 11,584 |
| 403 World 2 | 330 | 45° | 12,447 |

- **Printed cuts.** Separately, all 21 printed speeds reached Service. The four original misses on 12, 41, 98 and 285 now peaked at 18.26, 18.81, 18.69 and 18.03 km respectively. The board explicitly allows cutting earlier on the live cue.
- **Handling.** Tilt stayed below 90° on all eight careful runs. The Up band is a target. Brief excursions above 20 or below zero were recoverable. All eight also filed with 2.5 s at Cut and uneven countersteering, including extra taps when Tilt kept changing. Ignoring residual spin after unequal presses lost five of six early attempts. The stop-turn instruction matters. Trying Auto first led to refusal on all eight, with the manual route still available. Service also worked directly from the menu when prompted.
- **Warnings.** I saw the coast, Manual, fuel and filing steps in sequence. Impact warnings while descending or coasting described the unpowered trajectory. They did not tell me to switch to Rate during a safe manual burn. Urgent thrust and air warnings won all 48 competing hint checks on three moons.
- **Chromium.** I resumed the serviced flights and operated the first turn using the visible controls on all eight worlds at both 1280 × 800 and 390 × 844. [Desktop](fourth/1280-308east.jpg) and [phone](fourth/390-308east.jpg) kept Up, Tilt, Drift, fuel and the mission cue visible with the steering tray open. On [seed 42](fourth/42-p1-hand-0ready.json), I also flew by the changing panel readings through the entire post-service burn. Both layouts showed File report at 1,016 kg with Drift E 5.603 km/s, Up 18.0 m/s and Tilt 88.3°. I cut and filed for +4 on each. See the phone [burn](fourth/390-42mid.jpg), [finish](fourth/390-42finish.jpg) and [receipt](fourth/390-42merit.jpg), and the desktop [burn](fourth/1280-42mid.jpg), [finish](fourth/1280-42finish.jpg) and [receipt](fourth/1280-42merit.jpg). The repository clock advances the normal physics ticks and allows reading time between inputs.

### Other replays

- **H and offers.** The same 238 World 3 order warned to refuel during braking. I did so and filed with 9,821 kg. Across the earlier groups, 68/82 and 0/21 were offered in a 60 km orbit, 82/82 and 21/21 at low hover. The difference is consistent with having already paid for braking. All 103 accepted orders retained all three steps at both heights. Only the 35 hidden in orbit asked for a braking refill there. I checked 1,738 generated non-arrival worlds in both modes and 600 home arrival cases. No Exploration offer changed in that comparison.
- **I, L and M.** The actual Stormwatch returns to Callisto and Ganymede filed +4 with 3,046 and 1,317 kg. Zero cache mismatches in 867,354 deliberately paired comparisons or 1,524 ordinary scenes. All five original low ascents coasted a period and filed. Of 4,950 staged insertion cases, 1,056 said “Orbit low but clear”. All 1,056 passed the mission test, including air and terrain. The assist checks a fresh conic, a floor at least 20 km up or 20 km above air, and an upper limit at most half the sphere of influence. Shared relief is capped at 16 km (`src/ship/landingAscent.ts:94–100,147–151,195–202`, `src/autopilot/orbits.ts:34–38,67–87`, `src/game/missionOrbit.ts:36–55`).
- **Exploration 37.** The orbit warning tells even a careful pilot they can run out and recommends a backup before descent. The pads repeat the risk. That is honest. From a scripted orbital brake and 5,978 kg at touchdown, following the 100 m turn, 75° then 80°, Cut, 85° coast and final burn filed with 170 kg. Two runs holding the initial turn longer filed at 157 and 134 kg. Staging 5,850 and 5,760 kg on the pads gave 109 and 57 kg. These are small margins, not guaranteed reserves.
- **Earlier cases.** All 12 jump orders and the seed 92 control retained the route. 10 and 263 filed with about 1,136 kg. The day 360 refusal on 263 and advice to check another window remained. All five hover delays on 291 and the engine purchase filed. The original lunar departures, low fuel, high and eccentric orbits, plan, abort, station and late-assist cases showed no new failure. The old 358 kg checkpoint filed at 121 kg. The two Titan replays kept 20% through all 6,107 checks below 120 km and reached Service. The desktop [Enceladus warning](fourth/v03-hud.jpg) led through Survey course to [filing](fourth/v03-filed.jpg). Across 511 seed/system pairs all 1,581 insertions and 266 Autopilot comparisons matched the base.
- **Cost.** The worst repeated hint sampled here, Exploration Titan orbit at 535 kg, took 166 µs and about 372 kB per call including collected objects. At 5 Hz that is 13.8 µs and 31.0 kB per 60 Hz frame. Full-tank Titan pads fell from 289 µs and 497 kB last pass to 4.4 µs and 4.1 kB. The new steps do add a little work. On 41 the pad hint rose from 7.0 to 8.5 µs and from 9.4 to 11.1 kB per call. The powered sideways hint rose from 1.6 to 2.4 µs and from 1.3 to 2.8 kB. No material frame regression. These are warm thread CPU medians and V8 allocation samples, excluding rendering.
- **Tests and limits.** Concurrent independent groups passed **1,761 tests in 108 files**. The five changed suites against `e05cb7c4` produced 18 assertion failures and 140 passes, including the changed HUD expectation. All seven requested Playwright specs on Chromium and WebKit gave **56 passed, two existing WebKit skips** in landing-flight. [Probes and results](fourth/checks/README.md) include the fixture boundaries. I did not repeat every prior save stage, the entire distant-star campaign, every hand-flown orbital descent, or native touch hardware.

Boat confirmed `bx_92k5wm5a` **stopped** at 07:35:41 UTC on 31 December 2026. No source edits, commits or pushes.
