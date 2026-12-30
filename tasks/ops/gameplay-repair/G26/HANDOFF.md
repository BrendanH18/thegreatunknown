# G26 · Fly from Stormwatch to Shepherd

> **Later changes**
> The berth now has [separate actions](../G27/HANDOFF.md). The lift
> notice explains that there is no station in high orbit. Arrival times
> and fuel in the route preview are estimates.

Run the [browser journey](../../../../tests/m6-onboarding/stormwatch.pw.ts)
in the optional onboarding suite on Boat.

```sh
pnpm run bundle
pnpm exec playwright test -c tests/m6-onboarding stormwatch.pw.ts --project chromium
```

The pilot starts in the [earned Stormwatch berth](../G16/HANDOFF.md).
The test supplies that record once through guest interruption recovery.
The game writes every subsequent save. The [lunar clock](../../../../tests/lunar/clock.ts)
advances animation timestamps by up to eight ticks per frame. The pilot
uses the HUD and keyboard, and the flight computer sets warp, flies the
burns and chooses when to brake.

## Observations

The final test passed in 9.5 minutes at 1152 × 736 on `3087607f`.
The production bundle, full typecheck, scoped ESLint and Prettier passed
on Boat `bx_f3pjx43d`. Screenshots in this section are from that run.

The [lift review](quote.png) shows 18 d 03:09:12 elapsed and a 500 kg
cost. After confirmation and reload, Jupiter altitude reads 6.000 Gm
and the tank shows 17,500 kg. The [Saturn route](route.png) needs 5,810 of
6,627 m/s and estimates 1,100 kg left after margins. Arrival is 21.6 years
from the quote, including the wait for the departure burn.

At 100,000× the pilot clicked **Fast-forward transfer coasts**,
cancelled with the slower arrow and pressed `]` to enable Fast again.
The ship [returned to 1×](departure.png) while aligning, with 89.9 s
to ignition and a 298.3 s burn ahead. The computer [resumed Fast](outbound.png)
without another keypress. The tank then showed 2,750 kg.

The [arrival at Saturn](saturn.png) left 1,135 kg and 841 m/s available.
The high point of the orbit was 1,946,210 km, above the estimated
1,648,451–1,802,890 km. The low point matched at 3,494 km. The
[station quote](tow.png) showed 17,566 m/s needed and offered a free tow.
The [guided approach](approach.png) enabled Capture with 1,106 kg left.
Both capture and [service](serviced.png) saved at Shepherd, the latter
with 18,000 kg and all five surveys.

The pilot filed from the berth through the header's **Flights → Missions**.
The save revision advanced. Reload returned to the full tank at Shepherd
and the [saved report](reported.png) listed both calls in order. The pilot
had advanced from Surveyor with two merit to Navigator with eight, with
no active mission.

## Separate checks

The initial version ran the entire route in 11.8 minutes on `50456a74`.
It reached the same Saturn orbit and left the serviced berth before filing.

A shorter browser run started from the
[G16 Saturn arrival](../G16/evidence/saturn-arrival.json). It took the
tow, guided the approach, captured, serviced, reloaded at Shepherd,
departed, moved clear and filed from free flight. The report and eight
merit survived another reload. A separate check from the
[serviced berth](../G16/evidence/shepherd.json) filed without departing.
Both used the game sources from `50456a74`.

At that berth the HUD header and station panel each offered **Flights**.
The header opened the menu with **Missions**. The station button opened
the save menu. The test uses the header while berthed. The subsequent
G27 update labels the station button **Saves** and
adds direct mission access. This run predates that change.

Coverage is limited to one Exploration departure in desktop Chromium
with Low graphics, software rendering and local guest saves. The Boat
was deleted after evidence retrieval.
