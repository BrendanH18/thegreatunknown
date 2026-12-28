# G182 · Steep ground and low fuel

G181 (`27da1c75`) landed **161 of 480** matched flights, keeping all 48
landings on `50697699` and recovering 44 of the 45 flights lost since
`12f61cc5`. The one remaining loss was on Mercury. I sent the lead the
replay and a successful alternative. No production code changed here.

## OP125 on Io

Use Sandbox seed 1 at **37.55770877908643°, −137.8569636000006°**.
Rounding to two decimals gives a different footprint. Start in Rate at
zero, 8 m above the ground with 203.04412061637 kg (90 s of hover).
Allow one second per action and choose East +1 m/s. The first reading
is at 0.1 s elapsed, labelled 0 s in OP125.

* On both earlier builds the pilot tapped East at 1.1 s and Zero rates at
  2.2 s, repeating every 7.3 s. After seven stops, **Low fuel · Rough ·
  Adjust East or North** appeared at 51.2 s. The pilot tapped East at 52.2 s.
* At 52.3 s `12f61cc5` said **Low fuel · Zero rates once clear**. Settle at
  60.3 s led to support at 84.8 s with 3.61 kg. On `50697699` the same tap
  brought up **Low fuel · Zero rates to stop**. Two more stops left the
  ship over the slope. The tank emptied at 79.6 s and it crashed at 82.8 s.
* G181 kept the first crossing going. The footprint cleared at 16.8 s.
  Zero rates at 17.8 s and Settle at 24 s led to support at 48.4 s with
  103.17 kg. The [regression](../../../../tests/roughRecovery.test.ts)
  replays the seven historic stops so it still tests the late warning.
  It failed on `50697699` at the exact stop instruction and landed with
  full integrity on both `12f61cc5` and G181.

Starting instead at Rate −0.2 m/s or Settle, take Vertical +1 m/s on
**Raise Vertical to climb**. All three builds ran dry when the pilot waited
for a stop prompt. With a manual Zero rates tap one second after the gap
reached 7 m, then following the panel east, `12f61cc5` landed with 0 and
0.93 kg respectively. Both crashed dry on `50697699`. G181 landed with
49.54 and 68.05 kg.

## Matched flights

Each cell counts supported landings on **`12f61cc5` / `50697699` / G181**.
Each body has six steep sites and four headings per row. The 30 s starts
begin with the fuel warning. The 90 s starts begin with ordinary advice.

| Hover fuel, tap delay | Moon | Mercury | Mars | Io | All 96 |
| --- | --- | --- | --- | --- | --- |
| 30 s, 1 s | 3 / 0 / 3 | 3 / 2 / 3 | 2 / 0 / 2 | 8 / 0 / 8 | 16 / 2 / 16 |
| 40 s, 2 s | 3 / 1 / 7 | 3 / 2 / 4 | 2 / 1 / 4 | 7 / 3 / 10 | 15 / 7 / 25 |
| 60 s, 1 s | 4 / 2 / 10 | 4 / 3 / 7 | 4 / 1 / 8 | 8 / 4 / 13 | 20 / 10 / 38 |
| 60 s, 2 s | 3 / 3 / 10 | 4 / 3 / 7 | 4 / 1 / 7 | 8 / 5 / 12 | 19 / 12 / 36 |
| 90 s, 1 s | 4 / 3 / 11 | 5 / 3 / 11 | 4 / 4 / 9 | 10 / 7 / 15 | 23 / 17 / 46 |

These are deliberately difficult fixed headings. G181 still crashed
319 times, 317 with empty tanks. In 23 of those flights the pilot climbed
and waited for another instruction. The earlier G181 candidate `7d944496`
had the same landing outcomes as `27da1c75`.

### Mercury loss

At −8.78584384675568°, 53.068381649993626° with 40 s of fuel and two
seconds per tap, choose East −1 m/s at 2.1 s. On `12f61cc5` the pilot
stopped over uneven ground at 4.2 s, moved again at 11.5 s and landed
with 27.87 kg. On both later builds the ground cleared at 7.6 s but
**Low fuel · Settle −0.5 now** replaced the stop prompt at 8.2 s.
Settle at 10.2 s carried the ship back over steep terrain at 13.8 s.
It crashed at 28.8 s with 56.46 kg. Completing the pending Zero rates
tap at 9.6 s and taking Settle at 11.7 s instead landed on G181 with
49.86 kg. The other fuelled crash was south at this site with 60 s of
fuel and one second per tap. That flight failed on all three builds.

## Reproduction and checks

Boat `bx_5tup8d9a` ran the `50697699` journey with each revision's
`landing.ts` and `landingRisk.ts` from `src/ui`. The temporary comparison
used the regression's hover setup, 60 Hz physics and Rapier. Use the
following OP125 samples in order, with `k` starting at 1. Keep the first
six points per body where `map.inspect` reports **Slope too steep**.

```ts
const latitude = ((Math.asin(2 * ((k * 0.61803398875) % 1) - 1) * 180) / Math.PI) * 0.9
const longitude = 360 * ((k * 0.75487766625) % 1) - 180
const fuel = ship.dryMass * (Math.exp((seconds * gravity) / exhaust) - 1)
```

Use starting gravity at the ship's radius and Sandbox engine exhaust
speed. Hold one cardinal heading per flight at 1 m/s. Every six ticks
pass the live landing display and session to `createLandingPanel.update`
and read `.ldWarn`, falling back to `.ldPilot`. The probe used stub DOM
nodes, a 100 ms clock and the panel's slider, Zero rates and Settle
handlers. It omitted the excursion UI. No browser or physical input.

Wait on **once clear**, **Move until clear** or a status alone. Use the
chosen heading on East or North, Zero rates on a stop or drift reduction
while translating, Settle on choose, now or Try Settle, and Vertical +1
on Raise Vertical. Restart the timer when the action changes. Require
support and full integrity after another 30 ticks.

All 110 tests in the seven suites passed on G181 with this regression.
Scoped formatting, lint and all three type checks passed. Boat returned
404 after deletion.

```sh
node_modules/.bin/vitest run tests/roughRecovery.test.ts -t "steep slope on Io"
node_modules/.bin/vitest run tests/roughRecovery.test.ts tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot --no-color --maxWorkers=2
node_modules/.bin/prettier --check tests/roughRecovery.test.ts
node_modules/.bin/eslint tests/roughRecovery.test.ts --max-warnings 0
pnpm run typecheck
```
