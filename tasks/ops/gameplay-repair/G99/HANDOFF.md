# G99 · Keep braking advice visible when opening Landing controls

OP36 reproduced on `04e36180` in Boat `bx_kcq8xu2t`. With the landing
panel open, the first Rate cue waited for 5 km. Even selecting Rate
immediately, Mars falls from 60 and 104 km ended at approximately 198
and 555 m/s down. Falls from 60 and 100 km over the Moon ended at 173
and 389 m/s down. The temporary OP36 probes logged the last sample
before loss. Their test runner reports completion even on a crash.

## Behaviour in f490eb8f

[The panel](../../../../src/ui/landing.ts) receives the pause flag and
borrowed session from [play](../../../../src/flight/play.ts). In Manual
and Level the red **Fast descent · Rate to brake** cue uses the
[flight warning calculation](../../../../src/ui/landingRisk.ts) in
atmosphere and in vacuum. Above 5 km it checks the direction of thrust,
orbital motion, the coasting periapsis and the room to brake after
ten seconds. It takes the smaller clearance from the HUD and the terrain
reading, so opening over a valley cannot defer the alert. A distant lunar
impact forecast can appear well before Rate is needed. The forecast and
then the brake command take priority over the changing terrain text.
The site indicator remains visible.

The panel and HUD share the test for a guided orbital descent with room
to turn and brake. This includes Descend started independently from
Autopilot, which can leave the panel in Manual. A healthy local Approach
does not ask for touchdown speed on its way to hover. The paused forecast,
the command and throttle handlers, the computer and flight physics are
unchanged. No edits to the pilot or note text assigned to G100.

## Real deorbits

The [journey tests](../../../../tests/panelDescent.test.ts) start in
circular equatorial orbits, seed 1 Sandbox, heading 90°. Hold Retrograde
for 30 s and burn at full thrust until tangential speed falls below
230 m/s on Mars or 30 m/s on the Moon. Release thrust and choose Level
for the Moon. Open the controls then or on the first visible HUD alert.
Wait three simulation seconds after the panel recommends Rate, then
choose Rate. A diagnostic copy logged the terrain readings in metres.

| Start | Panel opened | Pad gap at Rate cue | Down, m/s | Pad gap below 1 m/s down |
| --- | --- | ---: | ---: | ---: |
| Mars 60 km | After burn | 10,897 | 421 | 4,173 |
| Mars 104 km | On HUD alert | 21,466 | 647 | 7,304 |
| Moon 60 km | After burn | 10,002 | 375 | 3,223 |
| Moon 100 km | On HUD alert | 15,496 | 493 | 4,381 |

The OP36 probes used reference altitude less 8 m outside the terrain
envelope. Their corresponding readings for the two high starts were
21,085 m and 16,761 m. The permanent tests check the actual panel
estimate and flight outcome. They also monitor every tick of both lunar
Approach and Autopilot Descend from 30 km to hover. Each spent over
120 s braking below 5 km without a descent warning.

## Browser evidence

Production bundle from `f490eb8f` in Chromium, WebGL2 on Boat, Low at
0.5 resolution scale, touch emulation
and the [lunar clock](../../../../tests/lunar/clock.ts). These are
separate restored test states for checking the rendered controls. The
deorbits above use actual burns with no edits to velocity or fuel.

* [Moon before opening](moon-closed.png), [forecast on opening](moon-opened.png),
  [brake command](moon-brake.png), [320 × 568](moon-short.png) and
  [Rate slowing the ship to 0.00 m/s down](moon-stopped.png). Follow
  the [touch test](../../../../tests/e2e/panel-descent.spec.ts) at
  390 × 844. Choose Fly silent, check the shorter layout after the
  three-second delay, return to 390 × 844 and tap Rate. The last frame
  is 37 s later. Lateral drift remains. The clock read 264 ticks at
  opening, 988 at the Rate tap and 3,208 at the final frame.
* [Mars alert](mars-closed.png), [panel opened at the same tick](mars-opened.png)
  and [Rate firing](mars-rate.png) at 1280 × 800. Use the same lunar
  fixture with Moon IDs replaced by Mars IDs, position (3,520,500, 0, 0) m
  and velocity (−780, 210, 15) m/s. On the first atmospheric “Impact
  risk · Thrust off”, open Flights → Landing controls. Wait three seconds,
  choose Rate and advance two more seconds. The clock read 5,264 ticks
  on opening and 5,564 at the last frame.
* [Independent Descend braking](autopilot.png) at 390 × 844. Resume the
  same lunar fixture with 18,000 kg fuel and a circular 30 km orbit
  starting on +X, travelling along +Y. In Autopilot choose Descend and
  hover at 250 m. Open Landing controls 40 ticks after engaging.
  The panel shows Manual as the selected local mode. The separate
  Autopilot readout shows who is flying. At 6,604 clock ticks the panel
  has no brake alert.

## Verification and limits

On the assigned Boat, all 139 cases across panelDescent, descentWarnings,
atmosphericDescent, landingRisk, landingJourney, actions and guide passed.
Project typecheck, scoped ESLint and Prettier passed. The Vite bundle
reported its large chunk advisory. The new touch test passed in Chromium
and WebKit. All 14 Chromium landing panel tests passed, as did the
production shared-hover pause and rotation, held-throttle switch to Level,
and touch Approach takeover and Rate recovery checks.

The six source and test blobs matched the Pi checkout. A Git merge-tree
check with G100 at `4757e5d4` found no conflict. Combined flight testing
and independent review belong to the lead. The estimate does not predict
future terrain, drag, steering or fuel consumption. Arresting the fall
still leaves drift, site choice and touchdown to the pilot. These checks
used software rendering and simulated touch, with no native hardware,
hosted services or accounts.

Boat returned 404 for the assigned sandbox after deletion.
