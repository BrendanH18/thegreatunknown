# G161 · Allow time to Cut on paid climbs

28 December 2026 UTC · OP101 F3 · Boat `bx_scjzrqqf` at `091365c1`
with the same source as the assigned worktree at `2477da30`.

The purchase and the launch with a fitted drive now price 3.25 s of
full throttle for Cut. That covers a 3 s reaction, the 0.2 s mission
strip refresh and input. The estimate charges the fraction of the last
second needed to reach the displayed speed. Rounding that up to a full
second had sent the Mars strip to Space stations 42 times during a
single burn. At the cue, check the real tank. A pilot who burns through
the fare still sees Cut and a fuel warning. Sandbox service and first
bearing estimates keep their previous allowance.

## Controller evidence

The [regressions](../../../../tests/driveReserve.test.ts) use seed 1 at
0°, 0° in Exploration. Land, Scan, Collect and file First light. Take
Sea trials on Mars and the Moon, or Two bearings on Io where there is
no station. Find the first whole kg offering Jump drive 1, set fuel on
support, buy it and verify the fitted drive needs the same minimum.
At 6 m Pad gap choose Level and full throttle. Check every simulation
tick through the cue and a further 3.2 s of firing. Cut, coast to the
displayed Pad gap and check the journey and Galaxy quote.

| World | Previous offer | New minimum | Up at cue | Pad gap | Left at quote |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mars | 3,350 kg | 3,495 kg | 1.000 km/s | 131 km | 1,028.80 kg |
| Moon | 1,625 kg | 1,729 kg | 300 m/s | 15 km | 1,013.51 kg |
| Io | 2,225 kg | 2,315 kg | 600 m/s | 81 km | 1,015.94 kg |

Each burn showed only Level then Cut. The quote to `hyg/16496` was
unblocked at 500 kg with enough for the return. A separate overrun on each world crossed
below 1,000 kg at 3.73 s, 3.45 s and 3.50 s after the cue respectively.
All three kept **Cut thrust · Low fuel** and withheld Galaxy after Cut.
Longer delays or extra time in Rate can still spend the reserve.

The previous 3,300 kg Mars case with Main engine 1 kept left 963.87 kg
after 3 s. At 3,450 kg the mission test still distinguishes keeping the
engine from trading it. At 2,650 kg the Relay and five merit allow drive
2 while a standard ship needs drive 3. The lead approved adjusting both
test loads.

## Checks and limits

525 tests passed in 30 files with
`vitest run src/game src/ship/landingPilot.test.ts tests/{driveReserve,surfaceSurvey,surveyJourney,stationPayload}.test.ts`.
All three TypeScript checks, ESLint with zero warnings and Prettier
passed. The three tested files matched the worktree by Git blob ID.
The minimum flights end at the quote. The existing 5,000 kg Mars case
paid both fares and restored at Earth. No browser or live service run.
