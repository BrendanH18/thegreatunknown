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

## Software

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

The horizon icon in public/horizon.svg is original project artwork.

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
contributors. The 100 light-year subset was filtered, transformed into
J2000 ecliptic coordinates, quantised and compressed by The Great Unknown.
Source and adapted stellar data are available under
[CC BY-SA 4.0](public/catalogue/LICENSE.txt). The application estimates
mass and temperature where those quantities are unavailable. Keep the
original credits and change record with further adaptations of the data.
