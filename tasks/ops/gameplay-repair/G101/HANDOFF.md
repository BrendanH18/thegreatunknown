# G101 · The last affordable fare

Implementation and tests are in `3c090125` on `92bc1041`. The Survey guide
and objective price the drive levels needed for one jump in The Great
Unknown. They check the remaining funds after a possible engine or shield
exchange, including the one-time local rewards. Trading still requires
the pilot's choice. The ledger, prices, flight model and save format are
unchanged.

## Flights

The [regression tests](../../../../tests/m6-progress/affordableDrive.test.ts)
fly from World 1 on two seeds. Scan, collect, fit Shield 1, take the quoted
transfer to World 2 and burn about 60 kg manually. The OP38 reproduction
on the original code invited a scan both before and after the burn.

| Seed | Arrival fuel | After burn | Height after burn |
| --- | ---: | ---: | ---: |
| 45 | 535.51 kg | 474.78 kg | 273.47 km |
| 84 | 535.35 kg | 474.62 kg | 405.22 km |

Scanning first ends the exchange and leaves only one resource after
buying Drive 1. The 500 kg jump is blocked. Both flights now advise trading
before scanning. After the exchange the guide names the cheaper fare,
points to the scan and dust, then offers Drive 2. Both reached an
unblocked 250 kg Sol quote and passed flight record verification.

Seed 42 checks use a real first survey and purchase with a supplied
World 2 orbit and fuel. Each first purchase went through the actions and
quote at and 0.001 kg either side of the standard 250 and 500 kg fares
and the relay 200 and 400 kg fares. Below the second fare even Drive 2
was blocked. At the first fare the original upgrade stayed fitted.

From 550 km with 475 kg, Change altitude quoted 49.10 m/s to reach
450 km. The limits were 88 m/s with Engine 1 and 86 m/s with Shield 1.
The simulated descents left 402.82 and 400.64 kg respectively. Both
traded after descending and reached the 250 kg quote. From 800 km
with 499 kg and Shield 1, the 161.98 m/s estimate exceeded the 102 m/s
limit. The test declined the flight. At 350 kg there is no descent
allowance after the 250 kg fare and 100 kg station reserve. The guide
points to saved flights. Measurements came from a temporary instrumented
copy of the tests on Boat.

The [Moon check](../../../../src/game/campaignHint.test.ts) aligns the
objective and guide at 800 km with Shield 1. Check the cost of reaching
dust before scanning, or check Far Lantern when the reserve is tight.
A low lunar pass still offers the scan.

## Checks and limits

On Boat `bx_7y7uag52`, the following passed with the existing dependencies.

- `pnpm exec vitest run src/game tests/m6-guide tests/m6-progress src/ui/jumpReserve.test.ts tests/autopilot/jupiterAdvice.test.ts` passed 517 tests in 32 files, including G96.
- `pnpm run typecheck` passed. `pnpm exec eslint --max-warnings 0` and
  `pnpm exec prettier --check` passed on all five changed TypeScript files.
- All five Git blob hashes matched the tested files. The sandbox was
  deleted and its lookup returned 404 at 11:37 UTC.

These simulations stop at the jump quote. A descent limit requires a
live estimate and cannot guarantee the final fuel or a successful docking.
No browser or live-service checks were run here. The lead owns integration
and independent Opus review.
