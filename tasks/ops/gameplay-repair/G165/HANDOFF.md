# G165 · Keep Galaxy through the Triton coast

28 December 2026 UTC · OP105 · Base `1f132931` · Boat `bx_55wge8y6`

The [controller test](../../../../tests/driveReserve.test.ts) reproduced
the loss of Galaxy after Cut on this base. The strip changed from
“Coast clear · Check jump fares” to “Climb clear of terrain and air”
and then “Scan at 1× for a new reading”. The ascent estimate counted
the ship's vertical speed towards orbital speed. It now uses the
component along the launch heading, including retrograde rotation.
The total speed still counts for the energy minimum.

After that correction a second switch to Scan came 7.45 s after closing
the panel on Triton, at 175 km altitude. The usual 5 km limit also
interrupted the Moon, Mars and Io flights. A rising vertical coast with
a fitted drive can now keep the paid route above that limit if the
unpowered arc falls back to the surface within this world's sphere of
influence. The [mission checks](../../../../src/game/missionBrief.test.ts)
cover a planned burn, an affordable assisted launch and a clear survey
orbit. No fuel costs, controllers or mission proofs changed.

## Seed 1 · Exploration · Two bearings

Land, Scan, Collect and file First light. Accept Two bearings and buy
Jump drive 1 on the pads. Launch, choose Level and full throttle at 6 m,
wait 3.2 s after Up reaches 600 m/s, then Cut. Coast to the displayed
171 km Pad gap and close the panel at 1×.

| Triton site | Launch fuel | Time from Cut to Close panel cue | Fuel at quote |
| --- | ---: | ---: | ---: |
| 0°, 0° | 2,264 kg | 264.98 s | 1,010.00 kg |
| 0°, 0° | 2,387 kg | 265.61 s | 1,116.54 kg |
| 35° S, 120° E | 2,264 kg | 265.01 s | 1,009.75 kg |

The permanent regression finds the lowest whole kg offer at 0°, 0°.
It checks each tick through Level, Cut, Coast, Close panel and another
15 s of Galaxy on all four worlds. Temporary Boat runs varied the site
and fuel and watched the Triton strip for 30 s more. Each quote to
`hyg/16496` was unblocked at 500 kg with a second fare left.
Delaying Cut to 4 s in the 2,264 kg equatorial run left 966.49 kg.
The strip switched to “Cut thrust · Low fuel” during the overrun and
kept “Low fuel · Check saved flights” through panel closure.

## Checks and limits

All 532 tests in 30 files passed with
`pnpm exec vitest run src/game src/ship/landingPilot.test.ts tests/{driveReserve,surfaceSurvey,surveyJourney,stationPayload}.test.ts`.
This includes both bearings on Enceladus, Miranda, Mimas and Deimos.
All three TypeScript checks passed. ESLint with zero warnings and
Prettier passed for the three TypeScript files. Their Git blob IDs
matched the worktree after the probes.

The Triton checks cover guidance and quotes. They do not confirm a
jump or test a browser, live account or service.
