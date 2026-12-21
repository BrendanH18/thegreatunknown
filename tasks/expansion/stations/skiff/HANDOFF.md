# Skiff exterior and payloads

Implementation `5782a6db` on `706bfe56`. The live vehicle reads the
borrowed `flight.outfit` values on update. Missing outfits restore ivory
and standard. Finish changes recolour the indexed fairings, trim and
registration in place and adjust their metalness and roughness. The four
finishes share the original atlas, geometry and light rig.

Both tank straps carry the selected payload. Look from either flank,
15–30° above the ship, with an aft offset to include the dorsal markings.
The spectrometer's mint band and entrance slit brighten during a scan.
The relay's amber feed dims during drive cooldown. The lamps change once
per transition and stay steady during a scan or cooldown. The landing
view uses the same meshes and the hull's walker sight-line mask. All new
geometry sits between −2 and +0.5 m in local Z and over 3 m off axis.
The nose probes, cabin, jets, feet and ship dynamics are unchanged.

## Verification

Boat `bx_7fews6vd` passed typecheck, focused ESLint and Prettier, 207
tests in 25 suites (`src/render` and `tests/m8-craft/finish.test.ts`) and
Vite production build. Vite warned about chunks over 500 kB.

The ignored `artifacts/expansion/stations/skiff/` directory in the
builder checkout holds the temporary rig, captures and logs. It uses
the live vehicle, baked craft atlas, ACES and logarithmic depth. The
ground fixture adds the real landing view over a tinted local datum.
Chromium ran on SwiftShader with WebGL2 and WebGPU. An initial WebGPU
launch failed to allocate a shared image even on the base vehicle.
The final runs used the project's vehicle probe Vulkan and ANGLE flags.

- Compare `*-1200-base-*` with `*-1200-refit-*` at 1200 × 760. After
  refitting stock, all four presets matched the base PNGs byte for byte
  on both backends. See `rig.log` and `report.json`.
- The High flank, detail, status, eclipse, burn and ground captures use
  the same size. Low phone captures use a 390 × 844 viewport at DPR 1.
  The rig supplies the outfit and status values directly. Integrated
  station, HUD, save journeys and native hardware remain with the lead.
- A pair costs one extra visible draw plus one on shadow refresh.
  The spectrometer adds 87,420 geometry bytes and the relay 100,176.
  Each is cached only after first use. Stock starts at 869,912 bytes.
  Across 24 additional Low refits per backend, geometry counts stayed
  constant, uploads peaked at 233,152 bytes and no upload missed budget.
  Startup in the rig loads the baked atlas immediately and is accounted
  separately. Check Low cockpit exit with the station present during
  integration. The isolated cold reveal passes with either payload.
- `lifecycle.log` compares two creation and disposal cycles per backend.
  Original and fitted scenes both ended empty with one geometry and
  three textures remaining in the renderer counters.
