# G103 · Two fares home from Venus

Source and tests are in `f0faecad` on `9592ff12`. The objective, Survey
guide and transfer refusal now consider what the first drive exchange
leaves for later levels. Check the fitted price of **both** jumps and
the local rewards still in reach. Keep the original purchase when a
direct survey can fund the trip. At low fuel the same check covers
other Sol moons without stations. Service remains an option at real
ports. No prices, physics, eligibility or save formats changed.

## Flights

The [regression tests](../../../../tests/m6-progress/venusFare.test.ts)
start in 400 km Earth orbit at the indicated epochs. Survey Earth,
collect, buy the upgrade and fly the quoted Venus transfer. On the
original code, scanning Venus first ended the trade. After buying
Drive 1 the shield pilot lacked one resource and the engine pilot one
data for Drive 2. The objective pointed to saved flights.

The guide now offers the exchange first. Scan Venus, collect dust and
buy Drive 2. Jump to `hyg/53879`, coast through cooldown and jump to
Sol. Both actions charged 250 kg. The return record passed verification.
Request a quote at Meridian, accept the offered transfer or tow, use
guided approach, capture and service. All four ships refilled to 18,000 kg.

| First upgrade | Days | Venus kg | Earth kg | Meridian | Docked kg before service |
| --- | ---: | ---: | ---: | --- | ---: |
| Shield 1 | +120 | 536.61 | 36.61 | Paid 0.85 kg | 7.16 |
| Shield 1 | +400 | 535.37 | 35.37 | Paid 0.85 kg | 5.92 |
| Engine 1 | +320 | 536.16 | 36.16 | Paid 0.85 kg | 6.71 |
| Engine 1 | +400 | 534.26 | 34.26 | Tow supplied 5.74 kg | 11.39 |

The committed tests cover the first and last rows. Returning directly
from Venus fell short on both. The two middle rows came from an
instrumented replay on Boat. Their direct transfer refused with
“Circularize first”. The guide and paid return used the actual flights.
For those two rows the replay used a supplied shortfall for the priced
refusal assertions. The committed tests separately check the exchange
warning without a priced shortfall.

## Checks and limits

- Supplied orbits cover both drive thresholds at and 0.001 kg either
  side for standard, relay and rank discounts. They also check a
  scanner purchase, inaccessible dust, an unsettled pass and Aster Vale.
- In OP43's action-order sweep the guide missed zero attainable returns
  in 408 cases each at Venus, Mercury, Callisto and Ganymede. The last
  three had missed 78 each before the fix. The sweep counts only survey,
  exchange and purchase actions. It flags real station stops and unsafe
  flights too. Titan's remaining 184 flagged cases were atmospheric.
- On Boat `bx_k4zhh22a`, `pnpm exec vitest run src/game tests/m6-guide tests/m6-progress src/ui/jumpReserve.test.ts tests/autopilot/jupiterAdvice.test.ts tests/portJourney.test.ts tests/autopilot/brakingFuel.test.ts`
  passed 575 tests in 35 files. Typecheck, ESLint with zero warnings
  and Prettier checks passed. The four source and test blobs matched.
  The sandbox was deleted and its lookup returned 404 at 12:04 UTC.

The tests replace the scene switch with the game's insertion and event
log, using the accepted fare. They cannot guarantee a transfer or tow on
another trajectory. Check the live quote. No browser, account or hosted
checks ran here. The lead owns integration and independent Opus review.
