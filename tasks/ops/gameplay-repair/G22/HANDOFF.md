# G22 · High orbit from Stormwatch

Pass `'highOrbit'` as the sixth argument of `planMeeting` at a verified
Stormwatch berth. The planner checks the physical seat, full 18,000 kg
tank and ordinary state and orbit gates. G23 verifies the actual call
record and owns confirmation. The quote sets `highOrbit: true`, omits
`tow` and charges 500 kg. Existing rendezvous prices are unchanged.

The station carries the tug and ship along the rotating port axis at
1 m/s from the 8.4 m seat to the 160 m staging point. This constrained
pull takes 151.6 seconds and stays below every moon's protected band.
The quoted delta-v covers the two tug impulses from staging to a
6,000,000 km circular altitude in the same plane. The planner propagates
the half ellipse, checks its endpoint against the analytical position and
velocity and sweeps it against the station, moons and Jupiter's limits.
It tries up to 24 phases within one station orbit. Waiting at the berth
and the pull both count towards quoted elapsed time.

## Boat verification

On `bx_yaq8tgxg` with the source at `722b0dbc` plus this change, 75 tests
passed across `tests/stormwatch.test.ts`, `src/physics/meeting.test.ts`,
`src/physics/ports.test.ts`, `tests/portJourney.test.ts` and
`tests/portSafety.test.ts`. Project typechecking, scoped ESLint and
Prettier checks passed. The new tests replay the burns, exercise invalid
states, check 20 epochs and request real Saturn quotes at engine levels
0 and 3. At TDB 26,724,220 the immediate ascent passes within 3,762 km
of Europa, inside its 9,724 km sphere of influence. Waiting about 2,839 s
at the berth clears that crossing.

A separate stock-engine flight simulation from TDB 21,086,220 reached
Saturn in 393,623 ticks with 1,143 kg left and obtained a Shepherd tow
quote. That probe applied the high-orbit quote directly to the ship.

A temporary integration probe used G16's v7 `stormwatch.json` and the
G23 `portControl.ts` work in progress copied around 04:51 UTC. It restored
and verified the berth, issued `quoteHigh` and `confirmHigh`, then checked
the saved high orbit. Departing at TDB 162,520,877.079568, the tug delivered
12,060.107 m/s and released the ship at 164,087,428.419623 with 17,500 kg.
The level 3 autopilot reached Saturn in 460,672 steps with 1,135.458 kg.
The confirmed tow, guided approach and capture at Shepherd left 1,105.970 kg.
The saved circuit held both docking proofs, with the second at TDB
845,829,626.580629. The restored ship passed berth verification.

These are simulation results. The combined probe exercised the flight
commands without a browser. Recheck the released controls on the final
integration. The two-body assist uses instantaneous burns. A cleared
ascent does not guarantee every subsequent interplanetary transfer.
