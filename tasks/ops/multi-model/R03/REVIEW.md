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
