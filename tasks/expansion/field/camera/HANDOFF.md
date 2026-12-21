# Walking view and ground

## Integration

Create one `createWalkCamera(surface)` for a flight. Run the ordinary camera
first on every draw, then call `walkCamera(pose, flight, aspect, yaw, pitch)`
when `flight.excursion` is present. Pass the presentation flight and the
same ground sampler used for traversal. Drag angles are radians, with positive
yaw left and positive pitch up. Clear both on disembark and Face. The function
rewrites the borrowed camera pose in place. It does not edit the ship, walker,
view preference or saved field of view.

The landing module imports `createFieldParty` from the suit row. Integrate
those files together. The party is allocated on the first outdoor draw,
updated even when neither local ground batch draws, hidden by an ordinary
aboard update, counted in landing stats and released with the landing view.
The cockpit preference takes effect again on boarding.

## Presentation choices

- The rig uses the rotating boot frame, samples the terrain under the eye
  and leaves 2.15 m of clearance for the existing 2 m final safety check.
  It uses the current pose each draw without a timer, head bob or easing
  history. Phone portrait reserves the bottom 38% for the field deck.
- Looking home widens the lens and moves back to show the skiff. Turning
  away close to the gear retracts the camera. A dithered cutaway in the
  hull material clears only hardware between the eye and the suit.
  Boarding restores the original material mask. On approach to a guided
  specimen, the view rises from 8 m to 2 m away to see over the pack.
- Terrain, the temporary datum and the helmet lamp use camera-relative
  metres. The lamp follows the walk heading independently of look drag.
  It adds a diffuse pool at night without adding scene lights or targets.
  The deterministic scatter batch follows the walker, with fragments
  fading close to planted boots. Its lattice is independent of look angle.
- Before a solid world's worker mesh arrives the proxy sphere passes through
  the ground at the boots and the ship. Intermediate slopes, shadows and
  rocks can still change when the detailed mesh replaces the proxy.
  Earth's existing mapped sphere stays at its true radius.

## Verification on Boat bx_6bhfks4r

Camera commit `7a10ea87` is based on `a874b862`. The final Boat checkout
also includes the suit sources and tests from `f341c340`. No mock is used in
the browser fixture. The camera and landing tests cover rotating axes at
the poles and seam, pitch and zoom limits, surface clearance, projection
of moving boots, helmet, mast and sample, boarding, terrain handoff,
scatter and disposal.

`pnpm run build` passed all three TypeScript projects and Vite. The
deferred landing view, including the suit, was 11.49 kB gzip. Vite
warned about large boot, render and Rapier chunks. ESLint with zero
allowed warnings and Prettier passed on the twelve changed source
and test files. `pnpm exec vitest run --maxWorkers=2` passed all 243
test files, with 2,200 tests passed and three skipped. That includes 11
walking camera, five landing view and six field party cases.

The lead owns the live input, deck, save and flight journey. These runs
prescribe the ship and walker positions in a standalone Chromium renderer
fixture with real terrain workers, the ordinary camera, walking override
and final safety check. They use SwiftShader, seed 1 and lunar epoch
21074220. The daylight anchor is 18° N, 102° E and the night anchor is
12° N, 0° E. They do not measure hardware speed or native phone rendering.

The 19 WebGL2 and 18 WebGPU captures passed their sidecar checks. Both
backends reached the worker terrain after the first cold draw. The
minimum measured eye clearance outside was 2.150 m. All seven night walks
had the lamp active. Each of the three boarding draws hid the party,
removed the cutaway, extinguished the lamp and restored the 51° flight
lens. No sampled draw reported a surface failure or upload miss, and
neither browser run reported a page or console error.

## Captures

The ignored `artifacts/expansion/field/camera/` directory in the camera
worktree holds full-size PNGs, JSON readings and the temporary harness.
These frames use the renderer alone. The projection tests reserve space
for the controls. Check those controls on the live integrated deck.
Compare `progress/initial-gl/gl-site.png` with `webgl2/gl-site.png` to
see the effect of raising the eye near the sample.

| Files | What to check |
| --- | --- |
| `webgpu/gpu-cold`, `gpu-night`, `gpu-lamp` | Night recovery from first datum to uploaded terrain, then turn away from the ship |
| `webgpu/gpu-step`, `gpu-vanes`, `gpu-tight` | First steps, sight line under an array and the closest 5.1 m stance |
| `webgpu/gpu-near-ship`, `gpu-far-ship` | Ship framing at 5.1 and 969 m |
| `webgl2/gl-approach`, `gl-inspect`, `gl-night-find` | Approaching the selected rock and seeing it at 2.25 m in phone portrait |
| `webgl2/gl-home`, `gl-board`, `gl-dispose` | Homeward view and two transitions back aboard, in daylight and at night |
| `webgl2/gl-wide`, `gl-portrait-small`, `webgpu/gpu-tablet` | 568 × 320, 320 × 568 and 768 × 1024 |

To reproduce in a disposable Boat checkout with both commits, copy the
contents of `fixture/` to the project root and run these commands. Each
capture pass launches and closes its own local Vite instance. The verification
script checks the readings in `/tmp/checked-webgpu` and `/tmp/checked-webgl2`.

```sh
node shots.mjs webgpu "$(cat webgpu.json)"
node shots.mjs webgl2 "$(cat webgl2.json)"
node verify.mjs
```
