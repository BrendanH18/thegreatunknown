# G97 · Refuelling on an outbound pass

Implementation `308a8bb9` on `063b0e19`. The old Mars refusal at +3,600 s
was wrong. With a full tank the existing guidance flew a late capture
and circularized at 280 km. It finished with 2,534.86 kg left on the
unchanged build and again with the advice fix.

The low-tank solver used to discard the braking shortfall whenever no
periapsis lay ahead. On an outbound escape it now keeps the cost that
stopped the late search. Once that estimate fits, the search can move
the burn centre to leave time to turn. The existing full-tank rehearsal
still has to succeed from the same state before the quote reports a fuel
shortfall. The original missed-pass reason survives a failed rehearsal.
Inbound and closed orbits retain the turn-time checks. No physics,
guidance, prices or controls changed.

## Flight evidence

The [flight tests](../../../../tests/autopilot/brakingFuel.test.ts) start
at epoch 30,000,000 s in Mars's frame. Propagate a 280 km periapsis by
the listed time with the stated hyperbolic excess speed. Use the Sandbox
engine, open the estimate, refill to 18,000 kg in place and request a
fresh estimate. Each successful trip used the real cockpit, clock,
guidance and stepper, with at least 129 km of clearance above the flight
floor. Exploration showed no service advice. A new request in the
resulting orbit correctly reported **Already orbiting Mars**.

| Seconds past periapsis | Excess (m/s) | Initial budget (m/s) | Quoted after refill (m/s) | Flown (m/s) | Fuel left (kg) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 4,000 | 100 | 3,140.66 | 3,067.23 | 6,758.47 |
| 3,600 | 4,000 | 1,100.5 | 5,091.87 | 5,018.83 | 2,534.86 |
| 3,600 | 7,000 | 1,100.5 | 5,912.31 | 5,889.12 | 1,134.02 |

At 7,000 m/s the first low-tank estimate allowed 58.05 s to turn,
short of the required 61 s. Discarding that estimate would still hide
a successful refill. Another replay at Jupiter, 60 s past a periapsis of
1.223 radii at 4,432 m/s excess, reached orbit with 1,304.51 kg left.

At +1 s with 10,000 m/s excess and 100 m/s left, the initial estimate
of 6,542.77 m/s would fit the full braking budget of 6,704.48 m/s.
The burn at full mass would have had to start 99.86 s ago. Moving the
centre out to +309.86 s from the quote required 6,940.09 m/s. Both tanks
got **Flying past Mars too fast to stop** without a fuel flag or hint.
Engagement was refused. At 10,000× the full ship coasted into the Sun's
frame after 57,522 s without spending fuel. The [advice tests](../../../../src/ui/jumpReserve.test.ts)
also keep a genuine miss on the original 4,000 m/s path at +130,000 s.
That ship was still in Mars's frame and left it 11,483 s later.

## Scope and limits

A separate Boat probe compared 3,241 refused low-tank quotes inside
the spheres of Mars, Jupiter, Earth, Venus, the Moon, Saturn, Mercury
and Neptune. Across budgets of 100, 1,100.5, 3,000 and 5,000 m/s, all
1,797 with a full-tank option reported a shortfall and all 1,444 without
one withheld it. This sample was collected independently of OP32's grid.
The 12 full-tank estimates warning of capture risk represented three
distinct flights. All three reached orbit in the live stepper, two at
Saturn and one at Mercury, with only 27.78–29.81 kg left.

The wider comparison used estimates. Only selected cases were flown.
The tests set fuel directly and supply the Sandbox journal to the advice
function. They do not drive a browser, service menu or account. A failed
estimate's deficit includes search margins and cannot predict the minimum
refill because mass changes the burn.

## Verification on Boat `bx_76j5243r`

- `pnpm run typecheck`, scoped ESLint with zero warnings and Prettier passed.
- `pnpm exec vitest run tests/autopilot/brakingFuel.test.ts src/ui/jumpReserve.test.ts`
  passed all 37 focused cases.
- `pnpm exec vitest run src/autopilot src/flight/autopilot.test.ts src/ui/autopilotPrograms.test.ts src/ui/jumpReserve.test.ts tests/autopilot`
  passed 453 tests across 16 files, including the Io and Saturn returns.
- The temporary traces and wider probe stayed on Boat. The sandbox was
  deleted at 11:19 UTC on 28 December 2026 and its lookup returned 404.
