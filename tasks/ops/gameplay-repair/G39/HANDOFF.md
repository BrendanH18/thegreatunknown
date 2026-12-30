# G39 · Saturn capture estimates

> **Later changes**
> The older frames suggested revisiting Stormwatch immediately after
> paying for the lift. See the revised [departure risk](../lead/saturn-flyby.png)
> and [fare margin](../lead/saturn-fare.png).

The departure search switches to the star at the edge of a planet’s
sphere of influence. Flight still feels that planet out to 1.25 times
the radius. The quote now uses the planned finite burn to estimate the
speed lost climbing that last stretch. For new interplanetary departures
it budgets 1.5 times the loss, rounded up to whole m/s, with the previous
allowance as a minimum. Turning and changes to the approach speed can
make capture dearer too. The largest equivalent correction in these
Jupiter trials was about 1.4 times the speed loss. This is an empirical
estimate. Other trajectories can still fall outside the range.

The quote prices a shorter braking burn and a wider ellipse before
counting any jump fuel at risk. If the larger allowance could cost a
fare, the pilot sees the lower fuel estimate and a warning in place of
an unreliable high point. If even that cannot cover capture, the quote
shows the maximum affordable correction, warns of insufficient braking
fuel and retains the all-fuel consent step in Exploration.

Route search, the original fuel goal in flight, the 25 m/s steering
reserve, resumed approaches and flight controls are unchanged. No
existing test contract changed. The lead owns the shared documentation.

## Flight measurements

I reproduced all five misses from the [G16 high orbit](../G16/evidence/high-orbit.json).
For later windows I advanced the epoch and Kepler state together before
asking for the route. I repeated the same departures with the change,
using the real actions, clock, guidance, fuel and n-body stepper. The
fixture uses the saved engine level 3, 17,500 kg of propellant and the
same high orbit. These are simulated flights without wall-clock waits.

| Days later | Previous high, km | Revised high, km | Flown high, km | Corrections quoted / flown, m/s | Fuel left, kg |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 1,648,451–1,802,890 | 1,648,451–2,075,659 | 1,946,210 | 121 / 78.3 | 1,135.46 |
| 900 | 5,075,781–6,705,823 | 5,075,781–10,412,281 | 7,730,411 | 106 / 61.4 | 1,135.12 |
| 2,500 | 319,075–327,486 | 319,075–350,631 | 337,805 | 178 / 85.2 | 1,137.91 |
| 4,500 | 186,187 | 182,376–209,753 | 206,323 | 332 / 265.0 | 1,139.82 |
| 6,500 | 813,960–854,612 | 813,960–931,669 | 898,981 | 134 / 82.2 | 1,136.93 |

All five retained the 1,100 kg estimate. The [original departure](capture-0.png)
still quotes 5,810 m/s and 21.6 years including the wait. Its [legs](legs-0.png)
show departure in 55 days 14 hours. I measured 76.09 m/s of course
correction and 2.24 m/s of approach correction from burn fuel using
`split` in the flight harness. I could not reproduce the separate
151 m/s figure. A changed encounter speed also affects the final orbit.

Five more level 3 flights at +1,200, +1,800, +2,000, +3,400 and +4,800
days finished inside their revised high-point ranges. At +1,800 the
all-fuel route succeeded with 28.05 kg. At +2,000 the pilot kept
1,135.01 kg. As a separate stock-engine comparison, I repeated the five
tabulated launches at engine level 0. All five high points fell inside
the new ranges. At day zero that ship reached 2,653,788 km with 535.24 kg
against 500 kg quoted. The other four kept over 1,100 kg.

## Marginal windows and recovery

* [At +1,600 days](capture-1600.png) only 50.98 m/s fit for corrections.
  The ship used 54.93 m/s. Autopilot stopped on approach with 811.19 kg,
  needing 619 m/s with 615 available. Retrying gave the same refusal.
  Shepherd requires a bound orbit for a tow. From that saved simulation
  state I scheduled a single −590 m/s prograde burn at the computed
  periapsis, about 94.49 days later. **Fly the burn plan** completed the
  burn and left a bound orbit with 28.71 kg. Shepherd then offered a
  free tow with 11.29 kg of supply. This used the precise trajectory
  and game actions. I did not test finding the burn time by eye or
  completing that tow in the browser. A safer choice before leaving is
  to wait and check for a better departure.
* [At +7,800 days](capture-7800.png) the earlier 7,270,739–11,083,490 km
  estimate missed the actual 11,720,151 km. The revised 126 m/s allowance
  could leave only 500 kg. The actual 52.75 m/s correction let the
  computer retain 1,134.77 kg, just as before. Shepherd offered a tow
  with 841 m/s available against 6,023 required.

All 17 paired flights kept the same quoted departure and arrival times,
final messages and fuel to 0.01 kg. Simulated finish times varied by up
to ten seconds. Arrival dates and low points remain approximate. At +900
days the low point was 3,730 km against about 3,494 km. At +1,800 days
arrival was about 75 days later than estimated on a multi-year flight.

## Checks

Boat `bx_nwt88tz6`, starting at `b566d85e`. TypeScript, the production
bundle, scoped ESLint and Prettier passed. All 405 Vitest cases in 14
files, six Saturn phone cases and 12 transfer reserve cases passed.
An earlier WebKit process crashed while creating a context. A separate
WebKit run and the final combined run both passed without retries.

```sh
pnpm run typecheck
pnpm exec vitest run src/autopilot/ src/flight/autopilot.test.ts tests/autopilot/ src/ui/jumpReserve.test.ts src/ui/autopilotPrograms.test.ts --maxWorkers=2
pnpm run bundle
pnpm exec playwright test -c tests/m6-onboarding capture-estimate.pw.ts --project chromium --project webkit
pnpm exec playwright test transfer-reserve.spec.ts --project chromium --project webkit --workers 1
```

The phone tests restore through guest recovery in the bundled game at
390 × 844 with touch. They check the quote, fuel, warnings, consent and
expanded legs. The screenshots are from Chromium. The existing panel
suite checks the Moon, Mars and consent through rotations down to
320 × 568 and 568 × 320. These are Linux software browsers. No native
device, account or new end-to-end browser flight was tested.
