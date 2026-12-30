# G152 · Low-fuel flights from the surface

Base `4780190f` · Boat `bx_wtd272qn` · 28 December 2026 UTC

Eight [journey tests](../../../../tests/surfaceSurvey.test.ts) use seed 1, the
last 25 m of a practice approach and a real powered landing. The fixture sets
fuel once on stable support. Exploration uses the stock ship and Sandbox
uses level 3 upgrades. Times below are simulated seconds from Launch at 1×.
At 6 m pad gap the pilot tried To orbit. It refused and left Rate at +3 m/s.

## First light

- At 0° latitude, 0° longitude on Mars and Io, mean heights were +821 m and
  +152 m. Target the primary, close the deck, Scan for four seconds and
  Collect. Both proofs reached the save with all 1,500 kg still aboard.
  The tests tried Launch only after saving the proofs.
- At 15° N, 0° on the Moon, Scan refused on the pads at −222 m. From
  1,000 kg, Launch and increase Rate → Vertical to +10 m/s once clear.
  At **250 m Pad gap** (27.5 s), choose Zero rates. By 34.6 s the ship
  hovered at 281 m gap, 59 m above mean radius. Close the deck, Scan
  and Collect. Reopen it, use Auto → Approach to the 8 m hover, then
  Rate → Settle −0.5. Stable support returned at 90.7 s with 777.4 kg,
  full integrity and both proofs in a verified flight. The gap required
  to clear mean radius depends on the site.

## Climb and coast

Select Level, set the throttle slider to 100%, Cut at the indicated **Up**
speed and coast. On the Moon the service test keeps Sea trials active.
On Mars the pilot bought Jump drive 1 with the landed survey rewards.

| World and initial kg | Up at Cut | Cut time | Target Pad gap | Time at target | Remaining kg |
| --- | --- | ---: | ---: | ---: | ---: |
| Moon 600 | 300 m/s | 10.9 | 15 km | 64.4 | 181 |
| Moon 1,000 | 300 m/s | 11.4 | 15 km | 64.6 | 555 |
| Moon 2,600 | 300 m/s | 13.6 | 15 km | 65.2 | 2,047 |
| Mars 3,000 | 1.000 km/s | 41.9 | 131 km | 204.9 | 837 |
| Mars 4,000 | 1.000 km/s | 46.7 | 131 km | 202.1 | 1,576 |

At 0°, 0° on the Moon, Refuel refused immediately after Cut. Above the
13,899 m mean-height terrain bound, all three menu requests produced
verified replacements with 18,000 kg and the same assignment. Holding
full power to 15 km exhausted the two smaller tanks well before that gap.
A separate 1,000 kg Rate hop to 60 m gap left 965 kg and a valid jump fare
after Cut, but the journey still blocked departure below high terrain.

Both Mars flights cleared the 130 km atmosphere, passed save verification
and obtained a 500 kg quote to `hyg/16496`. Only the 4,000 kg start covered
two fares. The tests stop before paying for or executing a jump.

Two extra controller checks sampled every 0.1 s. On Io at 0°, 0°, the
stock ship started with 2,000 kg, cut at 600 m/s after 22.3 s and reached
81 km mean height at 185.7 s with 920 kg. At the default Earth Sandbox site,
12,000 kg allowed Cut at 1.200 km/s after 208 s and a climb to 121 km
mean height at 264.9 s with 1,741 kg. Both cleared the flight log check.
These examples do not establish minimum fuel or account for pilot delays.

## Checks and limits

- `pnpm exec vitest run tests/surfaceSurvey.test.ts tests/surveyJourney.test.ts src/game/sandbox.test.ts`
  passed all 23 tests.
- `pnpm run typecheck`, ESLint with zero warnings and Prettier passed.
  The tested file matched the worktree. The disposable fork was deleted.
- The tests exercise actions, progression, contact, the landing controller
  and service verification. A test exchange prepares and confirms the
  replacement journey. No browser, renderer, storage write, account,
  physical input or production edits. Combined guidance and review remain
  with the lead.
