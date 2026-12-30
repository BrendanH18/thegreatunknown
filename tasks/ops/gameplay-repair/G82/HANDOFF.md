# G82 · Refuelling after a refused transfer

Implementation `291f8886` on `86a51146`. The solver now passes the unrounded shortfall in m/s
through the refused draft. Departure prices already exclude the required
correction and steering allowances from the available budget. At arrival
the shortfall includes steering and any required push or correction margin.
A refusal with no measured deficit cannot recommend fuel on its own.

The dialog compares this deficit with the extra speed a refill could buy
at the fitted engine level. Sandbox Refuel preserves dry mass. Station
service restores the shield and 6,000 kg dry mass. Repeating a high
departure from Stormwatch costs 500 kg. The station hint keeps the 100 kg
minimum gain and asks for a new estimate after service. The visit changes
the departure orbit and time. The advice cannot guarantee a future route.

## Flight checks

A temporary measurement run on Boat repeated the committed cockpit tests.
Prices below are the rounded m/s needed and available after margins. The
full-tank comparison held the flight state fixed except for fuel and
asked the computer for a new estimate.

| Departure and target | Tank | First estimate | At 18,000 kg | Advice |
| --- | ---: | --- | --- | --- |
| Stock Earth after flying to the Moon and back → Jupiter | 1,137.98 kg | 6,270 / 691 | 6,290 / 6,042 | Full tank falls short |
| Sandbox Earth parking orbit → Mars | 11,000 kg | 5,190 / 4,980 | Ready | Service → Refuel |
| Same orbit → Jupiter | 1,000 kg | 7,370 / 673 | 7,410 / 6,654 | Full tank falls short |
| Same orbit → Saturn | 1,000 kg | 8,940 / 673 | 9,000 / 6,654 | Full tank falls short |

At 11,000 kg, Mars was short by 200.08 m/s before display rounding.
G16's ordinary release and high orbit were also checked at 1,000 kg for
Saturn. In Sandbox the first needs the lift and the second can refuel
in place.

### Already orbiting

An optional brake can be skipped with no price. Only for this refusal
on an already bound moon return, the sliced generator tries the same
pass once with a full tank. The full tank guard prevents another retry.
This runs when computing the draft. The UI never runs a solver and
ordinary priced transfers keep one search. No engagement, transfer
physics or save format changed.

From G74's Titan return checkpoint, both 1,100 and 1,450 kg refused.
A full Sandbox tank allowed braking at Saturn, so the pilot gets the
in-place service hint. An Exploration station visit would abandon this
approach. On the Io return ten seconds before Jupiter periapsis, the
same low-fuel message concealed a missed pass. A full tank still missed
it, so the draft has no fuel flag or refuelling hint.

## Dialog evidence

The Chromium fixture uses the real solver and paused panel with a stock
ship in the opening 400 km orbit. The [Mars](mars-refuel.png) and
[Jupiter](jupiter-refused.png) captures use the same 11,000 kg load.
The [320 × 568 Mars return](mars-return.png) shows the Aster Vale
directions and disabled Engage button. The browser checks did not fly
the station approach, activate Service or use a live account.

## Verification on Boat `bx_2kxdx6kq`

- `pnpm run typecheck` passed after removing a temporary probe and
  restarting the check that had enumerated it. Scoped ESLint with zero
  warnings and Prettier passed on all 13 TypeScript files.
- `TGU_TRANSFER_PROOF=1 pnpm exec playwright test --project=chromium tests/e2e/transfer-reserve.spec.ts`
  passed all ten checks. The three captures matched the final run.
- `pnpm exec vitest run src/autopilot src/flight/autopilot.test.ts src/ui/autopilotPrograms.test.ts src/ui/jumpReserve.test.ts tests/autopilot`
  passed 429 tests across 14 files on the final implementation.
- Deleted the sandbox at 09:37 UTC on 28 December 2026 and verified
  that Boat no longer found the ID.
