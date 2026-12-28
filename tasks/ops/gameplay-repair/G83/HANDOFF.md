# G83 · Missed braking passes and fuel advice

Implementation `12871813` on `45ac806a`. On a bound Io return ten seconds
before Jupiter periapsis, a full tank still missed the pass. G82 kept the
Refuel hint off but discarded the timing explanation. The paused estimate
now reports **Too late to brake at Jupiter on this pass** for the low tank
too. A genuinely affordable return after service keeps G82's fuel advice.

## Flight through Io

The other OP25 refusal came from a Mars to Jupiter flight. Start in the
usual Mars parking orbit at `arrivalTime + 544 * day`, fly with the Sandbox
engine and reopen during **Coast away from Io**. The [regression tests](../../../../tests/autopilot/brakingFuel.test.ts)
use the observed position and velocity in Io's frame and again in Jupiter's
frame. The test changes the tank at these checkpoints. The uninterrupted
flight had about 3,385 kg there.

At 361 kg the instantaneous estimate of 251.04 m/s fit the 258.62 m/s
braking budget after steering. The simulated burn needed 270.43 m/s.
After trying late capture, the computer used to lose the 11.81 m/s
deficit and say the ship was flying past too fast. The estimate now
reports **Too little fuel to brake at Jupiter** and Sandbox offers
**Service → Refuel**. A refused engagement leaves the ship alone.

The solver retains the cheapest over-budget attempt on this pass only
if there was time to align. It checks the same approach once at full
mass before using that deficit. The 18,000 kg guard bounds the extra
estimate. Ordinary priced refusals keep their existing costs and search.
The change leaves flight decisions, orbital limits and saves untouched.

At 350 kg the earlier priced refusal still says 277 m/s needed and
275 m/s left. At 370 kg the at-risk estimate remains available. A separate
inbound Jupiter pass refused both tanks 121 seconds before periapsis and
offered no fuel advice. At 200 seconds a late burn still worked.

Two headless full-tank replays from the original checkpoints each reached
Jupiter orbit with 1,135.75 kg remaining. Both spent 5,887.95 m/s against
an estimate of 5,912.32 m/s. Repeating estimates at 350, 361, 370 and
18,000 kg with a different ephemeris sample at every yield gave identical
results. The 361 kg estimates yielded 285 times from Io and 283 times
from Jupiter, including the full-tank check.

## Verification on Boat `bx_x5ytajz4`

- `pnpm run typecheck`, scoped ESLint with zero warnings and Prettier passed.
- `pnpm exec vitest run src/autopilot src/flight/autopilot.test.ts src/ui/autopilotPrograms.test.ts src/ui/jumpReserve.test.ts tests/autopilot -t '^(?!.*distinguishes a return from Io)'`
  passed 434 tests in 15 files, including the five new checks. One test
  was excluded and verified separately as described below.
- The lead owns the existing Io case in `tests/autopilot/transfer.test.ts`.
  A temporary copy passed with just the low-fuel `missed.reason` assertion
  changed to the same timing explanation as the full tank. Apply that
  expectation at integration and keep the missing fuel flag checks.
- The tests use flight controls, the computer and the advice function.
  They set the refuelled tank directly. No browser, live service or
  account was used.
- Boat confirmed deletion at 10:10 UTC on 28 December 2026. The sandbox
  lookup also returned 404.
