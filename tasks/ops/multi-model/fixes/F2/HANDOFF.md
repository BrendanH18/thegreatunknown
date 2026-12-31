# F2 · Manual Moon course

Every fuel check allows 250 kg for steering plus 5 kg per planned turn.
At 250 kg the shorter departure shifted the correction point 35.9 km,
or 62.8 km after coasting at 100×. Both measured paths use the original
35 km and 2 m/s limits.

Orbit explains the [wide first pass](shots/webkit-earth-1440.jpg),
[refuelling after capture](shots/webkit-moon-orbit-844.jpg) and
[sample pass](shots/webkit-moon-lowered-390.jpg). Only a live quote
confirms an [Autopilot alternative](shots/webkit-lesson-390.jpg).

## Boat flights

Before repair, using 73.42 or 220.26 kg to steer blocked departure. Changing
fuel checks alone still lost the correction at 244.73 kg. All seven flights
below stayed bound for another orbit. The first five used real controls
and collected dust. Two probes started exactly 250 kg short.

| Steering (kg) | Coast | Low × high altitude (km) | Fuel left (kg) |
| ---: | ---: | ---: | ---: |
| 0 | 1,000× | 297 × 6,342 | 2,194 |
| 0 | 100× | 297 × 6,300 | 2,198 |
| 73.42 | 1,000× | 301 × 6,321 | 2,172 |
| 244.73 | 1,000× | 296 × 6,272 | 2,114 |
| 244.73 | 100× | 296 × 6,230 | 2,118 |
| 250 | 1,000× | 296 × 6,271 | 2,113 |
| 250 | 100× | 296 × 6,229 | 2,116 |

Four Autopilot probes reached 107–108 km lunar orbits after the lesson,
an upgrade, a missed window and 251 kg spent.

## Checks

Type checks, ESLint, Prettier, bundle and 30 unit tests passed, including
11 course cases covering wrong orbits, upgrades and insufficient fuel.
Chromium and WebKit passed 22 draft, onboarding, planner and chart checks
combined. One WebKit chart failed during a rebuild and passed on rerun.
Both showed all four final messages without overflow at 1440×900, 390×844
and 844×390.

Both browsers flew all four burns, collected dust and verified the autosave
and export with 2,194 kg left. A browser closure and SIGTERM interrupted
earlier runs.

Untested here were physical phones, landing and the full suite.

Outside the card, changed `tests/m6-lunar-plan/course.test.ts` and quoted
lines in `tests/m6-moon/draft.pw.ts` and `tests/m6-onboarding/burn.pw.ts`.

## Proposed README text

You can use up to 250 kg to steer. The first burn aims wide of the Moon.
The second closes the gap. This course ends in orbit. Before landing,
refuel at **Flights → Space stations → Far Lantern**.
