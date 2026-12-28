# G159 · Filing Two bearings after a vertical launch

Base `2477da30` · [Controller tests](../../../../tests/surfaceSurvey.test.ts)
at `1e44a6aa` · Boat `bx_hhvtpjuk` at `091365c1` with matching game code.

## Pilot route

Use seed 1, longitude 0°, stock Exploration and 18,000 kg on stable
support. Scan, Collect, file First light and accept Two bearings. Reload
and Launch. On Enceladus, Miranda and Mimas, To orbit refuses. At 6 m
Pad gap use Level and full throttle, Cut at the indicated Up speed and
coast to 3 km Pad gap. On Deimos keep Launch's Rate +3 m/s and Cut at
89 m instead. Close the landing panel and Scan the moon at 1×.

Reload after the first reading. Open Orbit immediately. Enter these
values for a new burn with Radial 0. T+ is seconds from the paused
flight. These are examples for the sites and Cut timings flown.

| Moon | Latitude | Up at Cut | T+ | Prograde | Normal | Fuel after burn |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Enceladus | 30° S | 100 m/s | 1120 | 0 | +153 m/s | 16,653 kg |
| Miranda | 15° S | 100 m/s | 1980 | 0 | +115 m/s | 16,851 kg |
| Mimas | 0° | 30 m/s | 400 | 0 | +113 m/s | 17,229 kg |
| Deimos | 15° N | 3 m/s | 300 | −2.3 m/s | +3.7 m/s | 17,953 kg |

Add burn, check the forecast and choose **Coast at 100× and execute
next burn**. Wait for Burn complete. Use 100× again until just past
45° (tested at 46°), return to 1× and Scan. File the report. All four
reloads retained both readings, First light, a single discovery, 5 merit
and full integrity. No fuel or state edits after launch.

## Why this works and where it stops

- Circularize at apoapsis is unavailable. Enceladus has a 487.5 km sphere
  of influence. The climb peaks near 306.6 km from the centre, beyond the
  autopilot's half-sphere limit. Miranda and Mimas also exceed that limit.
  Deimos would leave its sphere before apoapsis.
- On Enceladus a +143 m/s Prograde burn at the highest sampled chart
  point (T+1081) earned the second scan, but only raised the low point
  to 205 km from the centre, inside the moon. Normal adds sideways speed
  even with imperfect timing. T+1100 and Normal +153 also worked with
  the panel opened immediately and 30 s after the first scan. On Deimos
  the earlier burn brakes the climb. The same entries worked after
  30 s and 60 s of reading time.
- Late Cut changes the plan. At Up 110 m/s and 30 s after the first scan,
  the Enceladus flight used T+1300 and Normal +150. Miranda used T+2420
  and Normal +110. Both filed successfully. Recalculate for the live ship.
- A separate probe coasted at 100× for another estimated period after
  reloading each filed report. Minimum observed mean heights were 46 km
  on Enceladus, 59 km on Miranda, 8.9 km on Mimas and 712 m on Deimos.
  Tides change the path. On Mimas the instantaneous low point at 46°
  was only 1.47 km above mean radius, below the 1.59 km terrain bound.
  These flights establish a survey route, with no long-term stability
  guarantee.

## Scope and checks

The tests use the actual forecast, chart readiness check, burn controller,
flight clock, scanner, mission tracker and journey recovery. They substitute
the view, devices and storage. No browser, live services or installs.
The test-local `bearingPlan(flight)` supplies the table entries at absolute
times. Replace it with the integrated estimate when available. The tests
do not exercise future draft UI or guidance.

All 125 tests passed in `tests/{surfaceSurvey,surveyJourney}.test.ts`,
`src/game/{sandbox,missionBrief}.test.ts` and `src/flight/actions.test.ts`.
The browser, worker and Node TypeScript checks passed. ESLint with zero
warnings and Prettier passed on the changed test. Its Git blob matched
the Boat copy.
