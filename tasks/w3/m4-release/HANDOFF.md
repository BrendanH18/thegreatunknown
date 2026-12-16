# M4 Earth sky

Tested source `fadc11e3f1867203d7205eb8cd9a54cf6d9d7a44` on release foundation
`10f2deb1caaed0ec067d9010688fb12f6063972c`. Keep both Earth calls, including
the seventh argument in return-optics, and the integration build's ES workers.

At positive local solar elevation, stellar points blend to an approximate
solar V flux scale per projected pixel. The blend reaches daylight over one
scale-height horizon dip, then recovers the space exposure between 8.5 and
120 km. It does not model refraction or change sightlines, the diffuse field
or atmospheric transmission. The two inline sky workers retire on cancellation
or 30 s silence. The catalogue remains a single-use voyage handoff.

## Checks

Passed on detached Boat bx_95c74j8b. Logs, including initial format and runner
lint failures, remain in `~/tgu/artifacts/w3/m4-release`. Scope below is the
changed runtime files and the new test directory.

```sh
sfw pnpm install --frozen-lockfile
scope="src/render/deepSky.ts src/render/deepSkySet.ts src/render/sky.ts src/render/earthCamera.ts shaders/render/deepSky.ts src/universe/galacticLight.ts src/universe/nebulaWindow.ts tools/flight/return-optics/index.mjs tests/m4-sky"
sfw pnpm exec prettier --check $scope
sfw pnpm exec eslint --max-warnings 0 $scope
sfw pnpm exec vitest run src/render/sky.test.ts src/render/earthCamera.test.ts src/universe/firstSky.test.ts tools/catalogue.test.ts tools/universe/cells.test.ts tests/m4-sky
pnpm run typecheck
node tests/m4-sky/view.mjs artifacts/w3/m4-release/view3
```

Use a fresh output directory for each capture. All 60 tests passed, including
length-present and headerless delivery, truncated EOF, cancellation and stale
reply rejection. The Chromium WebGL2 smoke check used the Earth camera,
real workers, one HYG request, 4,049 catalogue rows and a single 7,171-point
publication. At 2 km with the same inertial sightline and Sun at +30° and
−30°, the upper third had 0 and 2 isolated green peaks respectively (over
25 codes above all four neighbours). This measures visible contrast only.
The 640 × 360 originals and receipt are in Boat's `packet/` and the main
checkout's ignored `artifacts/w3/m4-release/`. The daylight view is cloudy
and dim at the camera's default exposure, with no conspicuous stars. The
night view shows bright and faint points. The poses differ in cloud cover
as well as illumination. The lead covers the integrated return flight,
packaging and full release gates. Native GPU and mobile results are outside
this check.
