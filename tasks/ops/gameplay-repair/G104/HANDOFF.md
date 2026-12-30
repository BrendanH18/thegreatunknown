# G104 · A low pass for orbital dust

Source and [flight tests](../../../../tests/m6-progress/dustPass.test.ts)
are in `97cfa69c`. OP43's seed 47 transfer left World 2's low point
above dust range. After spending fuel down to about 475 kg, Change
altitude refused the Shield 1 flight at 4,140 m/s with 336 m/s left.
With Engine 1 it needed 3,962 m/s with 347 m/s left. The old 340 kg
guide sent the pilot straight to saved flights.

The cockpit now points to Flights → New & saved flights → Survey guide
when a short burn can lower periapsis. Coast to apoapsis in Autopilot
and reopen the guide there. It recomputes the negative Prograde entry
for Orbit's 60 s delay. Execute next burn turns the ship and stops
thrust automatically. Keyboard and touch offer full thrust, so the
guide avoids relying on a sustained 5% throttle or a live Pe readout.
Check the Pe altitude in Autopilot, then coast to periapsis. The
guide preserves the trade before a second scan closes the exchange.

## Flight results

The first survey, purchase, transfer, manual fuel use, both coasts,
Orbit plan, exchange, scan, dust and drive purchase used the game
actions and physics. These measurements came from an instrumented run
on Boat. Pe is the predicted altitude immediately after the burn.

| First purchase | Before burn | Prograde (m/s) | After burn | Pe |
| --- | ---: | ---: | ---: | ---: |
| Shield 1 | 474.88 kg | −10.6 | 456.47 kg | 450.02 km |
| Engine 1 | 474.35 kg | −12.6 | 453.61 kg | 450.14 km |
| Shield 1 | 339.83 kg | −11.6 | 320.30 kg | 450.12 km |
| Engine 1 exchanged before burning | 339.27 kg | −13.6 | 316.88 kg | 450.18 km |

All four regressions reached dust, fitted Jump drive 2, obtained an
unblocked 250 kg Sol quote and passed flight record verification.
The 340 kg shield regression also clears and reacquires World 2.
At 265 kg the guide and cockpit point to saved flights. The 100 kg
station approach allowance is optional. The check protects the fitted
fare and the existing 25 m/s steering margin even when that extra
allowance does not fit.

## Checks and limits

On Boat `bx_8rbevebh`, `pnpm exec vitest run src/game tests/m6-guide tests/m6-progress src/ui/jumpReserve.test.ts tests/autopilot/jupiterAdvice.test.ts`
passed 522 tests in 33 files, including the G101 circular descents.
Typecheck and the Vite bundle passed, as did ESLint and Prettier on
all four TypeScript files. The four tested Git blobs matched the commit.

Six temporary Chromium checks used the bundled game, the project's
animation clock and recovered 340 kg shield checkpoints. The cockpit
objective and expanded guide fit at 1280 × 720 and 390 × 844, before
coasting, at apoapsis and after the burn. At apoapsis the expanded
guide measured 564 × 205 and 343 × 261 respectively. Both layouts
accepted −11.6 in Prograde. The phone planner requires scrolling to
Execute next burn. Both reported Burn complete, 320 kg, Pe 450.1 km
and Ap 73,452 km. The screenshots and probe log went to the lead
separately. The sandbox was deleted and returned 404 at 12:03 UTC.

The estimate uses the current ellipse. It leaves near-circular flights
to the existing quote and declines short periods, insufficient steering
margin or unreliable rounding. Gravity from other bodies can change
the low point. Always check the live orbit after the burn. The browser
checks used emulated layouts and synthetic field entry. The simulated
journeys stop at the Sol quote. Neither station docking nor hardware
keyboards on phones were tested. The lead owns integration and review.
