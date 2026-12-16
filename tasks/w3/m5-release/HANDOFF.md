# M5 · Galactic atlas light

Tested `94d2521663f0f0ef267a8e99ac62c1b7007fdd1e` on `19b432d1`.
Call `galaxyChart(seed, signal)` once per atlas seed, abort on replacement or
close, and reuse the pixels across pans. The 1024² sRGB square spans 112,000 ly.
Its centre is the Galactic centre. Galactic X points left toward Sol, Y up.
The texture provides no IDs or targets. W2's `77ea5f72` crop and lighter
composition use this convention.

The face-on column uses the existing density model, vertical light scales
and extinction law. The spherical bulge column, patchy dust sheet, young
associations and colour stretch are display approximations. Seeded grain
does not populate the voyage. The rim fades within the chart boundary.

## Verification on bx_95c74j8b

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check src/universe/galaxyChart*.ts tests/m5-galaxy
sfw pnpm exec eslint --max-warnings 0 src/universe/galaxyChart*.ts tests/m5-galaxy
sfw pnpm exec vitest run tests/m5-galaxy
node tests/m5-galaxy/view.mjs artifacts/w3/m5-release/view4
pnpm run typecheck
```

All passed. Use a fresh capture directory on repeat. Tests checked the
bar axes, arms at the solar radius, seed 0 replay after 4294967295, abort,
malformed output and timeout. Chromium cancelled the first inline worker,
then produced seed 1 in 369 ms including startup under the preview CSP.
The transferred buffer is 4 MiB and the noise table 256 KiB. This single
Boat timing excludes W2's canvas and makes no native-device speed claim.

The original chart, timings and logs remain in
`~/tgu/artifacts/w3/m5-release/{view4,pin4-*.log,pin4.sha256}`, verified at
snapshot `9107c9cd-a454-4146-bed2-1bb8f695c310`. Earlier failures in strict
typing, formatting and runner lint are preserved. The lead owns combined gates.

## In-game composition

Inspected W2's original atlas canvases in the lead checkout at
`artifacts/w2/m5-release/1280.png` and `390.png`. Both show Sol left of the
warm centre, four cool arms, faint broken lanes and a gradual dark outer
edge. The selection outline, region names, scale and direction key are
legible at both sizes. The arms look regular at this zoom. The bar blends
into the bulge, and individual dust knots are less apparent in the smaller
desktop raster. These stills show the chart area only. They do not establish
motion, surrounding controls or native phone performance.
