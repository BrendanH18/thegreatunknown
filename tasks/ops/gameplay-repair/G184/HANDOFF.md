# G184 · Crossing a steep site by touch

On `50697699`, both phones told a pilot moving east over a hazardous
footprint **Low fuel · Zero rates to stop**. With G181's final
`27da1c75`, the same readings show **Low fuel · Zero rates once clear**.
All four new cases and the updated full-footprint check reproduced the
old stop in Chromium.

| Chromium touch view | Before | After |
| --- | --- | --- |
| Io at 320 × 480, 1.00 m/s east, 44 kg, steep footprint | [Stop](io-before.png) | [Continue](io-after.png) |
| Dione at 375 × 667, 0.62 m/s east toward +1.0 m/s, 26.5° tilt, 8 kg | [Stop](dione-before.png) | [Continue](dione-after.png) |

The [panel tests](../../../../tests/landing-deck/panel.pw.ts) mount the
production landing deck on a blank canvas. Both sizes exercise both
worlds. Ten + taps on East send a +1 m/s target. At 8 m the powered
crossing continues and cutting power restores the stop. The tests also
check the steep crossing at 5.1 m, the stop at 5 m and the stop at 27°.
Dione's sampled hazard was uneven ground. A separate supplied steep
footprint tests the same lean. The other deck checks retain the climb
warning at 4 m and stop for excessive drift.

Every tapped control passed a 44 px size check and centre and corner
hit tests. The stored tests scroll controls into view before tapping.
A separate Chromium run used touch swipes for the entire control
sequence. From East, revealing Zero rates took two short downward
swipes at 320 × 480 and one at 375 × 667. Returning to Settle took the
same again on Io. At 320 × 480 the site and tilt row was out of view
with Zero rates showing. The warning and fuel remained readable.

## Flight checks

On Boat, a temporary probe sampled the seed 1 landing controller at
10 Hz from an 8 m Rate hover and replayed readings through the browser
fixture. The examples use OP125's site sequence at indices 226, 363
and 708, starting at `arrivalTime`. The pilot requested +1 m/s east
at 1 s. Times below are seconds from hover.

| Site and starting hover budget | Action after clearing | Supported landing |
| --- | --- | --- |
| Io 18.513630°, 36.846926° · 29 s | At 8.4 s the level crossing changed to Settle. Commanded at 9.4 s. | 6.75 kg left |
| Dione −16.108242°, −172.586574° · 45 s | Zero rates at 11.6 s, Stopping drift, Settle at 12.8 s | Empty |
| Dione 7.041470°, −16.780426° · 45 s | Zero rates at 6.9 s, Settle at 9.4 s | Empty |

Half a second after landing, all three had full integrity and supported
gear. Both Dione flights ran dry during contact. During powered
Settle the warning changed to **Low fuel · Impact risk** from 13.1 to
23.1 s and 9.6 to 16.8 s respectively before returning to a Settle
status. The warning did not cancel the command. These flights had
little margin. The checks do not establish that a later tap, a
different heading or another site would work.

The flight probe used timed commands. The browser checks used supplied
readings and touch input. Neither measures physical phone performance.

## Verification

Boat `bx_p95av8g9` used `50697699` with G181's final landing risk file
and these tests. All 177 panel tests passed, 59 in each of Chromium,
Firefox and WebKit. TypeScript, scoped ESLint and Prettier passed.
Boat returned 404 after deletion.

```sh
node_modules/.bin/playwright test --config tests/landing-deck/playwright.config.ts panel.pw.ts --reporter=list --workers=3
pnpm run typecheck
node_modules/.bin/eslint tests/landing-deck/panel.pw.ts --max-warnings 0
node_modules/.bin/prettier --check tests/landing-deck/panel.pw.ts
```
