# Landing map

Built on `d3001cdf` and checked on Boat `bx_3g73cv7g` with the frozen
dependencies, Node 24.22.1 and pnpm 10.34.5.

## Flight integration

- Pass the journey's existing `flightSurface(seed)` to
  [createLandingMap](../../../../src/planet/landingMap.ts). Call `read`
  with the current primary, its parent-relative ship and the committed
  time. The reading and its three vectors are borrowed until the next
  read. Inspecting a marker leaves them and the live survey untouched.
- `eligible` describes the body. Require it and an empty `hazard` for
  contact. Speed, attitude, fuel and measured pad loads remain separate
  decisions. Gravity is μ/r² at the ship centre. Tilt is the angle
  between thrust and radial up. Gap is centre clearance minus 8 m.
  Drift subtracts the body's rotation at the ship's full radius.
- Call `prepare(earth)` before Earth approaches, practice or restoration.
  It shares a pending request and verifies the compressed and uncompressed
  coast data. A failed request rejects and leaves Earth unsafe. A later
  call can retry. Other bodies work throughout. Dispose the map on journey
  retirement to abort the request or release the 4 MiB of coast bits.
- Ordinary Earth stays at height zero. The registered dry-land check
  excludes uncertain coast cells. Procedural ocean beds need more than
  6 m of dry elevation at the centre and around the gear. Negative solid
  heights remain valid. Volcanic rock can support a landing. The existing
  lava terrain lacks a solid fissure mask and remains excluded.

## Footprint and limits

The map fits a plane to eight samples on the 4.24 m pad circle. It rejects
slopes of 5° or more and departures from that plane greater than 6 cm.
The centre height is always current. The surrounding survey can be reused
within 12.5 cm on approach. Crossing the 3 m handoff forces a fresh check.
Inside that zone, only a stationary stance within numerical roundoff can
reuse the survey. An unsampled obstacle can still affect contact. The gear
and integrated flight must establish actual support, save and liftoff.

## Evidence

The [map tests](../../../../src/planet/landingMap.test.ts) cover the real
coast file, bad or late responses, rotating frames including retrograde
spin, polar axes, the date line, clearance against the flight solver and
all four pad disks on the existing Moon and Mars contact meshes.

All 76 tests in nine files passed, including 17 landing map tests and
the original guided Earth landing and departure regressions. TypeScript,
ESLint and Prettier passed. To reproduce on Boat, run from the repository
root.

```sh
pnpm exec prettier --check src/planet/landing*.ts
pnpm exec eslint --max-warnings 0 src/planet/landing*.ts
pnpm run typecheck
pnpm exec vitest run src/planet/landingMap.test.ts src/planet/coast.test.ts \
  src/planet/ground/earth.test.ts src/planet/ground/contact.test.ts \
  src/core/tangent.test.ts src/core/localPose.test.ts src/physics/terrain.test.ts \
  tests/m4-landing/landing.test.ts tests/m4-ascent/flight.test.ts --maxWorkers=2 --silent
```

For seed 1 at 21,074,220 s the subsolar sites below passed. Coordinates
are rounded planetocentric degrees with east positive.

| Body | Latitude | Longitude | Height (m) | Slope |
| --- | ---: | ---: | ---: | ---: |
| Moon | 0.882050 | 146.929325 | 672.256 | 0.625° |
| Mars | 17.034162 | 179.586695 | 27.255 | 2.571° |
| Earth | 8.096748 | 30.992678 | 0 | 0° |

A Boat probe used seeds 1, 42, 596 and 4294967295, latitudes −80° through
80° and longitudes −180° through 170° at 10° intervals. Of 2,448 sites
per world, 2,301 passed on the Moon, 1,879 on Mars, 2,296 on Io and 2,360
on Europa. Across these bodies, Mercury, Venus, Titan, Phobos, Deimos and
a procedural ocean world, the steepest four-pad plane at a passing site
was 5.213°. The probe checked headings 0°, 22.5°, 45° and 67.5°.

In Node, five 6,000-tick lunar runs after warmup measured median costs of
about 1–2 µs per stationary read and 10 µs with a full moving survey,
including tangent-frame conversion. The module loaded with fetch,
graphics and Rapier imports blocked. Browser timing and the ordinary
flight journey belong to the integration check.
