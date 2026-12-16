# M4 return cockpit

Tested production source `0725fa8837ba7448661866adae8725b79f4dfbca` on
`82554ad19375bf977a9ef3e90d730f6e84acf800`. Use the existing entry-camera
factory and cycle 1 → −1 → 2 → 1 after successful withdrawal. Mount
`mountCockpit(host)` from `tools/flight/return-cockpit/index.mjs` once,
call `show(page, side)` on publication and `dispose()` on exit. W8 owns
the host, controls and publication. No flight command originates here.

The forward eye follows the glazed deck, including angular velocity.
Upright on the pads it sees sky. The left instrument shows vertical rate
against zero, the centre shows attitude and the right shows throttle.
The strip gives the numeric readings across all three views. Altitude
uses the Earth reference radius. AGL uses radial centre clearance, replaced
by signed pad clearance during contact. Speed, up and drift follow rotating
Earth. The plume and air gauge use the same committed ambient pressure.

## Checks

On bx_xssgn86s with frozen dependencies installed by
`sfw pnpm install --frozen-lockfile`, Prettier and ESLint passed on changed
sources, as did `sfw pnpm exec vitest run src/render/cockpit.test.ts tests/m4-cockpit`
(7 tests). `sfw pnpm exec tsc --noEmit -p artifacts/tsconfig.cockpit.json`
passed on the owned modules and imports with node and vite/client types.
The first isolated config omitted Vite worker types. Full
`sfw pnpm exec tsc -p tsconfig.node.json --noEmit` reported existing errors
in flight-profile.manual.ts and orbit-review/fixture.ts on this foundation.
The lead owns the corrected foundation and integrated gates.

In `~/tgu/artifacts/w2/m4-release/app` the isolated scratch command
`net xvfb-run -a node artifacts/smoke.mjs` used a loopback-only network
namespace, Vite build and Chromium SwiftShader. The input was C4002's
archived Chromium ascent-normal.gz at de3b34df, ticks 39401 and 39549.
Both snapshots went through returnOptics with actual map decoding, terrain,
catalogue, shadow and plume passes. WebGL2 1280×720 and WebGPU 390×844
passed 16 presentations in total, including stamp, gear, confinement, gauge
overflow and retirement checks. Eye clearance was 12.33 m in the supported
seat and 22.17 m in the climbing seat. GL issued render pass performance
warnings. No browser errors. These are saved endpoints with the instrument
strip in isolation. Integrated controls, full journeys and hardware remain
outside this check.

Logs and originals remain in `~/tgu/artifacts/w2/m4-release/proof/0725fa8837ba7448661866adae8725b79f4dfbca/`
including `check1/browser.log` and the 16 original captures. The earlier
shader type and formatting failures are preserved under ef85c8ec.

Inspected the two originals in `artifacts/w2/m4-release-0725fa88/` on pi5.
`gl-2.png` shows the sky-facing seat, level zero-rate bar, signed pad gap
and 0% throttle. Fine divisions of the dim throttle scale partly merge at
this resolution. `gpu-4.png` shows a distinct hull, braced legs, blue
exhaust and ground shadow at 39% command. Terrain detail softens toward
the horizon. Both numeric strips were readable, including shield caution.
