# M7 · Flight and Observatory handoff

## What to play

From a new, loaded or paused flight choose **Flights → Observatory**.
Select a subject by name. Pan by dragging or pressing the arrows, zoom
with the buttons or a pinch, reset with 0 and hide controls with H.
Pause motion to examine the fine structure. Use **Capture PNG**, then
**Download PNG** to keep the actual instrument view without controls.
Escape returns to the original ship, fuel and pause state. The remote
observation changes no visit, survey payment or save.

- Black hole shows a Schwarzschild ray solution and a moving, beamed
  emission model. Compare Dark sky. The angle of the gas and exposure
  are chosen for the illustration. A labelled analytic fallback remains
  available if the spectral data cannot be verified.
- Nebula samples the seeded galaxy on a separate worker. The two
  hydrogen lines use enhanced colour to reveal gas and dust.
- Sun shows limb darkening and granulation. Corona masks the disc.
  Jupiter uses the existing spherical weather model. Track storm
  increases the simulated time per second and follows the vortex.
  The pulsar slows the beam to show its geometry safely. It remains
  a refused destination. Field lines is a dipole illustration.
- Ringed world, Eyeball world and Rogue planet use resolved records.
  The rogue's default relief map makes otherwise dark terrain visible.
  Visible light removes that treatment. A ring shadow can have a sharp
  boundary because this host has no atmosphere.
- In ordinary flight compare chase with cockpit. Arm the engine in
  the tutorial or fly a manual burn and watch the hull against the limb.
  Try the pilot's photo viewer, settings, sound interrupt and resume.
  Earth Return has its own staging and retains procedural ship material.
  The supported landing exposes the sunset preview. Back restores the
  live ship. The preview clock never advances the flight.

## Evidence and reproduction

Use the [release card](../m7-release.md). The ten stream records in
`tasks/w1/m7-release` through `tasks/w10/m7-release` include exact commands,
initial failures and reproduction details. The seven independent reviews
cover the assembled release. CI and the hosted checks use the same
allowlist. Keep the original interruption and fallback tests enabled.

These [original captures](../../../docs/evidence/m7-flight/) are from
production builds on Boat with software graphics. Build identifiers
below are the actual sources of the frames.

- [Black hole](../../../docs/evidence/m7-flight/desktop-hole.png) and
  [Jupiter](../../../docs/evidence/m7-flight/desktop-jupiter.png) are
  from the [1280 × 800 WebGPU tour](../../../docs/evidence/m7-flight/desktop.json)
  on `188b9b956c01515a0969167f854db2eaa40f733a`.
  [Nebula](../../../docs/evidence/m7-flight/phone-nebula.png),
  [Sun](../../../docs/evidence/m7-flight/phone-sun.png),
  [Pulsar](../../../docs/evidence/m7-flight/phone-pulsar.png) and
  [rings](../../../docs/evidence/m7-flight/phone-ring.png) are from the
  [touch WebGL2 tour](../../../docs/evidence/m7-flight/phone.json)
  on that build. Both used the three bundled CUDA outputs.
- [Earth from orbit](../../../docs/evidence/m7-flight/orbit.png) and
  [sunset](../../../docs/evidence/m7-flight/ridge.png) show W4's
  final production changes at `e16c427e` plus `7029b365..71da6df4`.
  The [receipt](../../../docs/evidence/m7-flight/earth.json) identifies
  the CPU reference. Its digest matches the shipped GPU bytes.
  Frame 958 reached supported contact after 120 stable ticks.
  Four light positions and Back returned the same ship picture.
  No denied uploads or late requests occurred. The original run stopped
  on a 30-second readback deadline after touchdown. Test `224f72c3`
  increased that deadline and passed with identical production files.
- [Powered chase](../../../docs/evidence/m7-flight/burn.png) and
  [cockpit](../../../docs/evidence/m7-flight/cockpit.png) are the W7
  spacecraft rehearsal at `ec50ed41`, before final Earth lighting,
  with the byte-identical craft atlas. The synthetic camera and material
  test paths never replace the ordinary release tour.

## Assembly and verification

The integration starts at `a8f292ed` on M6. `188b9b95` brings in both
M6 review fixes. A later evidence-only merge retains the corrected
planner views and their legend. The ten handoffs document the source
versions, including failures from intermediate integrations.

- At `28a97a20`, a receipt callback returned a number and two missing
  materials produced real 404 responses. The corrected callback returns
  void. A missing asset is still a release failure. Early WebGL2 disc
  shader compilation led to a 20-second phone capture timeout.
  With the shader correction the same capture took 5.44 s.
- `82b63fa2` passed the CPU rehearsals, build, lint, format, 1,640 unit
  tests with two skipped, the smoke tests on three browsers, both tours
  and four ownership checks including context loss and retry.
- The lead rehearsed the controller on Boat. Independent review identified
  non-interactive toolkit discovery. The corrected controller passed the
  isolated rehearsal and recheck. On 16 December 2026 one supervised
  RTX 4090 run produced 1,998,904 bytes. The Pod was deleted after
  49 seconds. All three independent verifiers and exact CPU comparisons
  passed on Boat. The [asset record](../../../CREDITS.md) identifies the
  generators, file sizes and hashes. No provider authorization is needed
  to rebuild this release.
- `188b9b95` passed packaging, 14 asset checks with one skip, all three
  local HTTPS probes, the desktop and touch tours in 72.05 and 44.82 s,
  and four deck checks. All eight subjects, both downloads and the
  unchanged flight export were checked. A standalone Markdown check
  found a list in the credits and the following revision normalized it.
- At `725f63f7`, format, lint, build, types, notices, rendering,
  HTTPS and 1,642 unit tests with two skipped passed. All 342 browser
  checks passed in 15.2 minutes. The 55-file release inventory is
  15,090,569 bytes before compression. It includes optional assets.
  M8 measures startup transfers separately, including worker requests.
  Evidence, a capture timeout and handoff notes changed after this run.
  The release process repeats checks on the reviewed commit.

## Visual assessment and open evidence

I examined the six tour frames, both Earth captures and the ship
rehearsal. The bright inner disc and its returning arc are distinct.
The star field and line emission remain legible on a small screen.
The long beams reach past the old cut-off. The opening limb preserves
city lights. The landed crest spans less than a display pixel in
height at the chosen eye, and the artificial whole-row step is gone.
The Sun is visibly coarse in the 446 × 250 fallback. Distant hull
seams are subtle in chase. Jupiter is spherical and partly lit.
The cloud, plasma and weather models are illustrations. No speech
track is present. Sound and telemetry checks cannot establish listening
quality or hardware speed. Owner inspection, real Apple devices and
the sustained performance criteria remain open.
