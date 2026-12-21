# Surface traversal

Built on `a874b862` and checked on Boat `bx_5w2na2d2`. The shared ground
helper and optional output for `LandingMap.inspect` are in `e75f0d14`.

## Integration

- Call `createTraverse(body, surface, map, shipSite, saved?)` after checking
  ship support and preparing the map. Keep the same seeded surface and map.
  A missing safe exit or invalid saved pose throws before adoption.
- `pose` and `stats()` are live, borrowed values. Copy the pose for a save.
  A restore keeps the rotating coordinates, heading and odometer, checks
  altitude within 1 mm and starts at rest on the measured ground.
- Call `step` once per accepted 60 Hz tick with normalized axes. Positive
  turn is clockwise at up to 120°/s. Strafe right is positive. Neutral
  input stops immediately. Use `face(shipBearing)` for a return heading.
  Display `blocked` when a step fails. Permit boarding when `canBoard`.
  Dispose the traverse on boarding or flight replacement. The caller
  retains the map, ship, fuel, clock, input clearing and save lifecycle.
- Survey can reuse `createWalkGround` and `findEgress`. Exit tries 6.8 m
  east, then directions alternating around east in 22.5° increments,
  then 5.6 m. Each route starts at the 5.1 m gear boundary. The initial
  heading points away from the ship, including at a pole.

## Model and limits

The suit follows the terrain with assisted 2 and 4 m/s target speeds
between lunar and terrestrial gravity. It slows on slopes, in weaker or
stronger gravity and on bodies with a low orbital speed. The odometer
includes elevation changes. The 1 km radio limit, 8.5 m boarding range
and gear exclusion use the same reference-sphere arcs as site guidance.

Walking permits grades up to 25° at both the map and boot scales. Four
probes 25 cm from the boots check local rises and drops. Steps cover at
most 20 cm horizontally. The model samples terrain and checks the swept
gear circle. It does not simulate foot articulation or prove a route
through every possible obstacle. Earth uses the prepared coast mask.
The flight owner verifies ship support and handles boarding and launch.

## Checks

- All 37 focused tests passed, including real Moon terrain, Earth's
  authenticated coast bytes, a drop, lost terrain, corrupt saves, pole
  crossings, the date line, the largest terrain radius and radio return.
- The full Vitest run passed 2,199 tests across 243 files. Three optional
  checks for PostgreSQL, the correction sweep and Earth detail were
  skipped. The final large-world egress case was added to the focused run
  after the full run started. TypeScript, scoped ESLint and Prettier passed.
- A temporary Boat probe used the sunlit practice coordinates on 26
  non-Earth worlds with seeds 1, 42, 596 and 4294967295. All 104 traverses
  reached sampling range of a point 17 m east and returned to boarding
  range after restore. The ship site used ground height plus 8 m.
- At 15° N, 112° E on the seed 1 Moon, continuous brisk input at 60 Hz
  reached the radio boundary at 999.964 m after 14,910 accepted steps.
  Restoring, facing the ship once and walking back took 14,885 steps to
  8.466 m. The total odometer read 1,985.856 m. These checks used the
  physics API. The lead owns the complete flight and browser journey.

```sh
pnpm run typecheck
pnpm exec vitest run --maxWorkers=3
pnpm exec vitest run src/physics/{traverse,walkGround}.test.ts src/planet/{landingMap,footing}.test.ts
pnpm exec eslint --max-warnings 0 src/core/contracts/landing.ts src/planet/landingMap{,.test}.ts src/physics/{walkGround,traverse}{,.test}.ts
pnpm exec prettier --check src/core/contracts/landing.ts src/planet/landingMap{,.test}.ts src/physics/{walkGround,traverse}{,.test}.ts
```
