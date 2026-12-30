# G03 · Return to Sol

Earth's rotating longitude used to set the return plane. Meridian stays
in the inertial plane of the coastal dawn opening. At later epochs
`earthArrival` advances that opening's position, velocity and attitude
around its orbital normal and puts the ship 20 km along the orbit ahead
of the collar. This keeps the station in visual range, beyond the 1 km
piloting zone. The ordinary two burns, final approach and explicit capture
still apply. No changes to elapsed time, fuel accounting, station motion,
restoration, save formats or other systems.

## Evidence

On Boat `bx_cys6hwx3` at `28e6e9c2` plus the scoped edits, the stock
engine had 1,815.71 m/s available with 3,054 kg of fuel. The test sampled
96 departures spaced evenly across a sidereal day, starting 60 seconds
after the opening. The existing meeting checks repeat each quote, verify
the rocket equation, check clearance and confirm the 160 m staging pose.

| Fuel after jump | Affordable immediately before | Affordable immediately after | New transfer cost |
| --- | ---: | ---: | ---: |
| 3,054 kg | 4/96 | 96/96 | 5.391 kg |
| 17,500 kg | 26/96 | 96/96 | 13.991 kg |

The two burns totalled 2.6282 m/s. The 25 m/s approach reserve remained
aboard. In a temporary probe, both tanks still had 96/96 affordable
quotes after 3,000, 6,000 and 86,400 seconds of two-body coasting.

Eight additional simulation runs used the Exploration flight fixture
with 3,054 kg. At 60, 43,200.25, 31,557,600 and 1,000,000,000 seconds
after opening, coast 6,000 seconds at each of 100× and 1,000×. Check
range every tick and price at the start, midpoint and end. The observed
range was 19,993.72–20,006.80 m at 100× and 19,999.99–20,000.00 m at
1,000×. All eight restored a checkpoint, confirmed the quoted debit,
flew guided approach, captured with 3,014.94 kg left and serviced to
18,000 kg. These probes began at insertion with the observed post-jump
balance. They did not replay the preceding Moon survey in the browser.

Type checking and scoped ESLint and Prettier checks passed. The following
selection passed 181 tests in 21 files. The Boat was deleted after the run.

```sh
pnpm exec vitest run src/flight/arrival.test.ts src/flight/journeyOrbit.test.ts \
  src/physics/meeting.test.ts src/physics/ports.test.ts tests/m5-travel \
  tests/m5-pairs/flight.test.ts tests/m5-binary-flight tests/m6-progress \
  tests/m6-destinations tests/m6-guide tests/portJourney.test.ts \
  tests/portSafety.test.ts tests/stationPayload.test.ts tests/landingJourney.test.ts \
  tests/flightCheckpoints.test.ts tests/surveyJourney.test.ts tests/autopilot/transfer.test.ts
```

## Bounds

The exact opening epoch retains the original 160 m approach for new
flights and shared Earth starts. A jump at that identical clock reading
would also use the local approach. Saved orbits remain where pilots left
them. This change cannot rescue a previously stranded ship or guarantee
service with an empty tank. A powered manoeuvre or prolonged numerical
flight can change the separation. The lead owns integrated browser
verification and independent review.
