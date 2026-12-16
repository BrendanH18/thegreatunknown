# M7 W3 · Inside the hydrogen shell

Private branch `feat/w3/m7-release`, based on
`a8f292ed23bba73a61055a9c9ce838753baadb15`. First usable source
`31d1a2a6f6992268d2d381d1f700d146aa0db239`. Final source and tests
`de954bba44948827de285d6039bc41f1967a9d8c`. The W3 files match the
combined build `e16c427eb62e64e6c6598337a9a8f2eff207c67e`.

## Player route and model

Open Flights → Observatory → Nebula. The remote model looks across a
molecular ridge from a point 74% of the way from the star to the edge of
the shell. Drag or use the arrows. Zoom changes focal length by 1–4×.
Screen-relative pan covers ±1.08 rad horizontally and ±0.82 rad vertically.
Dust map shows the fraction of V-band light lost behind the entire column.
Reset view recovers the initial framing and hydrogen colours. This is a
static observation with no simulated travel or animation.

The current Sandbox 0 proof, gas packet and sampled 27,124 K B dwarf
must agree on `nebula/1/0/gen/1/-4,29,-4/2` and its source. Local line
radiance and extinction come from the existing 512 × 256 spherical packet.
The reference tracer measured Hα/Hβ = 2.86 toward the star and about
3.16 through the middle knot, where τV = 2.23. The sightline to each
individual star ends at that star. The direct flux includes the corresponding
local and interstellar transmission. The seed, catalogue and cell algorithms
are unchanged.

This is an enhanced-colour exposure. The Balmer decrement gives contrast
to dust, with two seeded, warped noise fields modelling unresolved structure.
Fine filaments, the faint background, stellar glare and diffraction are
illustrative. The field is fixed in angular coordinates. A single instanced
star draw overlays the gas. W1 owns selection, canvas sizing and statistics.
The instrument retires the field worker after acquisition and releases its
textures, materials and geometry on abort or disposal.

## Reproduction on Boat

Use the combined checkout for the ordinary game and browser run. Choose
fresh OUT directories. The script starts and closes its own loopback preview.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec tsc --noEmit
sfw pnpm exec tsc -p tsconfig.worker.json
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec eslint tests/m7-nebula src/observatory/nebula*.ts shaders/planet/nebula.ts --max-warnings 0
sfw pnpm exec prettier --check tests/m7-nebula src/observatory/nebula*.ts shaders/planet/nebula.ts
sfw pnpm exec vitest run tests/m7-nebula src/universe/firstSky.test.ts
sfw pnpm exec vite build
OUT=~/m7-w3/releaseGL node tests/m7-nebula/journey.mjs
OUT=~/m7-w3/releaseGPU GPU=1 node tests/m7-nebula/journey.mjs
```

## Evidence and limits

Originals and logs are in `/home/user/m7-w3/` on `bx_95c74j8b`. Each browser
folder contains desktop and portrait reports plus unscaled shell, dust,
zoom, reset and reopen PNGs. Fresh default settings, Chromium SwiftShader,
1280 × 800 at DPR 1 and emulated touch 390 × 844 at DPR 2. Browser runs
use the real application, workers, controls and production assets. Vitest
runs the actual field integrator and generator with in-process transport.

- `pilot1/` used `7086fd59` plus the first pin. The early desktop view
  showed weak detail in the bright left lobe. The final source reduced
  the line gain, enhanced dark lanes and brought up faint stars. The only
  development copy on the Pi is `artifacts/w3/m7-release/desktop.jpg` in
  the lead checkout. It predates that change.
- `combined/` and `combinedGPU/` exercised the first pin in `28a97a20`.
  The first integrated Node typecheck caught an unrelated Promise return
  in W10's receipt at line 42 (`node1.log`). A temporary measurement file
  moved during a separate local branch typecheck (`scope1.log`). The
  stable rerun passed (`scope2.log`). See `station.log` for the tracer.
- `integrated.log` covers `16c6675384fd8ccccdeba59b46a4a4d3b148a44c`
  with W3 source and tests at `de954bba`. Three TypeScript checks, scoped
  lint, formatting and seven tests passed. `releaseGPU/` used that same
  assembly. Selection to first ready took 3,857 ms desktop and 3,191 ms
  touch while checks ran on the same VM.
- `releaseGL/` used the exact clean combined `e16c427e` on WebGL2.
  The on-demand instrument chunk was 5.96 kB (2.97 kB gzip).
  Selection to ready took 3,417 ms desktop and 1,084 ms touch. Desktop
  and portrait shell PNGs are 1,178,350 and 1,492,772 bytes. The matching
  dust maps are 239,361 and 288,894 bytes. See `SHA256SUMS` for both runs.

All four final journeys saw one lazy instrument request, a different
centre after changing mode and after zoom plus pan, and identical central
pixels after reset and after closing, interrupting a new load and reopening.
Focus returned to flight. Worker counts returned to the baseline of two with
no page or console errors. These software-adapter times include input and
scheduling. They exclude navigation to the game. The last visual inspection
was the early desktop JPEG. Final full-size captures remain on the assigned
Boat for review. Hardware timing, Apple browsers, the hosted release and
independent sign-off remain open.

Boat stopped exactly at 18:56:37 UTC on 16 December 2026. The latest
snapshot completed and verified at generation 2822
(`310f1886-68ae-4c20-8cf9-6959e25f7e00`).
