# G179 · When to stop a sideways move

On `e5d337db`, Chromium told the pilot **Uneven ground · Zero rates to
stop** after the first +0.1 m/s East tap at an 8 m hover. Both phone
sizes reproduced it. Two older [panel tests](../../../../tests/landing-deck/panel.pw.ts)
expected that same instruction at 8 m and 15.9 m. Those four checks and
the last-reserve check failed on the original panel.

With the two landing UI files from `705aadc9`, the pilot taps Rate, East
and + three times. Each step from +0.1 to +0.3 m/s shows **Zero rates
once clear**. At 0.3 m/s the test changes only the footprint. The panel
then says **Zero rates to stop drift**. Tapping Zero rates sends three
zero targets. Once drift stops the panel offers Settle.

| Chromium touch view | At 8 m with 0.3 m/s eastward drift |
| --- | --- |
| [320 × 480](crossing.png) | Crossing uneven ground with Zero rates in reach |
| [390 × 844](clear.png) | Clear site with the stop instruction and East target visible |

Both sizes exercise the full sequence. The tests scroll to the controls,
check 44 px targets and hit points, and send browser touch taps. The
isolated deck uses supplied readings and a blank canvas. These checks
do not simulate terrain, fuel consumption or braking and do not cover
physical devices.

With 1.3 m/s drift or a steep slope at 8 m, the deck still says to stop.
At 2.9 m over uneven ground it says to stop and climb. In the Moon
fixture at 8 m, 44 kg gives **Low fuel · Zero rates once clear** and
34 kg gives **Low fuel · Move until clear**.

## Separate finding for the lead

A temporary Chromium probe confirmed G180 on both sizes at 8 m. After
ten East + taps to request 1 m/s, the rough site still gave the correct
crossing cue. On clear ground with zero vertical speed, 0.49 m/s drift
gave the stop instruction. At 0.50 and 1.00 m/s it changed to **Reduce
drift below 0.5 m/s** with an empty pilot line. At 1.00 m/s drift, a
vertical speed of −0.01 m/s repeated the issue and +0.01 m/s restored
the stop instruction. The lead owns this follow-up and its assertion.

## Verification

All 165 panel cases passed on Linux, 55 each in Chromium, WebKit and
Firefox. The three TypeScript checks, scoped ESLint and Prettier passed.
Boat returned 404 after deletion of `bx_b5jkey5u`.

```sh
node_modules/.bin/playwright test --config tests/landing-deck/playwright.config.ts panel.pw.ts --reporter=list --workers=3
pnpm run typecheck
node_modules/.bin/eslint tests/landing-deck/panel.pw.ts --max-warnings 0
node_modules/.bin/prettier --check tests/landing-deck/panel.pw.ts
```
