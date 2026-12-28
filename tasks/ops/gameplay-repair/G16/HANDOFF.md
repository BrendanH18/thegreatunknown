# G16 · Stormwatch to Shepherd

> **Later changes**
> The screenshots predate the updated duration and Fast control.
> The offer now warns that the trip can take over two hours and explains
> how to shorten a long coast.

Station to station is an optional local job. First light on Earth or Sea
trials at Jupiter pays the two merit needed to see it. In Sol, visit Jupiter
and open Missions while unberthed with room in the report log. Accept before
capturing Stormwatch. The job records two fresh station calls in order,
Stormwatch and Shepherd, and pays six merit on filing. A return visit to
Stormwatch leaves the first proof intact. No new acceptance or save rules.

## What went wrong

An ordinary release from Stormwatch leaves even a fully upgraded ship too
deep in Jupiter's gravity well. The ideal impulse to just reach the sphere
of influence is about 9,317 m/s there. Engine 3 and a full tank give about
6,729 m/s before margins. After Depart and Move clear, the flight computer
asked for 10,850 m/s in Exploration and 9,630 in Sandbox, with 6,645
available. The local tow at Shepherd cannot help a pilot still at Jupiter.

The offer now explains the lift, fuel charge and time commitment. After
capture, the HUD guides service and confirmation. After an ordinary release
it sends the pilot back to Stormwatch when even an ideal periapsis burn
cannot reach the sphere of influence. The Target Saturn action returns once
that obstruction clears. The flight computer still decides affordability.

## Exploration journey and integration checkpoints

Controlled game simulation on Boat, seed 1, starting a new Earth flight on
`722b0dbc`. Filed First light after scanning and collecting orbital dust.
Bought Jump drive 1, visited HYG 57, 400, 435 and 442, surveyed and collected
at each, then bought Engine 1 through 3 with the earned data and resources.
Jumped back to Sol. Docked and serviced at Meridian. Used Autopilot to Mars,
arrived with 1,135 kg and took the local tow to Aster Vale. Captured, serviced,
departed, moved clear and flew to Jupiter. No injected upgrades, fuel or
mission proofs. The outbound run resumed the saved berth with G22
(`f3e78a68`) and G23 (`fda03dc4`) source over the same base.

| Exploration record | Action or observed state |
| --- | --- |
| [Jupiter arrival](evidence/jupiter-arrival.json) | 1,150 kg left. Accept Station to station. Open Flights → Space stations → Quote transfer → Confirm tow. Use Guided approach and Capture, then Service ship. |
| [Stormwatch](evidence/stormwatch.json) | First call recorded, 18,000 kg. Reopen Space stations → Quote high orbit → Confirm departure. The tug advances about 18 days and charges 500 kg. |
| [Ordinary release](evidence/ordinary-release.json) | Alternate branch from the berth. Depart → Move clear → close leaves 17,953 kg and the refused estimate above. Dock again to request the lift. |
| [High orbit](evidence/high-orbit.json) | Free flight 6,000,000 km above Jupiter, 17,500 kg. Reloaded. Autopilot → Fly to… → Saturn estimated 5,810 m/s, 21.4 years and 1,100 kg remaining. Engaged and flew through capture. |
| [Saturn arrival](evidence/saturn-arrival.json) | 1,135 kg left. The local transfer needed 17,566 m/s with 841 available. Quote transfer → Confirm tow at Shepherd, then Guided approach → Capture. |
| [Shepherd](evidence/shepherd.json) | 18,000 kg after Service ship. Both calls recorded, ready to file. The earlier 1,106 kg at capture was a live reading without a separate record. |
| [Filed](evidence/reported.json) | Filed for +6 merit, Navigator. Reloaded with no active mission. |

The JSON files are raw version 7 FlightRecords for test fixtures. Supply the
record from the test archive's `read` and call `passage.exchange` with
`kind: 'load'` and a Sol header (seed 1, revision 1, time from
`voyage.snapshot.time`). All seven round-tripped through JSON and
`verifyFlight`. The arrival, ordinary release, berth, high orbit and filed
checkpoints also went through passage load. These captures do not test
autosave timing, account sync or browser import.

## Sandbox and alternatives

Started at Jupiter, accepted Sea trials, captured, serviced, fitted the
Spectrometer, departed and filed for +2. Accepted Station to station,
captured again and reproduced the refusal after ordinary departure. Followed
the recovery advice, docked again, serviced, quoted and confirmed high orbit.
The estimate was 5,810 m/s and 13.3 years. Arrived with 1,139 kg, confirmed
the local tow, captured Shepherd with 1,111 kg, filed for +6 and verified.

Earlier controlled runs also completed the Sandbox circuit by raising orbit
to 400,000 km then 850,000 km with Sandbox service between burns and before
transfer. An already-assigned Exploration pilot could jump out and back,
then travel via Meridian and Aster Vale. That run sampled a successful
Mars departure after 22.57 simulated years of waiting. This was a sampled
window, not a minimum. The high orbit option avoids both detours.

## Coverage and limits

- Temporary Vitest probes adapted the station payload fixture. They drove
  the real progression, station commands, flight computer, simulation steps,
  mission tracker and save verification with mocked presentation, account
  and audio. Both outbound journeys passed again on the G22/G23 sources
  above. The 21.4-year leg alone corresponds to roughly 1 h 53 min at
  continuous 100,000×. The probes advanced game ticks without wall-clock
  waits. Other launch dates and engine levels may give different estimates.
- All 55 tests in missionBrief, missionTracker, missionProof and
  mission-routes/returns passed. Scoped Prettier and ESLint and full
  `pnpm typecheck` passed.
- A temporary Playwright mission panel fixture used board data from the
  restored flights. All 18 serial checks passed in Chromium, Firefox and
  WebKit at 1280 × 800 and 390 × 844 with touch. See the
  [offer](evidence/jupiter-arrival-390.png),
  [berth](evidence/stormwatch-1280.png) and
  [recovery](evidence/ordinary-release-390.png) captures. The browser
  checks covered the mission panel only. Station button labels match G24
  (`8a93e3da`). Whole-game browser flight and integrated station UI
  remain with the lead.
