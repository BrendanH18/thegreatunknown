# Close approach and retreat

Call [createDockPilot](../../../../src/ship/dockPilot.ts) once per flight.
Before each 60 Hz step, sample the port and call `readDock` at the same
epoch. Pass both to `plan`. Set target hold for a returned aim and damp
hold for null. The solution and controls are borrowed. Pass them straight
to the ordinary pilot and commit propulsion once for the accepted time.
Reset on cancellation, capture or changing flights.

* Manual translates in port axes, even during a turn. Hold to accelerate
  and release to coast. Align uses the pilot's torque to point the nose
  along the corridor. It adds no translation.
* Brake matches all three relative speeds while selected. The pilot
  still chooses where to stop and whether to use Align.
* Approach always aligns, reserves braking thrust before correcting
  large sideways errors and settles at a 0.4 m gap. It keeps flying
  while ready. Only the separate Capture command can seat the ship.
* Retreat targets 30 m beyond the starting gap, or 30 m clear if already
  past the lip. It brakes if the ship travels farther and stays clear.
  Align is optional during Brake and Retreat.

The controller limits net thrust to one 1,500 N jet in any direction
so rolling the ship does not change stopping distance. The ordinary
pilot charges each active jet and torque couple. Keep this thrust value
in sync with [the pilot](../../../../src/ship/index.ts). The brake cue
uses current mass and inward speed. Lateral drift, gravity, spin and low
fuel can all change the stop. Flight owns contact response, safe capture,
range checks and the transition to and from the berth.

## Boat checks

Tested on `bx_vya67742` from `706bfe56` with Orbit's
[port implementation](../../../../src/physics/ports.ts) from `f47a6644`
copied into Boat. Integrate Orbit first. The [18 docking tests](../../../../src/ship/dockPilot.test.ts)
use the actual moving port, pilot and numerical orbit stepper.
`pnpm exec vitest run src/ship --maxWorkers=2` passed all 157 tests in
11 files. `pnpm run typecheck`, ESLint with zero warnings and Prettier
passed. The latter two checks covered both changed TypeScript files.

| Opening | First ready, simulated s | Fuel spent, kg | Gap after 30 s ready, m |
| --- | ---: | ---: | ---: |
| Earth | 109.07 | 54.09 | 0.400 |
| Moon | 109.02 | 50.21 | 0.400 |
| Mars | 109.02 | 50.31 | 0.400 |
| Jupiter | 109.02 | 50.08 | 0.400 |
| Saturn | 109.02 | 49.84 | 0.400 |

The manual Earth test held inward for 24 s with Align, coasted to the
brake cue and matched speeds. It pulsed Up to cover half the measured
offset, braked again, then held inward for 3 s and coasted into the
envelope at 0.19 m/s. The tests also cover a light ship near 1 km,
offsets with drift, taking over inside the envelope, emptying the tank
mid-tick, an overshoot, a second approach and departure from a moving seat.
These are simulation checks. The lead owns browser and contact verification.
