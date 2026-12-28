# G155 · Mission guidance after OP98

Base `5cc529b7` · Boat `bx_4nj25u9c` · 28 December 2026 UTC

- Before recommending saved flights, price the Level climb and check
  the available Jump drive purchases in order. Use the actual trade-in
  balance and the engine left after the exchange. A new round trip
  allows for two arrivals and a first visit to the outward planet.
  The return to the mission system from elsewhere needs one fare.
- On a small airless moon with no room for assisted ascent and no drive,
  guide the first reading in free flight. On a rising coast that clears
  the terrain, keep the Service or Galaxy instruction through panel closure.
- No changes to controls, prices, service, progression or saves.

## Flight evidence

A temporary Boat probe used seed 1, a practice approach, the stock
Exploration controller, gear and scanner. Set fuel to 18,000 kg on
support, survey, accept Two bearings, then follow the displayed climb.
All sites were at longitude 0°. Each first reading reached the tracker.

| Site | Up at Cut | Pad gap for scan | Height recorded |
| --- | ---: | ---: | ---: |
| Enceladus 30° S | 100 m/s | 3 km | 3,414 m |
| Miranda 15° S | 100 m/s | 3 km | 3,426 m |
| Mimas 0° | 30 m/s | 3 km | 3,115 m |
| Deimos 15° N | 3 m/s | 89 m | 112 m |

Deimos was still settling at the initial 220 s timeout. A longer run
reached support. Its launch stayed in Rate. The other three used Level
and full throttle. These flights cover the first measurement only.
They do not establish a safe orbit or a second bearing. Climb estimates
still depend on prompt control changes. Returning to Sol brings the ship
to Earth and leaves any onward transfer to the pilot.

## Checks

The regression cases compare the strip and mission board, including
actual survey rewards, upgrades and trades. The Moon panel check uses
telemetry samples. G156 covers paid travel separately. No browser run.

`pnpm exec vitest run src/game src/ship/landingPilot.test.ts tests/{surfaceSurvey,surveyJourney,stationPayload}.test.ts`
passed all 520 tests in 29 files, including 55 mission brief tests.
`pnpm run typecheck`, ESLint with zero warnings and Prettier passed.
The two tested files matched the local Git blobs after removing the probe.
