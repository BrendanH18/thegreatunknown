# G33 · Fuel on a resumed approach

An arrival quote now rehearses the capture twice, once with the full braking
budget and once with the correction allowance held back. The second flight
can brake less and keep the same onward fuel if the wider orbit is safe.
The quote covers the more expensive outcome, including any extra trim on
the first flight, plus 25 m/s for steering. When only the minimum capture
fits, the allowance is limited to what remains. Live burns are unchanged.

Transfer quotes set `underway` to true when continuing an existing path,
including solar coasts and arrivals inside the destination's sphere of
influence. A new departure sets it to false. The lead owns the panel
wording and interface documentation.

## Flight computer checks

Stock ship, kilograms of propellant. The lunar return follows a flight from
Earth to the Moon without a refuel. I rebuilt the flight computer with the ship
and clock at the change of primary and flew through capture again.

| Route and opening tank | Departure estimate | Old arrival estimate | Revised arrival estimate | Tank after capture |
| --- | ---: | ---: | ---: | ---: |
| Earth → Mars, 15,500 | 500 | 427.00 | 500.25 | 534.85 |
| Earth → Mars, 18,000 | 1,100 | 1,020.29 | 1,100.30 | 1,138.36 |
| Moon → Earth, 18,000 at Earth | 1,100 | 878.87 | 1,100.56 | 1,137.98 |
| Earth → Mars, 14,000 | 0 | 0.18 | 0.19 | 31.97 |

The four restarted flights matched their uninterrupted controls within
0.05 kg. The small differences from the original estimates come from
the finite burns. The three solar coast quotes retained the departure
estimates. Cutting the 15,500 kg trip's capture halfway produced a late
capture with less Δv remaining to fly and enough fuel for one jump.

The patched-conic tests check a Mars pass where using the full 50 m/s
allowance costs the last fare at 2,050 kg but preserves it at 2,100 kg.
They also check a marginal capture, an impossible one and a late Earth
capture with an extra circularization burn. A temporary sweep of approaches
to Earth, Mars, the Moon and Callisto found five underestimates in the
first revision when a later trim disappeared. After including both
flight costs, all 2,380 successful simulated captures stayed within quote.

## Verification and limits

Boat `bx_6vwjhz9x` ran the source and tests at `57a99e25` with this change.
All 398 Vitest cases in 14 files passed. TypeScript and focused ESLint and
Prettier checks passed.

```sh
pnpm run typecheck
pnpm exec vitest run src/autopilot/ src/flight/autopilot.test.ts tests/autopilot/ src/ui/jumpReserve.test.ts src/ui/autopilotPrograms.test.ts
```

The real flight tests use game actions, guidance, clock and n-body physics.
They recreate the stock flight computer directly, so browser storage,
save decoding and the consent UI still need integrated verification.
The two rehearsals estimate a range. Unexpected perturbations or pilot
inputs can still force the computer to spend a fare to stay in orbit.
