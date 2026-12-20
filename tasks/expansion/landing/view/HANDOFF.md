# Ordinary landing view

## Integration

Pass `actions.framing, panelVisible, s.flight` as the last three arguments to
`camera` in `createPlay.pose`. Pass the current **presentation** flight even
when the deck is closed. The defaults preserve existing isolated camera
callers. The ship must use its ordinary parent-relative frame, with local −Z
toward the nose. This row changes no simulation, persistence or pilot inputs.

At low altitude, the chase looks over a shoulder and transports its heading
with the rotating surface. It preserves the visible pitch and roll of the
ship. The lens moves the centre to 38.5% down in phone portrait and up to
59% across in landscape when the console is open. After the photo rig moves,
the eye is checked against the actual surface. The inertial rig takes over
by 2.4 km of clearance. The cockpit keeps its own attitude.

## Rendering and ownership

- The single gear batch borrows the hull finish. Its four soles are at
  (±3, ±3, +8) m and their ball joints sit at +7.75 m. The deployment animation
  uses centre clearance between 360 m and 120 m.
- The near material projects an approximate solar silhouette and contact
  shade onto the terrain in body coordinates. It adds work lamps and engine
  light. Low uses the same cues without allocating another shadow map.
- Ordinary Earth intersects the spherical datum at the true radius, with
  logarithmic depth, wrapped detail and the streamed daylight map. Water
  colour and decorative gravel use the image colour. Site approval uses
  the map team's coast data independently.
- On other solids the existing terrain worker supplies the real surface.
  Until its first complete mesh is published the cold view uses a sphere at
  the measured local height. The proxy disappears in that same submission.
  The terrain change can still be visible, particularly in a steep area.
- One instanced batch scatters small fragments on a seeded, body-fixed
  lattice. These are visual detail and have no collision shapes. The
  renderer charges geometry, instance data and the mipmapped grit map,
  respects admission refusal and disposes the local assembly above 9 km or
  on scene retirement. Earth textures and vehicle materials stay with their
  original owners. The guided Earth Return and device replay bypass this
  optional landing assembly.

## Visual evidence

Ignored `artifacts/expansion/landing/view/` contains full-resolution PNGs,
JSON sidecars with per-sample renderer readings and the temporary Boat
fixture. `progress/` keeps earlier comparisons, including the original
sky-only view, the first terrain seam and an ocean scatter regression.

These are real Chromium renders of `/play` on Boat. The test-only placement
patch starts a seed 1 Sandbox at epoch 21074220, fixes time, uses the
rotating velocity and sets a series of pad gaps and throttle values.
Footprint and thrust here are prescribed. These captures show the base HUD
with space reserved for the deck. The lead checks live inputs, Rapier
support, fuel, the new console, saves and a complete journey separately.

| Capture stem | Site in degrees, north and east | View and purpose |
| --- | --- | --- |
| phone | Moon 18, 102 | 390 × 844 Low WebGL2, 25 m approach, 4 m, contact and 8 m lift |
| moon | Moon 18, 102 | 1110 × 690 High WebGPU, feet and shadows |
| level | Moon 23, 105 | 1190 × 750 High WebGL2, flatter site |
| ares | Mars 13, 136 | 1100 × 680 High WebGL2, below mean radius through 390 km |
| mars | Mars 18, 129 | Same traverse over a slope, rigid radial pose with uneven foot gaps |
| earth | Earth 26, 74 | 1120 × 700 High WebGPU, datum through 400 km |
| tablet | Earth 26, 74 | 844 × 390 Low WebGL2 touch landscape |
| ocean | Earth −3, −21 | 900 × 570 Low WebGL2, Atlantic overflight |
| ice | Europa 12, −81 | 920 × 620 Low WebGL2, standard chase without panel |
| night | Moon 12, 0 | 1000 × 660 High WebGL2, work lights in a valley |

To reproduce on the base plus this row alone, apply the ignored
`fixture/placement.patch` in a disposable Boat sandbox, copy `shots.mjs` to
its project root, create `/tmp/view`, run `pnpm dev` and run the commands
in `fixture/captures.sh`. The placement patch is absent from the game.

## Verification on bx_k4za2xw9

- Removed the temporary placement changes before testing the production
  build. `pnpm run build` passed all three TypeScript projects and Vite.
  Vite warned about large boot and renderer chunks. The deferred landing
  view was 7.36 kB minified, 3.60 kB gzip, and the lighting chunk was
  2.14 kB minified, 1.08 kB gzip.
- ESLint with zero allowed warnings and Prettier passed on the changed
  source and test files. `pnpm exec vitest run --maxWorkers=2` passed 2,063
  tests across 234 files with three skipped, including the existing guided
  landing cases. The focused suites exercise composition, rotation, photo
  orbits, inertial handoff, deployment, reclamation and repeatable scatter.
- Chromium passed both `m4-flight.spec.ts` cases, the Saturn Sandbox save
  and restore in `sandbox-orbits.spec.ts`, and the orbit, controlled burn,
  chart selection and recovery test in `flight.spec.ts`.
- All 37 sampled renders had no page or console errors, no upload misses,
  no target or storage overrun and no surface failures. The Low runs had
  one or two deferred admission attempts for uploads. Maximum reported
  upload was 1,015,808 bytes on Low and 4,128,768 bytes on High. The High
  Earth sample dropped 286,880 resident bytes when the assembly retired.
  See `summary.json` and `verification/` alongside the images.
- WebGPU ran on Chromium SwiftShader with the project's Vulkan and ANGLE
  flags. An earlier run with only the adapter flag lost its software
  device during startup. These checks establish software rendering and
  admission behaviour. Native mobile and hardware frame rates remain
  unmeasured.
