# G110 · Fuel advice on moon passes

Code and [five cockpit regressions](../../../../tests/autopilot/moonPass.test.ts)
in `5c397be2` on `08f0a023`. The lead approved the limited changes to
the estimate and refill check. The base includes G107. The lead is
checking the combination with G108.

## Replaying the reports

Both reports reproduced on ordinary transfer paths. Start in the
standard parking fixtures at `arrivalTime` with engine level 3. Interrupt
**Leave Titan** for Saturn or **Correct course to Callisto** from
Ganymede at 95% of scheduled burn duration. In the latter case coast
another 370,000 seconds. Reopen the rounded state with 100 kg of fuel
(80.24 m/s). The tank was set for the comparison. The original departures
did not naturally consume all but 100 kg.

- **Titan** used to direct the pilot back to Titan. Without any burn,
  the ship passed Saturn periapsis and remained in a bound orbit after
  320,101 seconds, with its 100 kg intact. Periapsis was 21,957 km above
  Saturn. With no approach push in the rehearsal, the planner had
  treated a safe high orbit like an escape. It now checks the settled
  orbit and reports **On course for high orbit around Saturn · too
  little fuel to lower it** when the full ship can lower it.
- **Callisto** used to advise changing the orbit because Callisto
  passed too close for a new departure. The ship was already arriving.
  Its 21.91 m/s correction fit, but the correction, braking and margins
  required at least 479.34 m/s. The new quote says **Capturing at
  Callisto needs 480 m/s · 80 m/s left**. The cost survives an unpriced
  departure failure. A successful or priced alternative still takes
  priority.

Both low-tank drafts remained refused, including after replacing the fuel.
Both showed the in-place service option with a Sandbox journal. After a
fresh quote with 18,000 kg, guidance flew the following approaches.

| Destination | Quote (m/s) | Used (m/s) | Fuel left (kg) | Orbit altitude (km) |
| --- | ---: | ---: | ---: | --- |
| Saturn | 5,910.22 | 5,885.83 | 1,138.87 | 3,479 × 64,276 |
| Callisto | 1,027.92 | 955.62 | 13,711.30 | 147 |

## Controls and scope

- From Earth eight days before a lunar encounter, the incoming
  correction cost 62.96 m/s. A fresh departure cost 42.51 m/s on
  paper. With 290 kg, the pilot took that departure and reached Moon
  orbit using 206.45 of 229.13 m/s in the diagnostic flight.
- On a synthetic retrograde Callisto pass the heavier ship could pay
  for the first correction but could not capture. No refill advice
  appeared. A spy counted exactly one real departure search. Only the
  new inbound fallback prevents another departure search at full mass.
- A nearby miss alone does not count as an incoming encounter. The
  existing 400 m/s correction limit for choosing another departure
  remains. Ordinary complete burns did not need either correction to
  the messages. Flight dynamics, service prices, safety checks,
  margins and acceptance of actual routes are unchanged.
- The fixtures exercise the simulated cockpit and the Sandbox advice
  function. They do not exercise browser controls, station service or
  a live save. An estimate at the same instant does not guarantee
  that a later encounter will still work.

## Boat checks

On `bx_zhqfwjdy`, the two reported messages and the unpriced retrograde
refusal failed the new expectations on the base. The cheaper lunar
departure already passed. All five final cases passed, including the
separate unpowered coast. The three TypeScript projects, scoped ESLint
with zero warnings and scoped Prettier also passed.

The final run passed all 471 tests in 18 files. It used the installed
Vitest binary with `run src/autopilot src/flight/autopilot.test.ts
src/ui/autopilotPrograms.test.ts src/ui/jumpReserve.test.ts tests/autopilot`.
Deleted the assigned disposable sandbox with its logs at 12:38 UTC.
The follow-up Boat lookup returned 404.
