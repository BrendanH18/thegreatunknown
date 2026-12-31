# R08 · A visible landing view from the first frame

M08.1, reproduced on `891ea1cc` and repaired in [the flight viewport](../../../../src/render/viewport.ts).
All project execution used Boat `bx_jjhf5p2g`.

## What changed

The viewport now keeps the opaque orbital sphere behind the measured
ground while a low flight is waiting for terrain. It uses the smaller of
the ship and walker ground heights, also clears the actual camera and
allows for float precision. Only the opaque sphere can shrink. The
atmospheric shell, rings, collision surface and measured heights keep
their original dimensions. The [globe shader](../../../../src/planet/orbital.ts)
uses the displayed radius for the eye so the ground on Mars does not
disappear into limb haze. Altitude telemetry still references the body's
mean radius. The sphere returns to that radius outside the terrain
envelope or once the complete terrain cut takes over.

The existing terrain hold only applies once a surface visit owns the globe.
The [viewport](../../../../src/render/viewport.ts) starts a visit after
adoption and promotion. Before then, [admission](../../../../src/render/admission.ts)
limits allocations and uploads, and the pilot can already see the preview.
Waiting on that visit to adopt its own preview would prevent it from starting.
The fix runs before either rendering path uses the globe. It needs no new
requests, extra draws, simulation pause or timeout. Even if both optional
surface modules fail, the opaque globe still provides a horizon. Once
available, the existing local datum supplies ground detail and the normal
[terrain handoff](../../../../src/planet/ground/view.ts) replaces both.

## Reproduction and evidence

Sandbox seed 1 → Flights → New & saved flights → Landing → Ariel →
Sunlit site → Practice landing → Start flight. Leave the camera in chase.
The first compact globe crosses the sight line 9.09 m from the eye with
the ship 42.90 m away. An eye fully inside the mesh instead sees through
its back faces. Direct links to the same site use
`/play?seed=1&body=ariel&lat=15&lon=-102`.

The [viewport regression](../../../../src/render/viewport.test.ts) runs the
real approach, camera and orbital meshes without terrain workers. Before
the fix, six cases hit a globe before reaching the ship, including Dione
only once parked. The camera started inside the sphere on Io and Mars.
All eight now keep the line clear and a closed floor visible at pad
heights of 25, 0 and 112 m, then recover the original radius at orbital
distance.

The Chromium WebGL2 comparisons below show **before on the left and after
on the right**, top to bottom.

[Practice and reload](evidence/resume.jpg) follows the real menu at
1280 × 800 on Low. The first five rows show Ariel at first hover, with
resolved terrain, at touchdown, on resume through plain `/play` and
during takeoff. Both builds handed off once,
with 81 terrain draws and zero failures at the check. I used Settle and
Pace 4×, verified a landed Sandbox record in IndexedDB and blocked the
terrain download for reload and launch. The repaired flight kept all
17,911 kg across reload and lifted off under power.

The last row shows the same Dione save loaded in both builds at seed 1,
0° latitude and 0° longitude. The original globe hid all but the nose.
I blocked terrain for the full practice flight, landing, both reloads
and powered takeoff. Both reloads showed 17,941 kg. An earlier attempt
with normal downloads reached the local ground view but exceeded a
60-second probe timeout waiting for detailed terrain on the loaded
software renderer. The debug overlay still showed 80 pending and zero
failed tiles.

For the shared approaches below I blocked the terrain module to isolate
the opening view. The 1280 × 800 captures use Low at 0.5 scale or Medium
and High at 1. Rows marked “both” also blocked the landing view module.

- [Ariel](evidence/ariel.jpg) — Low, Medium, High (both).
- [High](evidence/high.jpg) — Europa, Enceladus, Mercury (both).
- [Shared coordinates](evidence/links.jpg) — Tethys (0°, 90° E, Low),
  Umbriel (0°, 0°, Medium), Miranda (0°, 0°, High).
- [Both modules unavailable](evidence/offline.jpg) — Io Low, Titan
  Medium, Ariel Low.

The following comparisons block both downloads at Low, 0.5 scale and
1024 × 640. Locations use signed latitude and east longitude in degrees.
The seed is 1 unless marked.

- [Sites 1](evidence/sites-1.jpg) — Venus (0, −135), Moon (−15, 180),
  Mars (15, 180), Ganymede (0, 180), Callisto (0, 135), Mimas (−45, 180).
- [Sites 2](evidence/sites-2.jpg) — Dione (0, 45), Rhea (−15, 180),
  Hyperion (0, −45, seed 2), Iapetus (−15, 180), Phoebe (−15, 180,
  seed 3), Titania (0, 45).
- [Sites 3](evidence/sites-3.jpg) — Oberon (−45, 180), Triton (−30, 0),
  Pluto (−30, 180), Charon (−15, 0), World 2 (0, −45) and World 6
  (15, 180). The last two use seed 42 in `gen/1/10,-1,1/0/start`,
  planets `p1` and `p5`.

## Coverage

- The first ray sweep used both distinct globe meshes (Low and Medium
  share the compact one) on all 27 practice worlds, sunlit sites at
  seeds 1 and 596, and six explicit seed/coordinate combinations per
  world. Only approved approaches entered the sweep. Each ran at 8,
  33, 120 and 1,000 m centre clearance. Of 1,616 views, 25 hit the
  globe between eye and ship and 194 put the eye inside it. The same
  sweep found zero of either after the repair. Earth used its reference
  sphere tessellation and the real dry-site mask.
- At the seed 1 sunlit site, the compact sphere hid the ship on Ariel,
  while High hid it on Europa and Enceladus. The camera was inside the
  sphere on Io and Titan at every preset and on Mercury and Ariel at High.
  A wider search of accepted, lit coordinates found at least one affected
  location on 25 of the 27 practice worlds. Earth has its own surface.
  No example turned up on Deimos. Those counts cover the sampled sites
  and seeds only.
- A second sweep used Low, Medium and High at 1.6 and 390/844 aspect.
  It covered 162 resumed low orbits (1 m beyond each world's air or
  relief envelope), 156 shared orbits, 606 generated-world approaches
  and 18 jump insertions. All 942 passed. Deimos has no shared orbit.
  [Airborne save validation](../../../../src/flight/journeyOrbit.ts) requires
  open space. The 120 m and 1,000 m cases exercise low camera positions
  separately.

## Cost

Alternating the original and fixed viewport in the same Node process,
each median covers 27 batches of 1,000 update/submission pairs after six
warm-up batches. Thread CPU time excludes GPU rendering and worker jobs.

| Ariel view         | Original µs | Fixed µs |
| ------------------ | ----------: | -------: |
| 25 m pad gap, Low  |        8.86 |     8.79 |
| 25 m pad gap, High |        8.61 |     8.96 |
| 400 km, Low        |        8.00 |     8.45 |

First-frame upload and resident bytes matched in all three comparisons.
Both production builds emitted 61 JavaScript assets. Their combined gzip
size grew by 119 bytes.

On Boat's software WebGL2 renderer, I alternated seven fresh Chromium
profiles per build after one warm-up each. The Ariel link ran at Low,
1280 × 800 and 0.5 scale with normal downloads. The median navigation
to active flight was 635 ms before and 634 ms after (ranges 535–677
and 551–674 ms). The first animation callback after activation was at
642 and 644 ms from navigation. The median of the next six frame
intervals after discarding two was 145 and 152 ms respectively. These
timings include shader and terrain work on a software renderer.

## Verification

- All eight new cases failed on the original source. On the repair,
  288 tests passed across 26 files covering the viewport, terrain,
  admission and retention, camera, arrival, landing and shared sites.
- TypeScript (all three configurations), ESLint with zero warnings,
  Prettier and the production bundle passed. Vite printed its chunk
  size warning.
- The `practice-landing`, `landing-flight`, `mode-start` and `flight-resume`
  Playwright specs passed 61 cases in Chromium and 48 in WebKit, both
  before and after the Mars shading correction. The final run took
  24.7 minutes. WebKit skipped the 13 cases restricted to Chromium by
  the suites. Neither run had failures or retries.

## Remaining risks

The browser evidence comes from software WebGL2 on Boat. I did not
measure native WebGPU, hardware frame times or physical devices.
With both optional downloads unavailable the globe is deliberately
coarse and untextured up close. Fine relief and landing gear need
their respective modules. The pilot still sees the ship, the ground
and the instruments, with no wait for either module.
