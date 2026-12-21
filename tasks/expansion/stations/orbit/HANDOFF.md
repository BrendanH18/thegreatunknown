# Orbit · 21 December 2026

Implementation `f47a6644` on `706bfe56` supplies the [port orbit and
instruments](../../../../src/physics/ports.ts) and [focused tests](../../../../src/physics/ports.test.ts).

## Using the port

Construct a port once for the current Sol primary. `makePort` uses the real
Earth opening or Sandbox overlook, including Jupiter's 12,000 s delay.
Sample at the simulation clock for flight and separately at the presentation
clock for drawing. The two-body approximation trails the start by 160 m
of arc. The receiving lip is the origin. Positive Z is prograde, positive
Y is radial out and positive X is the orbit normal.

`readDock` measures centre-to-lip range and velocity relative to the
moving frame at the ship centre. Gap is the axial centre position minus
8.4 m. Positive closing goes in.
`aligned` combines centring with nose tilt. `warning` explains the first
failed capture check, including ordinary approach. Capture accepts roll.
The lead confirmed that a damaged ship with positive hull integrity may
dock for repairs.

`seatShip` constrains position, point velocity, full attitude and ship-axis
spin. It selects damp hold and clears the landed flag. The flight controller
owns zeroing controls, checking the active primary, excluding conflicts and
calling it again after each accepted tick aboard. It preserves all supplies.

After archive validation, call `verifyBerth` before exchanging flights.
The supporting call ends at capture. Reconstruct the seat at the later save
epoch. Position and velocity residuals must be below 1e−4 m and 1e−7 m/s,
relative spin below 1e−8 °/s and quaternion distance below 1e−8 allowing
either sign. A genuinely seated ship must also match roll.

## Boat checks

On `bx_7yw79evg`, all 78 tests in six suites passed, including 14 for
ports. Full TypeScript and targeted ESLint and Prettier checks passed.

```sh
pnpm exec vitest run src/physics/ports.test.ts src/flight/arrival.test.ts src/flight/journeyOrbit.test.ts src/flight/sandboxOrbit.test.ts src/ship/pilot.test.ts src/physics/ephemeris.test.ts
pnpm run typecheck
pnpm exec eslint --max-warnings 0 src/physics/ports.ts src/physics/ports.test.ts
pnpm exec prettier --check src/physics/ports.ts src/physics/ports.test.ts
```

All five real openings measured 160 m range and 151.6 m gap within
0.000001 m. The largest lateral offset from arc curvature was 0.0021 m
at the Moon. Initial relative speed stayed below 4e−12 m/s. Each ship
starts facing approximately 170° away from the required docking attitude.

An additional Boat probe checked JSON round trips and open-space admission
at nine epochs per port from launch through 1 billion seconds later. All
45 passed. The largest seated position and speed residuals were 2.37e−8 m
and 2.39e−12 m/s. The focused tests reject a one-tick mismatch at every
port. A second probe accepted 50 approaches at the inclusive capture limits
with an empty tank and 30% integrity. All 500 invalid variants were refused.

The lead owns verification of live approaches, save transfer, collision
recovery and departure. The station ignores third-body perturbations, while
the freely flying ship can drift under them. Future changes to canonical
starts must preserve or migrate the orbit used by saved berths.
