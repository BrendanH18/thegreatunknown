# G89 · Impact alerts in atmosphere

The [browser regression](../../../../tests/e2e/impact-alerts.spec.ts) starts a
shared Sandbox approach at `/play?seed=1&body=mars&lat=15&lon=112` and
repeats it with `titan` and `venus`. From a 25 m hover, select Manual,
close surface flight and fly for 0.8 s. Drag is normal with the inherited
hover throttle. Open Flights → Landing controls, set the slider to 3%
and close the deck. At 0.8 and 2.4 s the pilot needs the red **Flight
warning** with **Impact risk · Check thrust**.

## Before G88

With the production bundle at `f5a1067b` (same app source as `44dd7d61`),
Chromium and Linux WebKit both displayed **Drag · no lift** on Mars and
**Drag · Earth heat proxy** on Titan and Venus at both samples. In a
diagnostic run I continued each descent without changing trim. All six
flights ended with **Hard landing** and 0% hull.

| World | Hover trim | Pad gap at 2.4 s | Surface speed at 2.4 s | Final speed |
| --- | ---: | ---: | ---: | ---: |
| Mars | 37% | 15.2 m | 8.18 m/s | 13.1 m/s |
| Titan | 14% | 22.0 m | 2.52 m/s | 7.15 m/s |
| Venus | 55% | 4.48 m | 14.8 m/s | 15.6 m/s |

## Matched captures at 2.4 s

| Flight | Baseline | With G88 |
| --- | --- | --- |
| Mars in Chromium | [Drag](mars-before.png) | [Impact risk](mars.png) |
| Venus in WebKit | [Drag](venus-before.png) | [Impact risk](venus.png) |

The two pairs show the same trim, pad gaps and surface speeds. The red
alert stays fully visible against both the bright horizon and dark sky.

## Verification

On Boat `bx_2wnc57dg`, I applied only the two source files from G88
`c1359144` to the snapshot, checked their Git blob IDs and rebuilt with
`pnpm run bundle --outDir dist-g89`. I kept the baseline build in place
until its tests finished, then served the rebuild as `dist` with the same
Playwright configuration. The checkout revision remained `f5a1067b`.

```sh
pnpm exec playwright test impact-alerts --project=chromium --project=webkit --trace=off
```

The committed test at `9d184c69` failed all six baseline cases at the
first impact text check and passed all six with G88. The rebuilt game
kept Drag at hover and showed the critical warning at both lower-trim
samples. Scoped ESLint, Prettier and the project typecheck passed for
the regression.

These were 1280 × 720 Playwright flights on Linux with Low detail at
0.5 scale and the lunar animation clock. Separate launches confirmed
WebGL2 in Chromium 160 and WebKit 27.2. The test uses real buttons and
the throttle slider. It samples two points in flight and does not measure
the precise warning onset or contact time. Cut and takeover belong to
G88. No native Apple device, account or public service was exercised.

Boat confirmed removal of the sandbox after the captures were retrieved.
