# Credits and provenance

The Great Unknown is an original browser spaceflight game. Record each
shipped dependency, data release, font, texture and asset here with its
source, license, modifications and attribution before distribution.

## Reference works

- NASA/JPL Solar System Dynamics, [Approximate Positions of the Planets](https://ssd.jpl.nasa.gov/planets/approx_pos.html)
  and [Planetary Satellite Mean Elements](https://ssd.jpl.nasa.gov/sats/elem/).
  These describe the limits of fitted orbital elements.

## Earth imagery

Courtesy of NASA Earth Observatory. We adapted Reto Stöckli's 2004 July
Blue Marble, Joshua Stevens's 2016 Black Marble from VIIRS data by Miguel
Román and the 2002 MODIS cloud layer by Reto Stöckli and Robert Simmon.
See the [Earth source credits, processing and usage terms](public/worlds/earth/CREDITS.md).

The guidance and terrain coast mask in [approach.bin](public/approach.bin)
derives directly from Reto Stöckli's [July 2004 Blue Marble Next Generation with topography, 21600 × 10800 JPEG](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography/july/world.topo.200407.3x21600x10800.jpg),
NASA Earth Observatory, Goddard Space Flight Center. Source SHA-256
`40a42c4511ccfbcdc6928d026a50da190e718772c7e6141ebd4ee9dbe946eda8`.
We box-filtered the original, repaired the Arctic seam, classified RGB
at 8192 × 4096 and packed one bit per cell, north first, before gzip
compression. Ice counts as solid. Shallows, shadows and small islands
can be misclassified. Relief is synthetic.

Earth imagery is historical. The night atlas represents artificial lighting
rather than real-time conditions. No NASA endorsement is implied.

## Generated materials and optics

The following assets are original works for The Great Unknown, copyright
2026 Brendan Hallas, distributed under the [project MIT license](LICENSE).
They were generated from the formulas in [tools/bake](tools/bake) without
external textures or captured imagery. The Earth photographs credited
above remain separate layers with their own terms.

On 16 December 2026 one supervised RunPod RTX 4090 job (G008) ran
each program with `nvcc -O3 -std=c++17 bake.cu -o bake` and
`./bake output.bin`. The six program and verification files at
`7086fd592fbd8da09adb810b16ce03bd6c6b2404` formed an uncompressed
30,720-byte source archive. SHA-256
`edaa7292cdd4dd506e59bef5d6aebad429d8fe4196c1bc9e54c8c447e33f8f53`.
Each file passed its independent verifier and matched the corresponding
Boat CPU reference byte for byte. Reproduction commands are in the
[bake notes](tools/bake/README.md).

- [craft.bin](public/craft.bin), 524,320 bytes, from
  [skiff07-v1](tools/bake/craft/bake.cu). Four original finishes combine
  panel slopes, horizon occlusion, tint, roughness, metallic fraction
  and local relief. Cockpit and exterior use different physical scales.
  SHA-256 `8dffaf7aa1e1450c0b5848882d203a4beaf8d62e627e27b359f8b5a01b863bbf`.
- [earth-detail.bin](public/earth-detail.bin), 426,008 bytes, from
  [tgu-earth-transport-v1](tools/bake/earth/bake.cu). Direct and diffuse
  sunlight use an Earth density profile with molecular and aerosol
  scattering and ozone absorption. Four synthetic cloud layers integrate
  depth along sheared noise columns. The clouds depict synthetic weather.
  SHA-256 `7f44a5a06992d66742b0afec9a8112dbfefa039fe250c2232530e912a5b74de7`.
- [lens.bin](public/lens.bin), 1,048,576 bytes, from
  [the accretion disc calculation](tools/bake/lens/bake.cu). Blackbody
  radiance is integrated through three idealised spectral bands as a
  function of disc radius and observed frequency shift. The display
  temperature and turbulence are illustrative.
  SHA-256 `4bc093405fc8890534472aeda126db0f90f9d1632c71de1b5e2c09776109434e`.

The separate `v1.r32f` ray table is also original. Vite runs the
[Schwarzschild integrator](src/universe/deflection.ts) on the build host
and checks all 2,113,536 bytes before distribution. The table stores
capture and escape geometry on either side of the critical curve.
SHA-256 `2f1cf0d4d407360a6c8bd87a7e74a248ef3864650ee25777967d37cc93abe0d6`.

## Software

- The optional account page uses unmodified [Clerk JS 6 and Clerk UI 1](https://github.com/clerk/javascript)
  from the configured Clerk Frontend API. Both packages use the
  [MIT license](https://github.com/clerk/javascript/blob/main/LICENSE).
  Clerk hosts the authentication service under its [service terms](https://clerk.com/terms).
- The Node.js save service uses the unmodified npm distributions of
  [jose 6.3.1](https://github.com/panva/jose) (Filip Skokan, MIT),
  [Postgres.js 4.3.0](https://github.com/porsager/postgres) (Unlicense),
  [Svix 2.11.2](https://github.com/svix/svix-webhooks) (MIT),
  and [AWS SDK for JavaScript, client-s3 3.1194.0](https://github.com/aws/aws-sdk-js-v3)
  (Apache-2.0). Their license files remain with their server packages.
  None is bundled into the browser game.

- [Sentry JavaScript SDK 10.78.2](https://github.com/getsentry/sentry-javascript),
  [MIT notices](public/licenses/sentry.txt) for the browser, browser utilities,
  core and conventions (0.16.0) packages. The optional client reports errors
  only. Replay and feedback integrations are excluded from the game bundle.
- [Three.js 0.187.0](https://github.com/mrdoob/three.js), [MIT](public/licenses/three.txt).
  Copyright © 2010–2026 three.js authors. Graphics runtime.
- [Rapier 3D compat 0.21.0](https://registry.npmjs.org/@dimforge/rapier3d-compat/-/rapier3d-compat-0.21.0.tgz),
  [Apache-2.0, embedded notices and source access](public/licenses/rapier.txt).
  Earth Return's separate contact program bundles the JavaScript and the
  unchanged published WASM. Copyright 2020 Dimforge EURL (bindings) and
  Copyright 2020 Sébastien Crozet (Rapier 0.36.0, Parry and nalgebra).
  The [publishing run](https://github.com/dimforge/rapier/actions/runs/36112107426/attempts/1)
  identifies the [engine and bindings source](https://github.com/dimforge/rapier/tree/b716d375efc0201003f0cd9ef7168eee0b62c177).
  The game's Rapier link also gives direct access to the adapted
  [arena](https://raw.githubusercontent.com/dimforge/rapier/b716d375efc0201003f0cd9ef7168eee0b62c177/src/data/arena.rs)
  and [graph](https://raw.githubusercontent.com/dimforge/rapier/b716d375efc0201003f0cd9ef7168eee0b62c177/src/data/graph.rs)
  sources. Notices include base64-js 1.5.1 (MIT), tslib 2.4.1 (0BSD),
  wasm-bindgen glue, identified Rust components and associated credits.
- Development tools include Vite, Vitest, ESLint, typescript-eslint, Prettier,
  @types/node, @types/three and pnpm (MIT), TypeScript and Playwright
  (Apache-2.0). Versions are pinned in package.json and pnpm-lock.yaml.

The [serialization pipeline](https://github.com/dimforge/rapier/blob/b716d375efc0201003f0cd9ef7168eee0b62c177/bindings/typescript/src/pipeline/serialization_pipeline.rs)
uses bincode. The supplemental notices include bincode 1.3.3 (Ty Overby,
MIT), ordered-float 5.3.0 (Jonathan Reem, MIT) and other Rust credits.
To cover libraries whose paths may be stripped, we compared the shipped
module with a reference Cargo resolution for wasm32-unknown-unknown.
It starts from the packaged rapier3d 0.36.0 lock, the publisher's
[binding template](https://github.com/dimforge/rapier/blob/b716d375efc0201003f0cd9ef7168eee0b62c177/bindings/typescript/builds/prepare_builds/templates/Cargo.toml.tera)
and versions identified in the binary. The [archive checksums](tools/notices/archives.sha256)
include precautionary entries for build tools and possible dependencies.
The exact publisher workspace lock and link map remain unavailable.
This comparison did not rebuild or change the runtime module.

The horizon icon in `public/horizon.svg` is original project artwork.
The three install icons are PNG exports of that SVG. To reproduce them
with librsvg 2.58.0, run `rsvg-convert -b '#081222' -w 192 -h 192 public/horizon.svg -o public/icon-192.png`.
Use 512 for `icon-512.png` and 180 for `apple-touch-icon.png`.

The three homepage images in public/home-{earth,jupiter,saturn}.jpg
are original in-game captures from `950d0044`. They show the opening Sol
burn and two Sandbox orbits, with the flight instruments hidden. The
Earth imagery and stellar catalogue acknowledgements below also apply.
The first flight briefing and social previews reuse the Earth frame.
The planner, Earth return, galaxy atlas and black hole views in
`public/home-{planner,return,atlas,lens}.jpg` are original gameplay
captures from the 20 December 2026 build on Boat. They use the game's
flight instruments, catalogue, terrain and Observatory renderer. The
project MIT license applies to the original work and the source imagery
and catalogue retain their terms as listed here.

The Moon expedition, the Meridian fitting bay and the return survey in
`public/home-{field,station,mission}.jpg` and the approach in
`docs/evidence/launch/docking.jpg` are 1280 × 800 captures from the
production build at `9ca82703`. The first Unknown briefing uses a 1440 × 1000
photo from the in-game camera at seed 1 (`public/home-unknown.jpg`).
It came from the earlier `4b9b4c82` game tree on Railway Dev at `9d701508`.
All five views used High on Boat on 21 December 2026.
The suits, station, skiff fittings and mission and rank emblems are
original procedural geometry and vector work under the project MIT
license. The same sky, terrain and catalogue credits apply.

The [phone preferences](tasks/expansion/flight-ui/preferences.png) capture
shows `9ca82703` at 390 × 844 in Chromium on Boat. The same
project license and Earth credits apply.

The [flight controls and recovery captures](tasks/expansion/flight-controls/HANDOFF.md)
show the game at `5c94b342`, with the two Saturn views from `d47d8ec0`,
in Chromium on Boat on 21 December 2026.
The same project licence, terrain, Earth and sky credits apply.

The mode cards, first flight briefing, phone, cockpit and planner
in `docs/evidence/launch` are original screen captures of Railway Dev
at `debf4116` on Boat, 21 December 2026. The same project license
and source imagery credits apply.

The [two flight modes](tasks/ops/exploration/HANDOFF.md) are original
Chromium captures on Boat from 27 December 2026. The in-flight views
use the production bundle from `dd2383c5` with touch input at 390 × 844.
The homepage capture includes the revised jump drive description at
1260 pixels wide. The same project licence, sky and Earth credits apply.

The [flight recovery and progression screenshots](tasks/ops/game-fundamentals/HANDOFF.md)
are original captures from the 27 December 2026 Boat tests. The phone
view of the three-slot selector uses the game's crash menu with test
data. The same project licence and source imagery credits apply.

## Solar System

Orbital elements, orientation and physical parameters use numerical data
from NASA/JPL-Caltech Solar System Dynamics, NAIF and the contributing
ephemeris teams, NASA PDS Ring-Moon Systems Node, NASA Science and NSSDCA,
ESA and USNO/IERS. See the [source list, epoch and conversion details](src/universe/data/PROVENANCE.md).

For all 32 orbits we preserve the Horizons J2000 position and velocity
direction and fit speed to mean sidereal motion with combined gravity.
The 21 synchronous moons use NAIF's mean rotation rates. The other
orbits use SSD periods. Primaries follow system barycentres, omitting
reflex motion. Eccentricity produces optical libration. Physical libration
is frozen at epoch. Hyperion uses an illustrative 13-day roll in place of
chaotic tumbling. Many temperatures, atmospheric cutoffs and colours are
approximate.

## Nearby stars

[HYG 4.4](public/catalogue/README.md) by David Nash (Astronomy Nexus) and
contributors. The Great Unknown filtered the 100 light-year catalogue,
transformed it into J2000 ecliptic coordinates, quantised and compressed it.
The additional Sol sky light table covers bright stars beyond 100 light-years
with measured distances. It uses the same frame and estimates colour from
B−V with [Ballesteros (2012)](https://arxiv.org/abs/1201.1809).
Source and adapted stellar data are available under
[CC BY-SA 4.0](public/catalogue/LICENSE.txt). The application estimates
mass and temperature where those quantities are unavailable. Keep the
original credits and change record with further adaptations of the data.
