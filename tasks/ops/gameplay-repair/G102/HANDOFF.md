# G102 · Refuelling on the current approach

Source and tests `df3271c0` on `dbb91aee`. The lead has the source
revision for integration and independent review.

## Reproduction

At epoch 30,000,000 s, set a lunar periapsis 100 km below the mean
surface. Start 300 s before periapsis with the Sandbox engine. At
4,000 m/s excess and 100 m/s available, **Clearing Moon** needed
4,540 m/s. At 5,000 m/s excess and 3,000 m/s available, **Staying at
Moon** needed 3,115 m/s after the first correction. Both offered
**Refuel**. Both full ships were too late to climb clear. At 8,000 m/s
excess the full ship could climb clear but still lacked braking fuel.

The [flight tests](../../../../tests/autopilot/brakingFuel.test.ts)
also cover the opposite error. These passes still had a viable estimate
with 18,000 kg. Replacing the fuel did not authorise engagement on a
refused draft. A fresh quote and the actual guidance reached orbit.

| Body | Periapsis in body radii | Seconds before periapsis | Excess (m/s) | Starting budget (m/s) | Full quote (m/s) | Flown (m/s) | Left (kg) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Saturn | 1.06 | 90 | 16,800 | 4,000 | 5,799.52 | 5,774.08 | 1,305.11 |
| Moon | 1.5 | 90 | 6,500 | 5,000 | 5,711.29 | 5,638.47 | 1,512.07 |
| Mars | 1.5 | 10,800 | 10,000 | 1,100.5 | 6,726.38 | 6,701.90 | 34.19 |
| Mercury | 1.5 | 3,600 | 9,500 | 1,100.5 | 6,729.48 | 6,702.17 | 33.84 |

Saturn and the Moon needed later burn centres. At Mars and Mercury the
full ship could correct its approach before braking. Mercury used the
whole quoted budget and retained the capture risk warning. The UI now
subtracts the same two budgets as the solver. Reordering the arithmetic
had been enough to incorrectly reject Mercury.

Two Earth returns were still in the Moon's frame. One missed braking
and the other rehearsed a burn that left the low point too high. The
tests use the rounded states from the probe. Separate full-tank replays
reached Earth orbit with 1,134.73 and 5,789.28 kg left respectively.

## Scope

The sliced quote can run one further estimate with only fuel changed.
The estimate never calls the quote. Accepted estimates, fresh departures
and navigation refusals with no attempted capture skip the extra work.
The check preserves a usable original price or uses the successful
alternative's cost when the original approach would not fit. A failed
check keeps the current ship's readings. Exploration still needs station
service. The in-place advice applies only to Sandbox. No public contract,
guidance, physics, margins, save format or engagement check changed.

## Boat checks

Temporary probes on `bx_ckmya96v` used a separate grid from OP39. They
compared each refused low-tank estimate with a fresh full-tank estimate
at the same epoch, state, fitted engine and dry mass. The original grid
used the reported deficit against available extra speed. The final run
called the actual Sandbox advice function. All three runs below had
zero mismatches after the change. The serialized lists of accepted
quotes, including full tanks, matched the baseline byte for byte.

| Sample | Low-tank comparisons | Original false offers | Original missed offers | Accepted quotes compared |
| --- | ---: | ---: | ---: | ---: |
| Eight bodies, inbound and outbound | 72,624 | 1,023 | 61 | 37,728 |
| Saturn at −90 s | 4,000 | 24 | 73 | 2,516 |
| Earth from the Moon | 13,500 | 325 | 501 | 5,568 |

The Moon return sample included 480 attempts ending too high and 21
missed braking cases among the 501 missed offers. The eight bodies
were Saturn, the Moon, Earth, Mars, Venus, Jupiter, Mercury and Neptune.
These counts are comparisons across budgets, not distinct trajectories.

- `pnpm run typecheck` passed. Scoped Prettier and ESLint with zero
  warnings passed on all four changed TypeScript files.
- `pnpm exec vitest run src/autopilot src/flight/autopilot.test.ts src/ui/autopilotPrograms.test.ts src/ui/jumpReserve.test.ts tests/autopilot`
  passed all 462 tests in 16 files, including 20 braking and 26 reserve
  cases.
- Deleted the assigned sandbox on 28 December at 11:46 UTC. Boat
  returned 404 on the subsequent lookup.

Only selected flights were flown. These checks set the tank directly
and use the simulated cockpit. They do not test the browser, the Service
button, a station visit or a live account. A successful estimate at the
same instant cannot guarantee a later window or a minimum refill.
