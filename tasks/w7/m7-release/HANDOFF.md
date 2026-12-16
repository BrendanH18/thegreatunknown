# W7 · Survey 07 flight finishes

The coordination card and interface came from `6840e89b`. Work started at
`a8f292ed23bba73a61055a9c9ce838753baadb15`. The lead approved the narrowly
scoped viewport admission and paused redraw hook. The lead also owns the
distribution file, credits, server manifest, CUDA run and reconciliation.

## Reproduce the bake

Job `skiff07-v1`, pinned at `024912450417987b95ea478b99e41d9269213c3b` in
`tools/bake/craft`. The only input is the source. The CUDA recipe for
the lead's offline environment is

```sh
nvcc -O3 -std=c++17 bake.cu -o bake
./bake output.bin
python3 verify.py output.bin
```

On W7's Boat from the repository root the equivalent CPU rehearsal is

```sh
export OUT="$PWD/artifacts/m7-craft"
mkdir -p "$OUT"
(
  cd tools/bake/craft
  g++ -O3 -std=c++17 -x c++ -DCPU_ONLY bake.cu -o "$OUT/bake"
  "$OUT/bake" "$OUT/craft.bin"
  python3 verify.py "$OUT/craft.bin"
)
```

The CPU reference is **524,320 bytes**, SHA-256
`8dffaf7aa1e1450c0b5848882d203a4beaf8d62e627e27b359f8b5a01b863bbf`.
Both Python and the client reject any other digest. The 32-byte header
is `SKIFF07\0` followed by six little-endian uint32 values
`1,128,128,8,4,524288` for version, width, height, layers, channels and
payload bytes. Each of the 65,536 independent samples writes two
four-byte texels. There are no imported textures. The fixed periodic
lattice uses unsigned wrapping for hashing and integer heights in
1/256 texel units, keeping CUDA and CPU arithmetic identical by design.
The slope and AO calculations sample both sides of each wrapped edge.

The first four linear RGBA8 layers are enamel, rolled alloy, tank foil and
radiator ceramic. RG encode tangent slopes about byte 128, B is visibility
and A modulates linear albedo with unity at 224. The corresponding upper
four layers store perceptual roughness, metal fraction and biased signed
height in little-endian BA. Height drives offline shading and is retained
for inspection. It never displaces the flight mesh.

## Player path and ownership

Open the normal game and fly from the starting Earth orbit. Space powers
the bells, V switches to the seat and Flights → Photograph → Capture
records the active camera. Both views use the same standard node material,
with per-face UVs and a cylindrical wrap on the two blankets. The enamel
repeat is 1.6 m, exposed alloy 0.48 m, radiator bricks repeat every 0.96 m
and tank foil repeats every 0.72 m along the vessel. Cabin brushing repeats
every 125 mm in authored space. The instrument face retains its own atlas. Glass,
lamp faces, pressure response, attitude and the collision model are unchanged.
The separate Earth Return rig and its landing gear retain their previous
procedural finishes. They issue no skiff request.

An adopted, full-size graphics ticket starts a single request after a
submitted live frame. A prepared replacement cannot start the request.
The initial 16² procedural array uses broad joints, brushing and folds.
The verified 128² array adds fine fasteners, hatch lips, directional wear,
pinched insulation and eight-direction ambient occlusion. The existing
scene admission walk charges the same texture object and both mesh batches.
A successful replacement retires the small allocation. The mip chains
cost 10,912 and 699,040 bytes respectively. On failure, overrun, timeout
or refused admission the player keeps flying on the initial finish.
Retiring a view aborts pending work. Paused flight wakes for the pending
upload through the existing retention check. The backtick display reports
`craftFinish` and `craftTextureBytes`.

## Verification on bx_9z8rkn32

From the repository root on the assigned Boat, with the same `OUT` as
above, choose a fresh evidence directory for each browser run.

```sh
sfw pnpm install --frozen-lockfile
files=(src/render/{craftAtlas,craftPanels,vehicle,cockpit,viewport}.ts shaders/vehicle/finish.ts tests/m7-craft)
sfw pnpm exec eslint --max-warnings 0 "${files[@]}"
sfw pnpm exec prettier --check "${files[@]}"
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec vitest run src/render/{vehicle,cockpit,admission,retention,surfacePass}.test.ts tests/m4-cockpit tests/m7-craft
sfw pnpm exec vite build
CRAFT_FIXTURE="$OUT/craft.bin" sfw pnpm exec playwright test --config tests/m7-craft/playwright.config.ts --output "$OUT/replay"
```

The test launches only a loopback production preview. With
`CRAFT_FIXTURE`, Playwright fulfills just `/craft.bin` with the verified
binary. Without it the preview serves the file from `dist`.
The deliberate corruption test always supplies
a forged response. The evidence is from software rendering, with touch
and phone dimensions emulated. No CUDA job or native device run by W7.

## Flight receipts

Evidence lives in `/home/user/tgu/artifacts/m7-craft` on the assigned
Boat. `first/` and `second/` record the original production renderer
`ec50ed41fc3cb29f8411ff627c8e6e320f1d62cc`. The lead included that source
in integrated build `28a97a204941fafd97605b2d61b324a62636d92a`.
I built that commit cleanly before adding the test harness from
`330fae451a62c83c6bae5c6f489e507d76c0fb43` to the Boat checkout.

All three integrated runs in `combined/flight/` passed. In order, WebGL2
1440×900 High, WebGL2 touch 390×844 DPR 2 Low, and WebGPU 960×600 High
requested the atlas 5.12, 6.76 and 14.33 ms after the flight-ready mark.
The test held the one response until manual pause, observed the replacement
on the paused scene, resumed, powered the ship, switched to the cockpit
and opened a working Photograph preview. No upload misses. Low recorded
two admission deferrals with Moon the last denied body, zero
pending detail retries by the paused receipt and a 524,288-byte atlas
upload. The WebGL2 logs include software ReadPixels stall warnings.
The Vite build retained its large chunk warning.

`extra/flight/` records two further passes on the same combined build
using tests from `fbf2572097d86c7bdc20a0a4655bf55d2d4ab7f3`. A Low WebGPU
flight reached eclipse at 1000× with sunlight and planetshine both zero,
then paused for chase and cabin captures. The display aid remained at
0.048. A forged full-size file on desktop WebGL2 left the fallback visible
and the cockpit usable with real fuel consumption and throttle release.
The two opposite-project combinations were skipped deliberately. The
unit checks also cover a late response, single retirement, oversized
streams, unknown bytes and the UV wrap. `rehearsal.log` retains both the
successful CPU verification and rejection of a truncated and a one-byte
modified file.

## First failures and reruns

- `first/format.log` records four Prettier findings on `ec50ed41`.
  `first/node.log` records the ES2023 test target rejecting
  `Promise.withResolvers` at `8d1ad7c3`. The original desktop run passed,
  but the nested package runner left its preview listening on 4187.
  `first-alt/flight.log` records the next launch failing on the occupied
  port. I stopped that preview and changed the harness in `ff8e80a3` to
  construct the promise explicitly and launch the installed Vite script
  directly in the wrapped Playwright process group. Phone and WebGPU
  then passed in `second/flight.log`.
- `second/lint.log` records a type-only Mesh import finding at `992b80c6`.
  Scoped formatting and lint fixes passed in `third/` at `330fae45`.
  `source-pin/` at `fbf25720` has the final frozen install, ESLint,
  Prettier, all three TypeScript targets, 44 passing tests across seven
  suites and the production build. The only renderer changes after
  `ec50ed41` are formatting.

I repeated the two focused browser tests on `fbf25720`, this time with
the CPU file served by the loopback preview directly during eclipse.
Both passed. The following commands assume a fresh production build
before packaging, no `CRAFT_FIXTURE` and the rehearsal's `OUT` directory.

```sh
test ! -e dist/craft.bin && cp "$OUT/craft.bin" dist/craft.bin
sfw pnpm exec playwright test --config tests/m7-craft/playwright.config.ts --output "$OUT/source-pin/flight" --grep 'eclipse|bad atlas' --project=desktop --project=webgpu
python3 tools/bake/craft/verify.py dist/craft.bin
```

## Visual review and limits

The lead approved one 2,518,232-byte native copy after the quiet minute.
The selected originals from `ec50ed41` are in `native/` on Boat and in
`/home/pi/code/thegreatunknown/artifacts/w7/m7-release/native/`.
`burn.png` shows the corner lights, two insulated pods, marked hull and
three active bells against Earth's limb. `cockpit.png` and `photo.png`
show the upper binnacle, brushed crossbar and unobstructed sightline.
`phone.png` and `phone-cockpit.png` show the same design at 780×1688
physical pixels. On the phone the colour bands and silhouette carry the
identification at chase distance. Most individual joints only resolve up
close. The cabin digits and horizon stay legible. The integrated eclipse
captures remain on Boat and were checked via telemetry only.

The lead still needs to match the real CUDA output to the reference,
package the verified bytes and check the hosted M7 preview with the owner.
Real Apple hardware and the production delivery chain remain untested here.
