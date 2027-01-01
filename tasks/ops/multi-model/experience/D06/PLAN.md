# D06 · One named next goal

Numbers from O1, O4 and O1-mars unless marked.

## 1. What the player sees

**Objective line.** Label `Next`, one line, same words on phone and desktop. The first unfinished row whose condition holds wins.

**Earth start**

| Next | Shown when | Can this ship do it? |
| --- | --- | --- |
| Opening: scan and dust at Earth, then the Moon | As now | Yes |
| **Walk on the Moon · Missions** | In lunar orbit, dust collected, no lunar sample | After refuelling. O1 arrived with 4,178 kg. Below 9,000 kg: **Refuel at Far Lantern, then walk** (2,085 kg) |
| Return to Earth orbit | As now | Yes, after service |
| **Buy Jump drive 1 · Upgrades** | No drive | 2 data + 1 resource. If short: **Jump drive 1 needs 1 more data** |
| **Two bearings · Missions**, then **Sea trials** | Under 5 merit | Yes, from orbit |
| **The long way home · Missions** | At Earth, drive, 5 merit | Two jumps, 900 kg |
| **Station to station · Missions** | 2 merit. Elsewhere: **Return to Sol first** | From a full tank: 3,979 of 6,107 m/s |
| **Fly to Mars · Refuel at Meridian first** | All above done | 5,545 of 6,107 m/s. About 1,100 kg left, then Aster Vale refuels |

With nothing left, today's "Explore another world" stays. Mars is last: O1-mars was still on approach after 14½ minutes, mostly waiting. Leave Jupiter out until O11 reports. By my arithmetic no engine reaches it from Earth after margins.

**The Great Unknown**

| Next | Shown when | Can this ship do it? |
| --- | --- | --- |
| Opening: scan, dust, Jump drive 1 | As now | Yes, 4 data + 2 resources earned |
| **Survey a second star · Galaxy** | Drive bought | 500 kg |
| **Two bearings · Missions** | Second world scanned | Yes |
| **Return signal at Shoals · Missions** (the pilot's own name) | 3 merit | 500 kg. Reaches Navigator |
| **The long way home · Missions** | 5 merit | 900 kg |
| **See Earth · Refuel at Meridian** | Above done, or under 1,800 kg with one fare left | One fare. Only Sol has stations. From source, not flown |
| Earth's Moon, station and Mars rows | In Sol | As above |

**Either start:** **You can land on World 1 a · Missions**, when the planet below has a suitable moon and the tank allows the trip and one fare after it. O4 arrived with 4,774 kg and was back in orbit with 2,639. The atlas can't say which stars have such a moon, so never send a pilot to look for one.

**Survey guide.** Same goal as title, then cost and what's missing. Today it can say "Review Jump drive 1" while the objective says the Moon (`O2/30-guide.jpg`). Fuel and safety come first.

**Filed report.** Above the ticked steps. For `O1/69-expedition-lead.jpg`, with 4,181 kg:

> 9 merit to Fellow
> **Next jobs**
> **Two bearings** · Ochre · +3 · *Two scans, one short coast* · [View]
> **Station to station** · Earth · +6 · *Jump 320 kg, then refuel at Meridian* · [Find Sol in Galaxy]

Two here at most, one elsewhere, accepted on arrival. Phones open this report instead of the list (`O4/44-phone-navigator.jpg`).

**Board rows.** Phones show each job's first step, desktop hides it, and some read the same. Use:

- First light: Scan and collect dust
- Two bearings: Two scans, one short coast
- Sea trials: Dock and fit an instrument
- Ground truth: Land and walk to two sites
- Special delivery: Land, walk, then dock
- Second camp: Land at a new site and walk
- Station to station: Dock at two stations
- Return signal: Go back and scan
- The long way home: Jump, survey, come back

Add "· refuel first" when the existing check says so.

**Unlocks**, added to existing messages:

- Purchase: "Jump drive 1 · Opens The long way home at Earth · +8". Below 5 merit: "The long way home opens at Navigator · 3 merit to go".
- Rank: "Surveyor · Opens Special delivery, Second camp and Station to station".

**Wandering.** Nothing is accepted or targeted for the pilot. Nothing expires, chimes or pops up. The line goes quiet when they pick another target, plan a burn or use Autopilot. **Not now** in the guide hides a goal until the next report, purchase or system. **Settings → Suggest next goals** turns all of it off. Warnings stay.

## 2. Smallest version

Board row text, **Next jobs** under a filed report, unlock messages, and four goal lines in place of "Explore another world": Jump drive 1, The long way home, Station to station, Mars.

Leave out the Moon walk line, landable moons, the Great Unknown list, **Not now**, the setting, and Station to station while docked, because saves need a new docking.

## 3. Where it goes

- New `src/game/nextGoal.ts`: a pure function reusing `missionOffers`, `returnRoute` and `leastTransfer`.
- `flight/missionOffice.ts:44`: clears the line when no job is active. Compute the goal there after a purchase, docking, arrival or target change, never per frame.
- `core/contracts/runtime.ts`: optional `suggestion`, shown by `ui/index.ts:821` after warnings, job and fuel.
- `missionBrief.ts`, `missionTools.ts`, `missionPanel.ts` and its CSS: rows and next jobs.
- `missionTracker.file`, `game/index.ts`: unlocks. `campaignHint.ts`: guide.

No save change. `journal.objective` keeps its exact completion text, which old and cloud saves use as proof of the return to Earth. Goals are derived, never stored. The setting stays on the device.

## 4. What could go wrong

- **A goal the ship can't reach.** The cheap estimate can only rule trips out, so each line leads to a real quote.
- DECISIONS.md: "Count the landing, the air and the fuel aboard before offering a mission."
- "A route selects a destination and leaves jump approval with the pilot", who "can explore without a job". Both kept.
- AGENTS.md: "Preserve … each start's opening objectives". The Moon walk line comes before the return. Ask the owner.
- D09's merit changes would reorder the goals.

## 5. How to know

- Run O1's and O4's exports through `nextGoal`. `save-2368` gives The long way home, `save-3172` the return to Sol.
- Fly each row once from a stock ship. Check old saves and both phone orientations.
- Someone files a report. Do they know what's next? Does a wanderer feel nagged?

## 6. Whether to do it

Yes, smallest version first. The jobs exist: at 38:55 O1 had the merit and the drive for The long way home, and nothing said so. It won't fix waiting or worlds that look alike.
