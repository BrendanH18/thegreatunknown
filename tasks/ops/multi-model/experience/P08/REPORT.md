# P08 · Time spent waiting

## 1. Answer

About 36 of the 65 minutes were waiting. Leaving out the operator's own testing work, that is 69% of play, against 18% deciding, 7% reading and 6% flying by hand. Autopilot accounts for 30 of those 36 minutes, and about 26 of the 30 were countdowns and burns held at 1× that the pilot could not speed up. The first Moon trip earns its wait, but the same hold on the trip home and on later moons is where I think a player leaves the tab.

## 2. Points, most valuable first

1. **Let the pilot speed up Autopilot's countdowns and burns (judgement).**
   - **What a player meets:** the warp arrow is dimmed through every countdown and burn. The trip home took 11 minutes for a 3 merit report, including about 2 minutes held at 1× for a 1.9 s burn.
   - **Evidence:** O1 rows 30–35, 63–69 and 81–85, `O1/31-burn.jpg`. The landing panel already does better: Pace 16× ran a countdown, a burn and 90% throttle braking, and reached a low hover in 42 s (`O1/46-descent.jpg`). The phone pilot flew a similar descent from Autopilot at 1× in about 5 minutes (O3 rows 82–85).
   - **Affects:** everyone after their first trip.
   - **Recommend:** offer the same Pace button in the Autopilot readout. Start at 1× and drop back to 1× just before ignition. At 4×, this flight's 26 minutes become about 7. `DECISIONS.md:389` keeps burns at 1× because warp would need a different attitude model. Pace repeats the normal steps instead (`src/flight/pace.ts`), so that reason may not apply. Check phone load.
   - **Effort:** medium.

2. **Shorten the 90 s countdown (judgement).**
   - **What a player meets:** the ship is lined up long before ignition, then sits still. At Ochre's moon it was 0.01° off axis with 76.5 s left.
   - **Evidence:** `O1/67-ochre-moon.jpg`, `O1/30-engines.jpg`. The source allows 25 s for a half turn, and the shorter programs already use 55 s (`src/autopilot/legs.ts:9-22`).
   - **Affects:** every "Fly to…" trip.
   - **Recommend:** try 55 s for transfers, which would save about 4½ minutes here. Test arrivals, because transfers may need the notice for a last course refinement.
   - **Effort:** small to change, medium to verify.

3. **Say how long is left (fault).**
   - **What a player meets:** "Duration 223.8 s" never counts down during the burn. The plan gives "T+ 25 d 11 h" but no real minutes.
   - **Evidence:** `O1/31-burn.jpg`, `O1/32-occulted.jpg`, `O1/58-return-plan.jpg`, O3 row 75.
   - **Affects:** everyone, most of all first-timers.
   - **Recommend:** count the burn down, and add "about 8 minutes to fly" beside Engage.
   - **Effort:** small.

4. **Give the long holds something to do (untested idea).**
   - **What a player meets:** the journal, missions, atlas and planner pause the flight, so nobody can read while waiting. Leaving Earth, Frame answered "Moon is behind Earth".
   - **Evidence:** O1 rows 32, 34, 82 and 96, `O1/32-occulted.jpg`. Scanning on arrival was the only real task during a hold (rows 37–38, 84).
   - **Affects:** players on their second and later trips.
   - **Recommend:** let the journal and mission board open without pausing while Autopilot holds, or point out one thing to look at per leg.
   - **Effort:** medium.

5. **Trim the lesson's 60 s countdown (judgement).**
   - **What a player meets:** a minute of hands-off waiting, for one second of thrust. O2 missed seeing the thrust.
   - **Evidence:** O1 rows 10–11, O2 rows A17–A22, O3 rows 15–16.
   - **Affects:** every new pilot.
   - **Recommend:** try 30–40 s.
   - **Effort:** small, plus the lesson text that says 60.

## 3. Keep

- **The Moon growing from a dot to a cratered surface**, about 50 s at changing warp (`O1/35-approaching-moon.jpg`, `O1/38-craters.jpg`).
- **Automatic warp.** Weeks of coasting took under 4 minutes across four trips.
- **Docking, descent and ascent with Pace**, 9–42 s each, always with something moving.
- **The first departure burn**, once.

## 4. What needs real people

- When boredom starts, and whether sound changes it. Audio was off in O1, and O3 flew silent.
- Whether pilots would use Pace on a first trip and miss the spectacle.
- Whether phone players switch apps during a burn.

## The waits in O1

**Correction:** O1 needs almost none. Its 60 s countdown took 60 s and its 223.8 s burn about 224 s, and the game dropped only about 9 s of clock in the first 40 minutes. The large correction belongs to O2: its lesson countdown took about 170 s (60 on an ordinary computer), and its Moon countdown 254–265 s (about 90). O3 ran about 10% slow.

| Waiting for | Wall | Ordinary computer | Speed up? | To see or do |
| --- | ---: | ---: | --- | --- |
| First load | 0:11 | less, unmeasured | No | Loading text |
| Lesson countdown and burn | 1:04 | 1:01 | No | Earth's limb, angle settling |
| Coast between two bearings | 0:16 | same | Yes, warp | Angle counting up |
| **Autopilot to the Moon** | **8:30** | **same** | | |
| · countdowns, 2 × 90 s | 3:00 | same | **No** | Leaving: stars and Sun. Arriving: craters, scan, dust |
| · burns, 224 s and 38 s | 4:22 | same | **No** | Engines, speed, camera views |
| · coasts | 1:08 | same | Automatic | Moon growing |
| **Autopilot to a lower Moon orbit** | **3:01** | **same** | | |
| · countdowns | 1:46 | same | **No** | Little |
| · burns, 28 s and 35 s | 1:03 | same | **No** | Speed falling |
| · coast | 0:12 | same | Automatic | Little |
| **Autopilot to Earth** | **11:05** | **same** | | |
| · countdowns, 90, 120 and 90 s | 5:00 | same | **No** | Mostly dark sky |
| · burns, 51, 2 and 198 s | 4:11 | same | **No** | Earth below on the last one |
| · coasts | 1:54 | same | Automatic, Fast → offered | Earth growing |
| **Autopilot to Ochre's moon** | **7:25** | **same** | | |
| · countdowns, 2 × 90 s | 3:00 | same | **No** | Scan and dust on arrival only |
| · burns, 172 s and 69 s | 4:01 | same | **No** | Dark ship, three jets |
| · coast | 0:24 | same | Automatic | Little |
| Station approaches and moving clear, 10 | 1:58 | same | Yes, Pace | Station, closing gap |
| Guided descent | 0:42 | same | Yes, Pace | Ground rushing up |
| Settling and gear | 0:25 | same | Not tried here. O3 used Pace 4× | Gap closing |
| Guided ascent | 0:39 | same | Yes, Pace | Moon falling away |
| Jumps, 2 timed | 0:06 | same | No | New world |
| Drive cooldowns, 2 | 0:54 | same | Not usefully. 100× tried once | Looking for a star |
| First scan | 0:04 | same | No | Progress |
| **Total** | **36:20** | **about 36** | | |

## How I counted

I gave every stretch between timeline rows to one activity, 65:24 in all. Splits inside a row are my estimates, good to a few seconds each.

| | Time | Share of play | Share of the whole session |
| --- | ---: | ---: | ---: |
| Waiting | 36:20 | 69% | 56% |
| Deciding (menus, plans, boards) | 9:29 | 18% | 15% |
| Reading and looking | 3:50 | 7% | 6% |
| Flying, walking, scanning | 3:16 | 6% | 5% |
| Operator work (exports, timed observations, notes) | 12:29 | left out | 19% |

Looking around during a wait counts as waiting. The operator reads faster than a person. If reading and deciding took twice as long, waiting would still be about 55% of play.
