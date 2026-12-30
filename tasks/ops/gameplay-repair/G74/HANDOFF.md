# G74 · Finish braking after leaving Titan

At `94ca57b2`, a stock ship with 12,000 kg starting at Titan on day 4
entered Saturn's frame with 2,077.58 m/s left. Its orbit was already
bound at 3,503 × 1,163,287 km. After reopening, the picker omitted Saturn
and a direct transfer request said “Already orbiting Saturn · choose an
orbit change instead”. Continuing without a reload brought the high point
down to 401,731 km.

## Recovery

Open **Autopilot → Fly to… → Here · review approach → Saturn** and
review the remaining legs before choosing **Engage**. The option uses
the inbound trajectory, a safe low point within 4% of the usual parking
radius and a high point within a moon's orbital range plus its sphere of
influence. It cannot distinguish a manually flown orbit of the same shape.
The normal transfer solver must lower the high point at least 10% both
with and without the correction allowance on this pass. A course correction
by itself is insufficient. The change preserves the existing saves, manual
engagement, fuel costs and orbit stability limits.

## Verification on Boat `bx_s2m8k48s`

The [flight test](../../../../tests/autopilot/transfer.test.ts) starts
at `arrivalTime + 4 * day`, records two coasting checkpoints and compares
each restored flight with uninterrupted guidance. Both ended at
3,503 × 401,731 km with 1,139.60 kg left and cleared the safe floor.
From the first checkpoint, the flight used 1,310.17 m/s against the
1,333.65 m/s estimate. From the second, it used 1,297.92 m/s against
1,321.38 m/s. The estimates include 140 and 50 m/s for corrections
respectively and 25 m/s for steering. Reducing the saved tank to
1,100 kg or 1,450 kg prevented engagement. A synthetic inbound ellipse
from Io's orbital distance checked Jupiter. The opposite direction,
a high point away from any moon and a high periapsis remained unavailable.

A separate probe ten seconds before Saturn periapsis exposed a six-day
wait for the next pass. That would have crossed the moons again on a
two-body prediction. The final guard refuses a rehearsal that reaches
the next apoapsis before completing. The Jupiter test covers this case.

Chromium used the bundled game on loopback. A temporary Playwright test
seeded a guest interruption record once with the first checkpoint above,
using the existing guest resume helper and lunar test clock.
[Desktop](desktop.png) and [phone layout](phone.png) showed Saturn and
its quote. After Engage, the game saved 3,580.89 kg after the first
correction. A reload restored Saturn as target at 1× with guidance off
and offered [only the remaining burn](reloaded.png) plus reserves.
After a second Engage, [arrival](arrival.png) matched the uninterrupted
orbit. The game saved 1,139.60 kg. Reloading that save kept guidance
off and no longer offered Saturn in the picker.

Six Vitest suites passed 200 checks covering arrival, both transfer
suites, the flight computer, program selection and jump reserves.
The Chromium bundle and that run preceded the final missed-pass guard.
After adding the guard, both focused flight tests, all 69 transfer solver
and program picker tests, `pnpm run typecheck`, ESLint and Prettier on
the four changed TypeScript files passed. The browser used software
graphics and a resized viewport. No physical phone, account sync or
live service was involved.
