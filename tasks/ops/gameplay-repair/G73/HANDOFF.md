# G73 · Fuel advice on arrival

Implemented in `abefec01` on `94ca57b2`. Transfer quotes now retain the
solver's fuel flag when a required correction, climb, orbit raise or
capture costs more than the available budget. The lead approved the
related changes in `transfer.ts`. The same-parent decision belongs to
G74. Flight decisions, costs and service eligibility are unchanged.

## Evidence

Before the fix, a Mars pass at 280 km periapsis and 4,000 m/s excess,
quoted an hour before periapsis, produced **Staying at Mars needs
1,497 m/s · 1,100 m/s left** without `needsFuel`. The same flight
computer draft now carries the flag. With a Sandbox journal the advice
reads **Flights → New & saved flights → Service → Refuel.** Exploration
offers no station on this unbound approach.

The [advice tests](../../../../src/ui/jumpReserve.test.ts) also check
a priced climb clear of Mars (109 m/s with 70 left), a solar correction
(26 m/s with 7 left), and no fuel suggestion after the pass or too late
to climb. The [lunar tests](../../../../src/autopilot/arrival.test.ts)
separate raising an unsafe orbit from skipping an optional trim. On
the [Moon return](../../../../src/autopilot/transfer.test.ts), 300 kg
covers the push alone. The refusal including its required allowance
keeps the flag at 295 m/s needed and 215 left.

## Verification and limits

Boat `bx_8mxyhfq5` ran the following checks with the prepared dependencies.
Deletion completed at 08:50 UTC on 28 December 2026.

- `pnpm exec vitest run src/autopilot src/flight/autopilot.test.ts src/ui/autopilotPrograms.test.ts src/ui/jumpReserve.test.ts tests/autopilot` passed 423 tests in 14 files. The Moon return test passed again after adding its 300 kg assertion.
- `pnpm run typecheck`, ESLint with zero warnings and Prettier on the five changed TypeScript files passed.
- The tests use the flight computer and the UI advice function. Browser layout, activating Service and the combined G74 changes remain unverified here.
