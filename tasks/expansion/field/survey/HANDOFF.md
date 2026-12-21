# Surface survey

Implementation `05adce05` builds on `a874b862`. Checked on Boat `bx_set75u65`
with Node 24.22.1 and pnpm 10.34.5. Include the walk changes `e75f0d14`
and `1d98f033` for the shared ground checks, exit and walking controller.

## Integration

Call [createFieldSites](../../../../src/game/fieldSites.ts) with the flight
seed, body, surface, prepared landing map, current ship site and field log.
Generate once when stepping out or restoring, then refresh after a sample.
Keep this work off the tick and render paths. Pass the chosen site's exact
latitude, longitude, ground altitude and kind into the log with the body ID
and simulation time. The caller owns collection range, log capacity and saves.

The four ranges are 15–19, 30–36, 46–54 and 64–74 metres from the ship.
The closest feature follows the exit heading when clear. Each ring has one
seeded kind. Alternative bearings keep new sites at least 25° apart. The
original observations use the world's terrain family, local area and seed.
The five special ice cores draw on the game's Solar System compositions.
These are fictional findings. Elevations come from the flight surface.

Use the returned order for guidance. The log keeps a collected marker at
its body-fixed coordinates despite small shifts in support or a different
exit. Near a pole, where local east can reverse, the seeded range and
kind allow recovery. A new candidate within two sampling radii of an old
sample on the same body is skipped.

The search tests the walk from the exit, the leg from the preceding
marker to a new feature and the return to boarding range at intervals up
to 0.5 m. A collected feature can stay visible across the gear when there
is a clear route around it. The pilot may need to turn. Narrow obstacles
can fall between probes. The live walker checks its own steps. A confined
site can have fewer than four markers or none.

## Boat checks

- [19 survey tests](../../../../src/game/fieldSites.test.ts) passed.
  Seven sunlit walks cover the Moon, Mars, Earth, Io, Europa and Deimos.
  They exercise the starting heading, all four sites, recovery on foot,
  return to boarding range and a ship offset on a second restore. Other
  cases cover the poles, date line, a changed exit, stale samples, steep
  terrain, water, seed variation and different ice deposits.
- A temporary probe used all 27 sunlit practice starts with seeds 1, 42,
  596 and 4294967295. Each walk started at the approach coordinates with
  the ship centre 8 m above ground. All 108 tours reached the four sites
  in order and returned within boarding range. The 60 Hz controller took
  557,886 steps over 25.87 km. All 432 markers survived a 15 cm ship shift.
  The median initial site search took 11.08 ms in Node on Boat.
- At the seed 1 Moon practice site the regolith core was 15.53 m east
  of the ship, 8.73 m from the boots. With seed 596 the ejecta ridge
  was 18.37 m east, 11.57 m from the boots.
- In a second probe, two walks near the Earth coast ran into the gear
  between sites. The search now reserves a sampling radius of extra gear
  clearance on that leg. A regression at 35° N, 76.86043° W with seed 42
  failed on the old search and passed after the change. All 76 additional
  tours near coasts, poles and the date line then passed. All 296 markers
  were also reachable individually and retained on restore.
- A temporary flight probe started from 104 km above the Moon, landed and
  walked 247.71 m to four samples and back in 61.93 simulated seconds.
  The ship stayed supported and spent no fuel on the walk. The pilot came
  within 8.45 m, launched and reached bound orbit. Mars and Earth had the
  same four-sample journey from 25 m through powered liftoff. All three
  restored the ship after the first sample. The probe round-tripped the
  walker and log separately alongside the existing v4 ship record.
- TypeScript, scoped ESLint and Prettier passed. The focused run passed
  78 tests across seven files. The full suite passed 2,219 tests across
  244 files. The optional PostgreSQL, correction sweep and Earth detail
  checks were skipped.

The lead owns integrated v5 save, input, presentation and browser checks.
Reproduce the checks from the checkout with both walk changes.

```sh
pnpm run typecheck
pnpm exec eslint --max-warnings 0 src/game/fieldSites*.ts
pnpm exec prettier --check src/game/fieldSites*.ts
pnpm exec vitest run src/game/fieldSites.test.ts src/physics/{walkGround,traverse}.test.ts \
  src/planet/{footing,landingMap}.test.ts tests/landingJourney.test.ts \
  src/core/random.test.ts --maxWorkers=2
pnpm exec vitest run --maxWorkers=3
```
