# Landing pilot

Use `createLandingPilot(dynamics.sources)` from [landingPilot.ts](../../../../src/ship/landingPilot.ts).
The optional sources give the real sphere of influence and nearby moon limits.
Without them the pilot uses a ceiling of two body radii.

Call `plan` with the current inertial ship and rotating ground reading before
each fixed tick. Copy anything you retain from its borrowed result. Set target
hold for a non-null inertial aim, which points the ship's −Z axis. The host
owns pilot override, launch authorization, the gear transition, propulsion,
heat and the single commit. Reset on cancellation and when changing flights.

* Manual passes all seven controls through. Level trims drift while keeping
  the selected throttle. Rate tracks up to ±10 m/s vertically and ±5 m/s
  on each horizontal axis. A downward command may take time in weak gravity.
* From airless orbit use the existing `descend` program. Switch at its first
  Hover, before its reserve climb. A 250 m centre clearance leaves about
  242 m below the pads. Approach accepts up to 5 km of pad clearance and
  80 m/s of drift. These are entry limits. A late brake can still hit terrain.
* Approach holds 8 m above local ground. `hold` keeps flying with live thrust
  and aim. It requires gap error under 0.15 m, vertical speed and drift each
  under 0.08 m/s, tilt below 2.6° and spin below 0.03 rad/s. Check the site
  hazard separately. Move with Rate or take manual control to land.
* Ascent starts from rest or low hover. It climbs, accelerates with the
  body's rotation, coasts to a final burn and checks both apsides before
  returning `orbit`. Both `orbit` and `abort` release aim and cut thrust.
  The host must retain support if a launch is refused.

## Boat verification

On `bx_wr9r6c3b` from `d3001cdf`, TypeScript, scoped ESLint, Prettier and
`pnpm exec vitest run src/ship src/autopilot/surface.test.ts src/physics/drag.test.ts --maxWorkers=2`
passed. The [pilot tests](../../../../src/ship/landingPilot.test.ts) use the
real pilot, numerical stepper, seeded flight terrain, drag and shield.

* A 104 km lunar orbit led to the computer's 250 m hover, Approach, Rate
  and manual throttle. The same ship met the 3 m gear boundary at 0.443 m/s
  down with under 0.001 m/s drift.
* From 242 m, falling at 8 m/s with 3 m/s east and 2 m/s south, Moon, Mars
  and Earth each held within 0.002 m/s after ten seconds of settled flight.
  A full-tank Earth descent at 5 m/s from 30 m was too late and warned.
* Full-tank launches from rest reached 36 × 40 km at the Moon and 187 ×
  191 km at Mars. Europa paid for descent and ascent on 9,000 kg of fuel.
  Each coasted one more revolution with rails off and no further fuel debit.
  A separate lunar run from 8,900 kg turned back from hover with 459 kg
  left after insertion. The gear and UI need the lead's integrated journey.

Earth lacks the required Δv even with a full tank. Assisted ascent excludes
atmospheres denser than 0.02 kg/m³ at the reference radius, including Titan.
Thin air at Mars is viable. The fuel estimate is a preflight allowance.
Attitude changes, drag and changing terrain still affect the actual flight.
Approach reads the ground directly below and does not select a landing site.
