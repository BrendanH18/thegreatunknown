# Orbital light · survey skiff

Built and tested on Boat `bx_2xyudwuv` from `5b9eecbe`. The flight model,
input, asset files, atlas allocation and upload policy are unchanged.

- Canted, swept solar banks have planar cells, chamfered spars, filtered
  conductors, a grazing glint and separate navigation lights. Rolled hull
  plates, foil, service lights and turned double-wall bells share the
  existing batches. Packed live attributes retain the signed heat channel.
- The Sun and primary drive the warm edge, reflected disc, limb and cool
  fill. The dim eclipse floor is a visibility aid. Reflections and local
  spill are analytic approximations. The beacon pulse stops during warp
  and with reduced motion.
- Fuel and throttle light the liner and aft plates. Pressure confines the
  plume into shock cells. A tapered proxy bounds the ray integral, with
  12 samples in vacuum and 24 in gas, previously 32 throughout. A single
  representative depth approximates occlusion. Earth Return keeps its
  own vehicle lighting and exhaust.
- A submitted 512² ship shadow can be reused through camera motion until
  the ship-relative Sun moves by 0.0001 radians, caster detail changes,
  the map changes or rendering is interrupted by hiding, eclipse or Low.
  Private display hooks always refresh. `vehicleShadowDraws` counts actual
  submissions. `vehicle.update` accepts the optional fourth `hideVehicle`
  argument for Photograph.

## Evidence

The ignored `artifacts/orbital-light/ship/` directory holds production
`original-late-gl-high`, `original-gl-low`, `original-gpu-high` and matching
`final-*` frames with the original camera. These use ordinary flight at
1×, 1280 × 800 High or 390 × 844 Low. The M7 and M8 Playwright runs in
`flight-tests` and `phone-tests` also include the lead's closer framing.
The isolated `final-rig-*`, `final-angles-*` and `final-iso-*` views exercise
lighting, pressure, low throttle and rays along and inside the plume.
`cache-rig-*` compares six poses with forced refresh on each backend.
All 12 comparisons had zero differing pixels.

The five focused Vitest suites passed 27 tests. The M7 and M8 Playwright
projects passed 5 and 3 cases with four project-specific skips. The vehicle
probe passed Chromium WebGL2 and WebGPU at both sizes and Linux WebKit
WebGL2 phone emulation after the earlier eclipse failure in
`draft9-probe.log`. The final run is in `draft11-probe.log`. The shared
model with deployed landing gear rendered on both Chromium backends.
TypeScript, Vite production build, focused ESLint and Prettier passed.
Vite still warns about large chunks. Physical phones and native GPU
timings were outside this assignment.

## Cost

Live skiff buffers including the instanced truss and one shared plume fell
from 1,712,216 to 869,912 bytes. The mesh vertex count fell from 24,318
to 14,688. No new texture or render pass was added.

The fixture in `pair.html` alternates both skiffs in the same Chromium
WebGL2 SwiftShader renderer. It uses the baked atlas, 4× MSAA, scene target,
presentation and blocking readback, without the sky, planet or UI. Each
frame starts on a new animation tick. Each mode has eight warm-up pairs
per run, then 96 pairs with alternating order. High at 1024 × 576 includes
a second run in reverse order. Low at 390 × 844 uses a closer camera at
the same distance for both skiffs. See `paired-summary.json`.

| View | High triangles | High median ms | Low median ms |
| --- | --- | --- | --- |
| Coast | 22,361 → 9,229 | 62.89 → 60.13 | 42.00 → 42.64 |
| Burn | 22,397 → 9,325 | 81.24 → 68.63 | 58.87 → 48.21 |
| Turn | 22,361 → 18,457 | 71.53 → 72.31 | 40.09 → 39.61 |
| Side burn | 22,397 → 9,325 | 86.42 → 72.22 | 56.20 → 44.87 |

Both burns improved consistently. Turn and Low coast were near a tie.
High coast dropped from seven to four draws. These software timings
only describe this fixture. Separate-browser runs in `timing.json` had
more variance and showed slower coast and turn medians. Discarded the
first `same-frame/` timing attempt because rendering repeatedly within
one animation tick suppressed Three's automatic shadow updates.
