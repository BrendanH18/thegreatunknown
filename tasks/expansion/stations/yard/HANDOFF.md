# Yard · orbital stations

The five ports use original procedural geometry, lettering and a single
local TSL material. They have no texture downloads, added scene lights,
shadow draws or external assets. The flight renderer owns one
`createStation(scene)`. Call `update(session, observer, sun)` with the same
presentation pose, camera frame and unit Sun direction as the ship.
Release the subsystem with the scene. A missing station, a primary mismatch
or range beyond 30 km releases the mesh, geometry and material.

## Approach and clearance

The lip is at local zero. The entire hull lies between z = −29 m and 0 m
and within 52.55 m of the Z axis. The forward 4 m fits inside a 4.5 m
radius. For approach protection the lead can use the agreed conservative
cylinder of radius 55 m from z = −42 m to 0 m, plus ship clearance. Leave
the approach corridor open toward +Z.

Before capture the first 0.8 m of the bore has at least 2.2 m clear radius.
This covers both nose probes at the permitted offset and tilt. On capture
the receiver seats behind the lip. The probe tips reach z = −0.20 m with
the ship centre at the unchanged +8.4 m. The groove spans radii 0.58 to
0.714 m at z = −0.203 m, so roll does not matter. The plate retracts on
release. This is a discrete visual change driven by `docked`.

The segmented outer seal and recessed crosshair line up on axis. Selection
brightens the inward amber chevrons and starts their chase at 1×. Reduced
motion and warp leave them steady. A continuous mint ring signals ready.
Blue-white lights and the extended receiver mark a berth. Sunlight follows
the primary limb. Planetshine, reflections, hub shadows and work light spill
are local approximations.

## Geometry and cost

| Port        | Silhouette and trim                    | Span × height (m) | Approach triangles | Geometry bytes |
| ----------- | -------------------------------------- | ----------------: | -----------------: | -------------: |
| Meridian    | Long truss, paired solar wings, orange |     93.46 × 50.85 |             20,080 |        875,712 |
| Far Lantern | Tall lunar relay, forked wings, blue   |     73.31 × 76.86 |             14,754 |        644,460 |
| Aster Vale  | Cryogenic towers, swept arrays, red    |     90.54 × 58.44 |             17,624 |        749,184 |
| Stormwatch  | Three dishes, armoured vault, gold     |     72.74 × 65.59 |             20,256 |        880,416 |
| Shepherd    | Habitat ring, radiator rafts, teal     |     96.26 × 64.47 |             14,840 |        683,760 |

One indexed opaque draw covers the station. Geometry bytes include the
index, packed attributes, trim and receiver. The largest leaves over 128 KiB
of Low's 1 MiB upload budget. It is built once on entry. Coordinate other
large first uploads in the integrated renderer. A draw range drops trim
beyond 1,050 m and restores it inside 900 m. Meridian draws 11,472 triangles
at 1.1 km and 21,304 berthed. Debug stats report the name, signal state,
chase flag, triangles and daylight.

## Verification

Boat `bx_s23jgeve` with base `706bfe56` and model commit `d8483417`.
TypeScript, scoped Prettier and ESLint passed. `pnpm exec vitest run src/render`
passed 202 tests in 25 files. Nine Yard cases cover the rebased pose, mesh
bounds, aperture and probe seating, Low budget, detail switching, light
states, transfers and disposal.

The ignored `artifacts/expansion/stations/yard/` directory in the Yard
checkout holds the temporary browser fixture, raw PNGs and JSON reports.
The fixture used Chromium with SwiftShader on Boat. Both WebGPU and WebGL2
completed without page or console errors. WebGL2 logged two driver warnings
about ending a render pass early during the world captures.

- `gpu/` and `gl/` show the five portraits, 1.1 km, staging, close approach,
  ready, contact, berth, eclipse, side, reverse and portrait phone views.
- `orbit-gpu/` and `orbit-gl/` include the game sky and primary, with Sun
  direction from the ephemeris. See `earthDay.png`, `earthStaging.png`,
  `earthShadow.png`, `earthBerth.png`, `earthPhone.png` and each world's
  orbit view. Desktop is 1440 × 900 and phone is 390 × 844.
- `lights-gpu/` and `lights-gl/` compare the same approach 0.68 s apart.
  Both normal pairs changed. Both reduced motion pairs matched byte for byte.

These are renderer fixtures using analytical poses, a test camera and the
stock ship. Integrated flight controls, HUD framing, contact protection,
upload scheduling and native-device performance remain with integration QA.
