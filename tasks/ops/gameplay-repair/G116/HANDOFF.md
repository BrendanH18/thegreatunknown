# G116 · Moon departures from Jupiter

The refusal now suggests docking at Stormwatch, choosing **Service ship**
and **Quote high orbit**, then checking the route again. It only does this
for Callisto and Ganymede, on a priced shortfall beyond a refill, in a
safe bound orbit below the moons where the existing lift check also fails
to find enough speed for escape. A low tank alone can fail that check
even in high orbit. The hint does no trajectory search and leaves the
quote, mission, station, reserve, jump and Sandbox refill decisions intact.

## What the pilot sees

Before the change, the [ordinary release](../G16/evidence/ordinary-release.json)
gave no alternative for any of the four moons. The ship had 17,953 kg
after moving clear. Main engine 3 offered 6,645 m/s after margins.
Callisto needed 11,960 m/s, Ganymede 12,330, Europa 13,250 and Io 14,930.
The higher prices reported by OP53 also occurred in a separate full-tank
parking orbit at 4,195 km altitude. With the default test heading at
`arrivalTime + 12000`, all four needed 20,440–21,400 m/s.

The active Stormwatch–Shepherd mission puts “Dock again at Stormwatch”
on the HUD after ordinary release. Without that assignment the earned
drive leads to an objective of jumping away and back to Sol. The Survey
guide also suggests returning by jump in that state. Its separate lift
advice for pilots still funding a drive depends on the selected survey.
None of these tells a pilot reading the refused moon quote how to get
the lift.

In a production Chromium replay, both the [320 × 568 Callisto refusal](Callisto.png)
and [1280 × 720 Ganymede refusal](Ganymede.png) fit fully with Engage
disabled. The phone used a copy without the active mission and with
Callisto selected. On the laptop I restored the original flight, followed
the advice through Guided approach, Capture and Service ship, then
[confirmed the lift](Quote.png). It charged 500 kg and released the ship
6,000,000 km above Jupiter. The [new Ganymede quote](Lifted.png) enabled
Engage at 5,736 m/s with 1,209.72 kg projected to remain. The mission
still pointed to Shepherd. In that capture the station confirmation
always says to plan a transfer to Saturn. The lift itself requires no
mission.

## Integrated directions

The lead changed the confirmation to point to Autopilot → Fly to…
for the next transfer. The Saturn mission keeps its specific goal.
All 57 station panel checks passed on Boat `bx_hy83yh5x` across Chromium,
Firefox and Linux WebKit. The [portrait phone](../lead/lift/webkit-high-orbit-320.png)
and [landscape phone](../lead/lift/firefox-high-orbit-568.png) show the
revised message with the same fixture as [G24](../G24/HANDOFF.md).
The delay before Confirm departure enables is intentional.

## Limits and verification

The [earned high orbit](../G16/evidence/high-orbit.json) yielded ready
quotes for Callisto and Ganymede at both stock and maximum engine levels.
In temporary checks I also reseated the serviced ship at 24 epochs
19 days apart from the G16 berth and used the actual tug planner and
17,500 kg release budget. Both outer moons priced successfully at all
24 with engine 3. Europa and Io failed there and at another 24 departures
517 days apart starting at the Sandbox Jupiter epoch. Europa needed
6,840–6,870 m/s and Io 8,340–8,370 against 6,552 available after margins.
These samples do not establish impossibility from other orbits. The
browser replay stopped at the new quote. The existing Jupiter advice
tests flew both outer moon trips to capture.

On Boat `bx_53j3zrad` with the source delta through `8cafc5ee`, all 112
tests passed across jumpReserve, jupiterAdvice, moonPass, missionBrief
and campaignHint. Full typecheck, scoped ESLint and Prettier, Vite bundle
and all three temporary Chromium checks passed. No native device or
account checks. Boat deletion confirmed by 404.
