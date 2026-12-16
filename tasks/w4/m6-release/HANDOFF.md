# W4 · M6 Moon course

The verified source and tests are at `c255d6de688987b666d9d0a9cac39cc2d7a3606d`
on `feat/w4/m6-release`, based on game `4cc0372a387503c111174bea3b03befe1a33c7eb`.
The card and contract are from `2089117b3aea38a8b87ca51b7433fb8ce00bb517`.
The first integration pin was `b6ea39bc`.

## Pilot contract

[lunarPlan](../../../src/physics/lunarPlan.ts) reads one paused Orbit session.
Select Moon in Sol and let the forecast settle. W6 can display the returned
title and detail and offer a fresh editable copy of the optional burn. Subtract
the **full** paused reference from the absolute TDB epoch for the T+ input.
Add burn, checking the projection, coasting, arming and paying for the burn
remain separate pilot actions. No writes to flight, planner, journal or saves.

| Stage | Time in J2000 TDB seconds | Prograde / normal / radial in m/s |
| --- | --- | --- |
| Depart Earth | 21,079,830 | 3,128 / 0 / 0 |
| Correct approach | 21,133,820 | −223 / 721 / 85 |
| Brake at Moon | Current Moon-primary closest approach rounded to a minute | −600 / 0 / 0 |
| Lower periapsis | Next apoapsis rounded to a second | Calculated retrograde / 0 / 0 |

The first two windows use the [stock flight](../../../README.md#reach-the-moon)
and compare forecast positions **and velocities** to the parking and
post-departure coasts. The departure checkpoint is 100 s before the node
so the initial one-orbit projection covers it. Fuel must match the stock
engine, with up to 5 kg per turn beyond the main impulse. The planner's
40 s warp alert sets the latest draft time before finite ignition. Plan
before 21,079,664.83 and 21,133,762.34 respectively on the tested route.
Reopen Orbit promptly after each alert and execute within about 10 s.

After correction, coast through the approach warning until Moon is primary.
The stock inbound check covers closest radii of 5–8 million metres within
10,000 s of 21,377,100. Capture and lowering both check the post-impulse
conic at the rounded epoch. Lowering follows the shared-apoapsis calculation
from `9a9172cd:tests/journey/lunar-survey/orbit.ts` and aims for 300 km
above the mean surface. A missed high point can be planned again next orbit.
These are bounded estimates. Different coasts can change the timing, fuel
or outcome. A displaced start, altered engine, stale forecast or incompatible
orbit does not receive a replacement command.

## Verification on Boat

Fresh detached checkout in `~/w4-m6-release` on `bx_958myym6`. Earlier
work in `~/tgu` was left intact. The frozen install reused the pnpm cache.
The following checks passed at the verified source pin.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check src/physics/lunarPlan.ts tests/m6-lunar-plan
sfw pnpm exec eslint --max-warnings 0 src/physics/lunarPlan.ts tests/m6-lunar-plan
sfw pnpm exec vitest run --no-file-parallelism tests/m6-lunar-plan src/flight/actions.test.ts src/flight/ticks.test.ts src/physics/forecast.test.ts src/physics/prediction.test.ts src/ship/guidance.test.ts
sfw pnpm run typecheck
```

77 tests passed in six files. The [new flights](../../../tests/m6-lunar-plan/course.test.ts)
use ordinary actions, 60 Hz ticks, the game surface, forecast, guidance,
pilot and progression. Both began with Earth scan and dust, selected Moon
after a short coast and executed all four paid burns. The two rows vary
the coast between departure and correction. The later transfer used high warp.

| Outbound coast | Brake epoch | Lower epoch and speed | Lunar periapsis altitude | Fuel left |
| --- | ---: | ---: | ---: | ---: |
| 23,000 s at 1,000× | 21,377,100 | 21,405,654 at −250 m/s | 297.14 km | 2,194.43 kg |
| 53,000 s at 100× | 21,376,680 | 21,404,755 at −248 m/s | 297.38 km | 2,198.14 kg |

Both refused collection above 500 km, then collected for 10 data and
4 resources total. Both stayed bound for another full orbit without fuel
loss. Tests also cover expired departure, correction and braking, another
apoapsis, a 1° displaced insertion, a changed engine, stale data, existing
nodes and a real partial abort retaining the paid fuel.

## First failures and limits

Logs remain under `~/w4-m6-logs`. The first test type check at `c720b372`
rejected a synchronous audio unlock stub. The corrected stub returns a
promise. See `type-c720b372.log`. The first source also needed Prettier
layout changes, recorded in `b6ea39bc.diff`.

At `45a7d1fd` the initial 25 km and 0.5 m/s correction check refused a
long 100× passive coast. The measured offset after 53,000 s was 26.96 km
and 1.376 m/s. Flying that correction manually confirmed a bound encounter.
See `slow-window.log` and `numerical-approach.log`. The revised 35 km and
2 m/s limits retain the time, fuel and trajectory checks. The slower coast
is now a full regression flight. Final logs are `flight-c255d6de.log`,
`type-c255d6de.log`, `format-c255d6de.log` and `lint-c255d6de.log`.

W6 owns the editor and ordinary browser flight. This W4 run made no UI,
dynamics, services or public changes. Full release gates and independent
review remain with the lead. No evidence files were transferred.

`boat stop bx_958myym6 --exact` completed unforced at 17:49:30.741 UTC
on 16 December 2026. `boat info bx_958myym6` confirmed the stopped state
and verified the snapshot at 17:49:30.701 UTC. `boat snapshot latest bx_958myym6`
confirmed generation 35, `1b3684b3-c64f-4ca0-846d-00ce2bc0399c`, completed.
