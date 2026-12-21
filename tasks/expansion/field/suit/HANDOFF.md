# Surface survey suit

Implementation `f341c340` builds on `a874b862`. The camera owner calls
`createFieldParty(scene)` from the landing view and forwards its stats and
disposal. Pass the live session, camera frame and unit direction to the Sun.
An absent or null excursion hides the entire group. The first walk creates
it and later walks reuse it. There are no external assets or new packages.

The suit stands about 1.94 m tall. Its boots follow the body-fixed pose in
camera-relative metres. Accepted travel, bearing and local gravity drive the
stride. Each leg solves for the knee between hip and ankle. Reduced motion
shortens the step and removes arm swing and torso sway. The helmet lamps
light nearby specimens at night. The camera owner supplies the ground beam.

Amber chevrons mark untouched sites. Only collected sites have a physical
stake. The focused diamond shows an open centre, solid centre or check for
approach, sampling range or a logged find. The return symbol moves beside
the ship to clear the pilot and changes centre when boarding is available.
Only the focused symbol draws through intervening terrain or hardware.

## Checks on Boat bx_zuk4ff8k

- `pnpm run typecheck` and ESLint on the six source and test files passed.
- `pnpm exec vitest run src/render` passed 190 tests in 24 files. Six cover
  the field party, including polar placement, fixed foot contact, slope,
  reduced motion, lighting, guide clearance, hiding and shared disposal.
- A temporary Chromium fixture rendered 16 views apiece on SwiftShader
  WebGPU and forced WebGL2, using the walk camera and landing view from
  the camera worktree. Both finished without script or shader errors.
  WebGL2 logged driver queue warnings about ending a render pass early.
- The four fresh sites and walking suit used 26 visible meshes, 17,390
  triangles and 425,288 bytes of unique geometry before frustum culling.
  With one logged core the figures were 26, 17,830 and 445,492. Boarding
  left zero visible meshes in this group.

## Evidence and limits

The local evidence directory `/tmp/game-field-suit-bx_zuk4ff8k/suit-evidence/`
contains both backends' PNGs, measurements and temporary fixture sources.
See `webgpu-visor.png`, `webgpu-walk.png`, `webgpu-samples.png`,
`webgpu-ice.png`, `webgl2-night.png`, `webgpu-boarding.png` and
`webgpu-phone-return.png`. The fixture uses a synthetic spherical datum,
lunar gravity, controlled poses and no flight UI. Integrated terrain,
touch controls, the flight journey and hardware performance remain with
the lead. These captures provide visual evidence only.

The gold visor reflects an analytic horizon. Contact shadows use local
tangent patches, so abrupt changes of slope can clip their edges. Outcrops
are visual sampling targets and do not add collision geometry. A pilot
walking directly through a specimen may intersect it.
