# G107 · Refuelling during a solar coast

Source and tests `d29b611e` on `d034d8d4`. The lead has the code commit.

## What the pilot saw

The original estimate priced an Earth approach with a light ship. The
Sandbox advice offered **Service → Refuel**. With 18,000 kg aboard at
the same instant, the heavier ship needed more than it could deliver.
The price of the resumed capture had already been turned into a final
refusal, bypassing the full-tank estimate used for other approaches.

The [regression tests](../../../../tests/autopilot/solarRefill.test.ts)
use the game's `approachTo` fixture to trace back 30 days from Earth
entry at 60,000,000 s with a 100,000 km miss. These are generated
encounters. The first reproduces OP45's rounded speeds with engine 2.
Sandbox actually fits engine 3, so the second is the player case.

| Engine | Excess (m/s) | Fuel (kg) | Initial need / available (m/s) | At 18,000 kg (m/s) |
| --- | ---: | ---: | --- | --- |
| 2 | 13,172 | 4,400 | 6,437 / 2,589 | 6,604 / 6,525 |
| 3 | 13,400 | 5,000 | 6,623 / 2,942 | 6,803 / 6,729 |
| 3 | 13,300 | 5,000 | 6,544 / 2,942 | Accepted with capture risk |
| 3 | 13,200 | 17,500 | More than 6,627 | Accepted |

## Change

A failed solar capture price now reaches the existing sliced full-tank
check. It runs at most one additional estimate, skipping a shortfall
already beyond the tank's gain and a refill of less than 100 kg.
When the check fails, the current ship keeps its readings and the fuel
flag for jump advice. The false refill suggestion disappears. When the
capture floor fits but the planned burn fails, the original refusal can
lack a deficit. A successful full quote then supplies the price.

The planner has no mode field. The same refusal passes through the
existing advice for each mode. The Exploration jump alternative remains
available. An old refused draft still cannot engage. Accepted quotes,
departure searches, physics, flight guidance and public types are unchanged.
The Moon's **Path leaves** refusal can come from navigation or an
incomplete return rehearsal. It does not share this pricing branch.

## Comparison on Boat

On `bx_hmgc97qu`, a temporary probe compared the original and revised
planners with the real `transferAlternative` function. It sampled five
fuel levels (1,000, 5,000, 10,000, 15,000 and 17,500 kg) and a fresh
18,000 kg quote on each trajectory. Each used engine 3, 6,000 kg dry
mass and the same entry epoch as above. The grid combined 5, 30 and
120 days with misses of −200,000, 0 and 100,000 km. The 17 excess
speeds per planet rose in 100 m/s steps from 12,500 at Earth, 12,000
at Venus and 8,900 at Mars.

| Destination | Trajectories | Low-tank refusals | False offers before | Missed offers before | Both errors after | Accepted quotes compared |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Earth | 153 | 693 | 65 | 1 | 0 | 144 |
| Venus | 153 | 673 | 71 | 1 | 0 | 175 |
| Mars | 153 | 612 | 82 | 1 | 0 | 257 |

All 576 accepted quote objects and their generator yield counts matched,
including full tanks. Exploration advice with Jump drive 1 matched on
all 1,978 low-tank refusals. The maximum observed yield count was 112.
The comparison checked quote availability at the same instant. It did
not fly those encounters or test a browser, the Service button, a
later request or the minimum refill needed.

## Verification

- The first regression failed on the original planner. The unpriced
  Earth case failed until the check also covered a missing deficit.
- `pnpm exec vitest run src/autopilot src/flight/autopilot.test.ts src/ui/autopilotPrograms.test.ts src/ui/jumpReserve.test.ts tests/autopilot`
  passed all 466 tests in 17 files, including the four new cases.
- `pnpm run typecheck`, Prettier and ESLint with zero warnings passed
  on the final build inputs. The formatting and lint checks covered
  the two changed TypeScript files. Both files matched the local commit.
- Deleted the sandbox at 12:24 UTC on 28 December. Boat returned 404
  on lookup after deletion.
