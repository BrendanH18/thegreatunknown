# G173 · A Mars landing that can resume and launch

The [regression flight](../../../../tests/marsSupport.test.ts) in `ad47c7fc`
failed on `569d311a` and passed with G172's
[contact change](../../../../src/physics/landingContact.ts) (blob `4727cc04`).
The test uses the Sandbox pilot, rotating Mars terrain, landing gear,
flight log and archive checks.

## Reproduction

Start Sandbox seed 1 at −20.205171955749393°, 163.43553895130754°.
Reduce the practice pad gap to 4.110228648455814 m, scaling both inertial
position and velocity to keep the ship at rest over the site. The fuel
budget uses 42.01722345231101 seconds at Mars's reference gravity and
the level 3 engine. The resulting tank holds 196.76081574808816 kg.

Select East −1 m/s immediately. At 60 Hz, select Zero rates at tick
186 (3.1 s). Check drift every six ticks. It falls below 0.08 m/s at
8.4 s. Allow three more seconds, then select Settle −0.5 at tick 684
(11.4 s) over clear ground. Waiting for a low fuel warning before
braking carries the ship beyond this footprint.

On the base, the engines cut at 19.62 s. In extended runs all three
fuel budgets below were still settling 131 seconds later, with only
two pads near the ground, diagonal load mask 9 and zero ticks of stable support.
Launch left throttle at zero and the checkpoint stayed blocked with
“Wait for touchdown or reach open space”.

## G172 results

| Initial budget | Start (kg) | Time to support | Parked (kg) | After 241 launch ticks (kg) |
| --- | ---: | ---: | ---: | ---: |
| Original hover time | 196.760816 | 33.60 s | 103.3689 | 80.2686 |
| Rounded to 42.017 s | 196.759752 | 33.58 s | 103.3678 | 80.2676 |
| Linear fuel estimate at 42.017 s | 193.602394 | 33.58 s | 100.2572 | 77.1684 |

In each run, a third pad came close enough to the ground for the gear
to record 120 consecutive ticks of stable support. The ship spent no
fuel between first contact and launch. Each saved flight passed
the streamed archive decoder, the Sandbox authority, the account
transfer footprint check and a fresh gear restore. The original run
released the gear at 4.036 m. After 241 launch ticks, the gap was
10.15 m and the ship was climbing at 2.99 m/s with full integrity.

The committed test uses the original budget, saves after five seconds
on the ground and holds for one second after reload before Launch.
Additional Boat runs checked the other budgets and a checkpoint taken
on the first supported tick. These checks exercise the simulation
and in-memory save path. They do not drive a browser, write to IndexedDB
or contact a live account service.

## Checks

On Boat `bx_cc9uyavz`, 79 distinct tests passed with the G172 contact
file. The last Vitest command selects four cases. TypeScript for Node,
ESLint and Prettier passed. Boat returned 404 after deletion.

```sh
pnpm exec vitest run tests/marsSupport.test.ts tests/roughRecovery.test.ts tests/landingBraking.test.ts tests/landingSite.test.ts
pnpm exec vitest run tests/marsSupport.test.ts tests/landingReserve.test.ts
pnpm exec vitest run tests/landingJourney.test.ts -t 'holds on mars|hard impact on mars|keeps an empty ship supported|gear takes the load'
pnpm exec tsc -p tsconfig.node.json
pnpm exec eslint tests/marsSupport.test.ts --max-warnings 0
pnpm exec prettier --check tests/marsSupport.test.ts
```
