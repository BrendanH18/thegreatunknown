# Credits and provenance

The Great Unknown is an original browser spaceflight game. Record each
shipped dependency, data release, font, texture and asset here with its
source, license, modifications and attribution before distribution.

## Reference works

- NASA/JPL Solar System Dynamics, [Approximate Positions of the Planets](https://ssd.jpl.nasa.gov/planets/approx_pos.html)
  and [Planetary Satellite Mean Elements](https://ssd.jpl.nasa.gov/sats/elem/).
  These describe the limits of fitted orbital elements.

## Software

- [Three.js 0.187.0](https://github.com/mrdoob/three.js), [MIT](public/licenses/three.txt).
  Copyright © 2010–2026 three.js authors. Graphics runtime.
- [Rapier 3D compat 0.21.0](https://github.com/dimforge/rapier.js),
  [Apache-2.0](public/licenses/rapier.txt).
  Local contacts. Load separately from the initial flight scene.
- Development tools include Vite, Vitest, ESLint, typescript-eslint, Prettier,
  @types/node, @types/three and pnpm (MIT), TypeScript and Playwright
  (Apache-2.0). Versions are pinned in package.json and pnpm-lock.yaml.

The horizon icon in public/horizon.svg is original project artwork.
Rapier is Copyright 2020 Dimforge EURL. Check the embedded Rust dependency
notices before introducing WASM in the flight runtime.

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
