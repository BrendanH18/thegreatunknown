# G183 · Following Rate over uneven ground on small moons

The [flight regression](../../../../tests/lowGravityTraverse.test.ts)
uses the [landing panel](../../../../src/ui/landing.ts) and the real Rate
controller. Five of seven cases failed on `50697699`. G181 at `27da1c75`
fixed both 8 m flights. The three 5.1 m cases still failed until the lead
aligned the lean allowance with the 5 m climb warning in `45c7f6c8`.
Only the test and this handoff belong to G183.

## Uneven sites

Boat `bx_xv4nwxyk` flew the same headings with 300 s of nominal hover fuel.
The counts are landings with full integrity and sustained support.

| Moon | OP125 sample indices | 8 m base | 8 m G181 | 5.1 m G181 | 5.1 m with 5 m cutoff |
| --- | --- | ---: | ---: | ---: | ---: |
| Mimas | 918, 1483, 5603 | 2/12 | 12/12 | 1/12 | 12/12 |
| Dione | 363, 708, 872 | 11/12 | 12/12 | 11/12 | 12/12 |
| Enceladus | 2847, 3812, 4012 | 9/12 | 12/12 | — | — |
| Tethys | 766 | 4/4 | 4/4 | — | — |
| Rhea | 2567, 4615 | 6/8 | 8/8 | — | — |

On Mimas 918 northbound, the first move came at 1.1 s. At 2.4 s the
ship had leaned 11.22° with just 0.0076 m/s drift. The original panel
changed **Zero rates once clear** to **Uneven ground · Zero rates to stop**.
The pilot stopped four times and ran dry at 40.4 s. On Dione 872 northbound
the panel switched at 2.3 s, 10.37° and 0.0167 m/s. Ten stops exhausted
the tank. The corrected flights each needed one stop on clear ground.

| Northbound | Zero rates | Settle | Supported | Fuel left |
| --- | ---: | ---: | ---: | ---: |
| Mimas 918 from 8 m | 18 s | 42.2 s | 71.4 s | 13.10 kg |
| Dione 872 from 8 m | 37.3 s | 50.2 s | 75.7 s | 60.76 kg |
| Mimas 918 from 5.1 m | 18 s | 42.2 s | 66.4 s | 13.53 kg |
| Dione 872 from 5.1 m | 37.3 s | 50.2 s | 69.8 s | 62.45 kg |

At 5.1 m, G181 still prompted 164 stops over uneven ground across the
24 flights. Changing the cutoff left one. Eastbound on Dione 872 the gap
fell through 5 m at 7.8 s during a 26.5° lean. The deck called for
**Low gap · Zero rates, then climb**. At 8.8 s the pilot stopped with
4.95 m left. **Raise Vertical to climb** followed. The ship landed with
66.42 kg. The regression checks the handover at the actual slope.

At 3.1 and 4.8 m the two northbound flights still called for a stop at
10° and a climb with ample fuel. All four landed. With 30 s of hover fuel,
both sites at both heights still called for a stop under the fuel warning.
All four ran dry. The 5 m change left these flights unchanged.

## Method and limits

For each body, inspect the seed 1 flight surface with the real landing
map. Take the first three **Uneven ground** samples available and the
first six **Slope too steep** samples for the separate steep check.
OP125's sequence for integer k from 1 to 6000 uses degrees.

```ts
const latitude = ((Math.asin(2 * ((k * 0.61803398875) % 1) - 1) * 180) / Math.PI) * 0.9
const longitude = 360 * ((k * 0.75487766625) % 1) - 180
```

The temporary sweep and committed cases used an upright Sandbox hover at
arrival time, with Δv equal to local gravity times the hover budget.
Turning also uses propellant. Physics ran at 60 Hz. Every 0.1 s the pilot
read the warning or pilot line from `createLandingPanel.update` with a
minimal Node DOM and a stubbed field log. Each action needed one continuous
second of the same instruction. A fuel prefix alone kept the timer.
Adjust meant one fixed cardinal heading at 1 m/s per flight. Zero rates
cleared the targets. Settle selected −0.5 m/s. For a requested climb the
pilot chose +1 m/s and began timing a stop at 8 m. That height was a
pilot choice. Support had to last another 30 ticks. No browser or device
layout was tested.

Both northbound 8 m flights also ran dry and crashed on the base at
600 s of fuel. G181 landed both. At 75 s only Dione landed, dry. At
40 s neither did. Long steep slopes remain a separate risk. At 8 m and
300 s of fuel, the base landed 0/24 on each moon. G181 landed 6/24 on
Mimas and 3/24 on Dione. In 36 of the 39 losses no clear patch appeared
while powered. Those runs kept the same heading even after a climb.

## Verification

With the lead's `45c7f6c8` landing logic and braking tests overlaid on
`50697699`, all 116 tests in eight suites passed, including the seven
new cases. Prettier, ESLint and all three TypeScript checks passed.
The 48 uneven flights at 8 m matched G181. The 24 flights at 5.1 m
matched the temporary 5 m experiment. The steep outcomes and the
3.1 and 4.8 m results matched G181. The sandbox returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/lowGravityTraverse.test.ts tests/roughRecovery.test.ts tests/landingBraking.test.ts tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts --reporter=dot --no-color
node_modules/.bin/prettier --check tests/lowGravityTraverse.test.ts
node_modules/.bin/eslint tests/lowGravityTraverse.test.ts --max-warnings 0
pnpm run typecheck
```
