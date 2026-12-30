# G112 · Jump fuel on a fast Jupiter approach

Both OP51 flights reached orbit with less than a fare. Before engagement,
the pilot saw a high point and enough fuel for at least one jump. The
original finite burn check allowed all the fuel for braking, so a
successful capture said nothing about keeping the quoted reserve.

## Change

For priced, resumed unbound approaches in the star's frame, `canBrake`
uses one nominal sphere entry after the quoted corrections. It checks
the quoted reserve first and returns the first reserve in m/s that
guidance can keep. Like flight, it tries a lower reserve only if the
previous attempt fails. Each attempt keeps the same ship mass, including
the onward fuel. An unrestricted burn alone can spend extra fuel to
lower the high point even when a wider orbit could save both fares.

A lower reserve raises the quoted capture budget, keeps the correction
allowance and 25 m/s steering reserve, and shows **High point uncertain**.
The existing fuel advice asks for Exploration consent below one fare.
Sandbox keeps free refuelling without a checkbox. If every attempt fails,
the [G108](../G108/HANDOFF.md) flyby warning and price stay intact.
No changes to guidance, departure searches, saves, UI or engagement.

## Replays

The [cockpit tests](../../../../tests/autopilot/solarCapture.test.ts)
use `approachTo('jupiter', 6e7, excess, 0, 20)` with 6,000 kg dry mass.
The three changed estimates failed on the original planner. All four
approaches reached Jupiter orbit in the flight simulation.

| Engine | Excess (m/s) | Start (kg) | Old estimate (kg) | New estimate (kg) | Flown (kg) | Consent |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | 12,000 | 3,000 | 500 | 0 | 45.65 | Yes |
| 3 | 25,500 | 18,000 | 1,100 | 0 | 30.17 | Yes |
| 3 | 24,500 | 18,000 | 1,100 | 500 | 532.69 | No |
| 1 | 11,500 | 3,000 | 500 | 500 | 549.82 | No |

A separate comparison against `796d5099` sampled the ephemeris between
every yield. All six ordinary restart quote objects matched on the same
inputs. These covered Earth to Mars and Venus, both G108 high-orbit
Saturn starts, and Mars to Jupiter with and without a refill. Five had
unchanged yield counts. The refilled Jupiter quote took 81 yields
instead of 58. The two OP51 quotes took 73 and 125 yields instead of
61 and 101. The solver still yields between trial burns. One successful
reserve check suffices in ordinary cases, with at most three sliced
attempts when cheaper captures fail.

## Verification and limits

- Boat `bx_5f958hss` ran 474 passing tests in 18 files with Vitest
  over `src/autopilot`, `src/flight/autopilot.test.ts`,
  `src/ui/autopilotPrograms.test.ts`, `src/ui/jumpReserve.test.ts` and
  `tests/autopilot` with two workers. TypeScript passed all three project
  checks. Scoped ESLint and Prettier passed. Git blob IDs matched the
  local files. The sandbox was deleted at 12:39 UTC and lookup returned 404.
- These are estimates after margins. Actual corrections, steering and
  the final approach can change the remaining fuel and orbit. The OP51
  approaches are synthetic. The temporary comparison checked restart
  quotes and did not refly all six ordinary routes through capture.
  Consent was checked through the game's advice function. No browser,
  live service or account was used.
