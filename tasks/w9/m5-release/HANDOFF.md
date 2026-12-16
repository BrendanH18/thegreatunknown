# M5 twin suns and system chart

Production through `5de493000c68b50b9ac972ac1b9804de761715bc`. Tested worker
`af0f08f9b376587caf31c28f26e0e73592526ba6` adds tests only. W4 supplies
both live frames. The viewport excludes the two local IDs from catalogue
points, shares Planck samples across disc, photosphere and marker, and
uses both suns for sky exposure. Worlds remain primary-lit. Distant stars
have a minimum visible point size and compressed display depth past the
camera limit. Real positions, angular coordinates and gravity are unchanged.

Boat bx_b4q2mtk9, detached worker, all passed (25 tests).

```sh
sfw pnpm install --frozen-lockfile
pnpm run typecheck
files=(src/planet/orbital.ts src/render/{sky,skyColour,viewport}.ts src/ui/{system,systemGeometry,systemPlot}.ts tests/m5-suns)
sfw pnpm exec prettier --check "${files[@]}" src/ui/system.css
sfw pnpm exec eslint --max-warnings 0 "${files[@]}"
sfw pnpm exec vitest run src/render/sky.test.ts src/render/viewport.test.ts src/ui/system.test.ts src/flight/sky.test.ts src/planet/orbital.test.ts tests/m5-suns
```

Ran `node tests/m5-suns/run.mjs /home/user/m5-w9/af0f08f9b3` on integrated
`52746d9d406bd6bcc3d5f70305e4d00ebedf0355` with the worker's owned files.
Chromium WebGL2, fixed inspection cameras, inline star jobs, real Sandbox
seed 0, HYG, ticks and target selection. Sol selected and cleared Moon.
For `gen/1/11,0,1/1`, both expected bearings had bright samples, with
8,358 background stars after dropping the injected local duplicates.
Companion B was a warm point and a resolved bright disc on approach.
The relative orbit, Inner planets, search, 252.82 AU ship distance,
2903.0 yr period, zoom, Focus, clear, return and disposal passed.

Inspected all six PNGs under `artifacts/w9/m5-release/` on the Pi.
Orbit labels and controls fit at 960×540 and 390×844. The ship and
primary share a marker position at this scale with separate labels.
The copied logs cover the first successful production and browser runs.
Final captures were byte-identical. All attempts remain in
`~/m5-w9/` on Boat, including the initial two Prettier wraps since fixed.
No native, WebGPU, full jump or end-to-end release claim.
