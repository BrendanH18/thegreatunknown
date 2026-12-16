# W6 · Solar weather and a remote pulsar

The task and interface are at `4a645ed2a4e84778795325521911993165a82660`.
The private `feat/w6/m7-release` base is `a8f292ed23bba73a61055a9c9ce838753baadb15`.
The first binding was `412f8643e616cd4477a8ce6ee59022fd65f9db77`.
The lead's `e16c427eb62e64e6c6598337a9a8f2eff207c67e` has the same W6
sources and tests as `4859b2b24680aed847277e4e8271974167590f22`.
Take `6f58d6efbd73bc8807a7c5864de09bf601ec6343` for the corrected
pulsar beams, formatting and regression probe.

## In flight

Open Flights → Observatory and select Sun, Jupiter or Pulsar. Use
the arrows or drag to pan, ± or pinch to zoom, and Pause motion to
freeze the model. With Reduce motion enabled, the first frame stays
still until Play motion. Escape closes the deck.

- Sun uses the Solar System radius, effective temperature and spin.
  A filtered, limb-darkened disc rotates at one model hour per second.
  Corona masks the photosphere to expose the fainter streamers. The
  granules, spot groups and prominence shapes are procedural illustrations.
- Jupiter uses the existing giant circulation, weather shader and Sol
  body spin. Each second shows ten minutes. Track storm switches to a
  2.6× close-up following the vortex at six hours per second. Each mode
  maps elapsed playback to its own epoch, so switching modes also changes
  the time shown. The viewing direction and illumination are illustrative.
- Pulsar resolves the refused Sandbox 0 primary `gen/1/13,-21,23/0`.
  The beam crosses the arrival band. The external diagram uses the
  generated radius, beam half-angle, tilt and spin period. The observer
  is outside the sweep. One 397.6 ms rotation takes 16 seconds without
  flashing. Field lines shows a dipole sketch. The model supplies no
  station, flight or progression. The instrument has no independent clock.

## Evidence and reproduction

Originals stay under `/home/user/w6m7/` on `bx_b6jd96yv`. The final
run used `e16c427e` with W6 `6f58d6ef`, combined Git tree
`a88b41afca461222cd4528c77762271849ac5f58`. An earlier integrated
check used `16c6675384fd8ccccdeba59b46a4a4d3b148a44c` with W6 source
and tests from `4859b2b2` formatted by Boat Prettier. The combined
Git tree was `e0950602fcf7bfb749ac1a8c5b201f6760283ffc`. The HTML
reports the integration checkout HEAD. The preview used only loopback.
The CPU reference binaries were generated locally for this build and
matched the two renderer hashes. No GPU service or external asset was used.

Run the following on Boat in the integrated checkout, using a fresh
output path. Keep the release binaries when testing a complete build.
Use the CPU fixtures below only for the pre-binary integration pin.

```sh
sfw pnpm install --frozen-lockfile
files="src/observatory/sol.ts src/observatory/pulsar.ts src/observatory/stellar.ts shaders/planet/stellar.ts shaders/planet/pulsar.ts tests/m7-stars"
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec eslint $files --max-warnings 0
sfw pnpm exec prettier --check $files
sfw pnpm exec vitest run tests/m7-stars src/planet/giant.test.ts
sfw pnpm exec vite build
out=$(mktemp -d "$HOME/w6m7.XXXXXXXX")
for kind in craft earth; do
  g++ -std=c++17 -O2 -DCPU_ONLY -x c++ tools/bake/$kind/bake.cu -o "$out/$kind"
  "$out/$kind" "$out/$kind.bin"
  python3 tools/bake/$kind/verify.py "$out/$kind.bin"
done
cp "$out/craft.bin" dist/craft.bin
cp "$out/earth.bin" dist/earth-detail.bin
PHONE=1 OUT="$out/phone" sfw pnpm exec node tests/m7-stars/motion.mjs
OUT="$out/desktop" sfw pnpm exec node tests/m7-stars/motion.mjs
```

## Results and first failures

- Frozen install, all three type checks, scoped lint and formatting,
  all ten tests and Vite production build passed. Vite reported large
  chunks. See `install.log`, `r3-types.log`, `r3-formatted-lint.log`,
  `r3-format.log`, `r3-unit.log` and `verify-build.log`.
- First desktop WebGL2 route at `7086fd59` plus `412f8643` completed
  with software readback warnings. See `first/` and `first.log`.
  Initial combined phone WebGPU run at `28a97a20` reached each view but
  logged a missing resource. `integrated.log` and `recheck.log` retain
  the failure and the identified missing `/craft.bin`. `test-ts.log`
  records an unrelated promise type in the flight receipt, clear at
  `16c66753`.
- The first unit run at `846c486e` expected two disposal events for
  Jupiter and got four. Both globe and ring have geometry and material.
  The corrected test checks every resource individually after abort and
  repeated disposal. See `first-unit.log` and `r2-unit.log`. It also
  checks renderer restoration after an injected failure and rejection
  of a stale observation.
- At `16c66753` both production routes reached the return to flight,
  then failed the console check for the missing spacecraft and Earth
  files. See `r3-phone/`, `r3-desktop/` and the matching logs.
  The CPU-only rehearsal checks are in `fixtures/{craft,earth}.log`.
- With both verified CPU files present, the unchanged assertions passed
  for desktop Chromium SwiftShader WebGPU at 1440×900 High and emulated
  touch Chromium SwiftShader WebGL2 at 390×844 Low. Both used DPR 1.
  See `verify-desktop/` and `verify-phone/`, each with 14 native
  PNGs and a `receipt.json` with no page or console errors. The script
  checks Reduce motion on entry, a different image for each optical
  mode, playback, frozen pixels after pausing, pan/zoom, Escape and
  restored flight focus. The comparison for Jupiter uses the tracking
  image so atmospheric change can be distinguished from bulk rotation.
- The first visual sheet uses the earlier `28a97a20` integration with
  `82345ebe` on software WebGPU at both sizes. See `r2/` and
  `r2-phone/`. One authorised 471,087-byte directory arrived on pi5
  at 18:56:21 UTC after a quiet minute. The sheet and formatting patch
  are in `artifacts/w6/m7-release/selection/`. The original frames
  remain on Boat. The sheet shows the earlier beam defect.
- In that sheet the granulation, active regions, loops, Jovian bands
  and tracked vortex are distinct at both sizes. The pulsar beams
  ended abruptly with jagged tips. The off-disc normal was unbounded
  in the polar cap power, swamping the sky at the blend. Clamping
  the surface coordinates to the limb preserves the extended beams.
  `falloff.py` and `falloff.txt` compare native before and after
  frames along the two projected axes. The browser test now also
  checks both beams in the reduced-motion frame.

The native Apple devices, hardware performance, final GPU assets,
whole-game regression gates and independent sign-off remain unverified
by this task. No ordinary flight material, admission rule or other
owner's source changed.

## Corrected release check

On the final combined tree above, the same type, lint, format,
ten-test and production build commands passed. Both complete motion
runs passed with empty error lists, with 14 native PNGs each under
`final-desktop/` and `final-phone/`. See the `final-*.log` files and
the two `receipt.json` files. At roughly four stellar radii the
on-axis blue samples were 243 and 244 of 255 on desktop, 240 and 240
on phone. The independent 7×7 means in `falloff.txt` changed from
zero on both sides at 0.6 model units to 243 desktop and 242 phone,
then faded towards zero by 1.2 units. Only the pre-fix contact sheet
was transferred. Inspect the corrected native frames on Boat or in the
lead's integrated preview.
