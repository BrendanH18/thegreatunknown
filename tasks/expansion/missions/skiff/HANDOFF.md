# Earned flight markings

Base `162a7c52`. The skiff reads the borrowed `flight.merit` on every
submitted update, including while paused. `rankFor` selects the stencil
and the `vehicleRank` debug label. Cadets keep the stock ship. Surveyors
earn a gold-edged compass with one ivory chevron. Each promotion adds
one chevron, with gold for the last two. Count the shapes on either aft
fairing, the panel behind the canopy or the tops of the two engine pods.

The five copies share the skiff material, atlas, walking mask and trim
visibility. They receive shadows with the hull and cast none. The model
allocates the stencil on first promotion and changes only the draw range
and visibility thereafter. Returning to Cadet hides it. Vehicle disposal
releases the geometry and instance buffer.

## Evidence

Boat `bx_zw3n2gxg` passed typecheck, focused ESLint and Prettier,
`pnpm exec vitest run src/render tests/m8-craft/finish.test.ts`
(222 tests in 26 suites) and the Vite production build. Vite warned
about chunks over 500 kB.

The builder's ignored `artifacts/expansion/missions/skiff/` contains
Chromium SwiftShader captures and rigs. Both WebGL2 (`gl`) and WebGPU
(`gpu`) used ACES, logarithmic depth, the live vehicle and baked atlas.
The harness supplies a frozen flight, lighting and merit directly.
Desktop shots use High at 1440 × 900 and phone shots use Low at
390 × 844, both at DPR 1.

- See `gallery/gpu-{stock,surveyor,fellow,relay,spectrometer}.png` for
  whole ships and `final/gpu-flank-{surveyor,fellow}.png` for detail.
  Compare `final/gl-bay-{surveyor,fellow}.png` with the fitted spectrometer
  using Meridian and the real berth camera. Also see `gallery/gl-phone.png`
  and `final/gl-phone-bay.png`. At phone berth scale the badge is visible
  but individual chevrons can be too small to count.
- `final/{gl,gpu}.json` records the admission ledger and Three counters.
  On both backends first promotion raised geometry from 869,912 to
  873,920 bytes and warm draws from four to five. Further rank changes
  uploaded zero bytes and reused the same submitted shadow. Resetting
  rank alone restored the original PNG byte for byte. After additionally
  changing sun, camera, payload and paint, WebGPU matched exactly and
  WebGL2 differed by one channel step at three pixels.
- Low reveal from the cockpit with Meridian already present and the
  primer atlas cost 967,676 bytes for the spectrometer and 980,432 for
  the relay. Both fit 1 MiB with 64 KiB reserved. Across 24 Low refits
  per backend uploads peaked at 233,152 bytes with zero misses and stable
  skiff geometry. Each teardown left an empty scene and the same renderer
  counts as stock teardown, one geometry and three textures.
- Separate stress case in `final/combined.log`. Creating Meridian and
  repainting an already visible ship on the same Low frame cost 1,108,864
  bytes in this isolated ledger, over the cap for Cadet and Fellow alike.
  The station contributed 875,712 and paint 233,152. Arrival followed
  by fitting on a later frame passed. The rig omits the full viewport's
  staging and world streams.

The lead owns integrated report filing and paused backdrop invalidation,
including the first redraw at unchanged time and camera. The harness
does not certify that path, the HUD or native hardware.
