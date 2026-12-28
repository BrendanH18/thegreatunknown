# G109 · Dust on a modest ellipse

Code and [regressions](../../../../tests/m6-progress/affordableDrive.test.ts)
are in `c1299ad9`. I reproduced OP48 with the first survey, sample and
Shield 1 purchase earned in The Great Unknown. The fixture then placed
the ship at World 2's 560 km low point on seed 47 with 475 kg and
eccentricity 0.09. The guide said to fly only under 86 m/s. Change
altitude refused at 595 m/s with 336 m/s left.

The cockpit and Survey guide now compare the descent budget against
Autopilot's ideal cost of changing altitude and circularizing from
either apsis. The calculation moved unchanged into Kepler and needs
only scalar arithmetic. It does not run a quote or propagate a flight
on each tick. Keep the live quote when the ideal cost fits or the orbit
is circular by Autopilot's Coast rule (eccentricity below 0.0001).
Otherwise check the single brake, including the 25 m/s steering margin
and the fitted fare. The 60 s delay can span at most 1% of the orbit.
At eccentricity 0.04 on the same seed, the period was too short and
both guides pointed to saved flights.

## Flight checks

The regression coasted to apoapsis and entered the displayed negative
Prograde value at T+60 s. Execute next burn cut thrust automatically.
After coasting to periapsis, the pilot traded the shield before scanning,
collected dust, bought Jump drive 2 and paid 250 kg to reach Sol.
The test verifies the resulting Earth orbit record. A temporary
instrumented version repeated the flight on the following starts.

| Seed | Low point (km) | Eccentricity | Fuel (kg) | Prograde (m/s) | Reached (km) | Fuel at Earth (kg) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 47 | 560 | 0.09 | 475 | −29.8 | 449.94 | 179.67 |
| 47 | 560 | 0.09 | 340 | −29.8 | 449.94 | 45.58 |
| 47 | 560 | 0.08 | 475 | −30.0 | 449.91 | 179.37 |
| 47 | 560 | 0.06 | 475 | −30.3 | 450.16 | 178.91 |
| 47 | 560 | 0.055 | 475 | −30.4 | 450.13 | 178.76 |
| 42 | 550 | 0.003 | 325 | −23.2 | 450.15 | 40.07 |

With 475 kg on that seed 42 ellipse the guide kept Change altitude.
It flew under budget and left over 350 kg. With 325 kg the computer
would still engage, but flying that descent left less than one fare.
The circular descents and G104's long-ellipse tests also passed.

## Verification and limits

On Boat `bx_kaj2zspk`, 679 tests passed in 37 files with
`pnpm exec vitest run src/game tests/m6-guide tests/m6-progress src/ui/jumpReserve.test.ts tests/autopilot/jupiterAdvice.test.ts src/autopilot/orbital.test.ts src/physics/kepler.test.ts src/ui/autopilotPrograms.test.ts`.
Typecheck, ESLint and Prettier on the changed files and the Vite bundle
passed. Vite warned about chunks above 500 kB. All six tested source
and test blobs matched the local commit. I deleted the sandbox and
confirmed a 404 at 12:27 UTC.

The ideal cost excludes trim and perturbations. Pilots still need the
live quote for Change altitude and a fresh check of Pe after braking.
These were simulation tests with a constructed World 2 starting orbit.
The fixture replaced the scene switch, applied the accepted fare to
the Sol insertion and verified the flight history. No browser, docking,
live service or hardware checks were run. The lead owns integration
and independent review.
