# Terrain performance

Measured on Boat `bx_u4zthm5t` with Node 24.22.1, pnpm 10.34.5 and the
locked dependencies. The control was an archive of `1d4c8030`. The candidate
was that tree with only the terrain changes applied.

## What changed

- A fixed camera can reuse a settled split plan. The comparison includes
  position, velocity, direction, FOV, aspect and physical height. Workers
  can still deliver and retry tiles. A split waits for all four children
  and the required neighbours. Moving views reuse each tile's exact
  geometric bound. A settled cover also reuses its transforms and visibility
  if the projection, light and plan remain identical. Every presentation
  still requires draw acknowledgements.
- Consecutive samples can reuse four gradient indices in the same simplex.
  An empty crater or shield search can be reused only where the entire
  displacement stays inside a proven empty neighbourhood. Noise weights,
  coordinates, normals and contact heights still use the same doubles.
- The detail texture reuses interpolation weights and rows without changing
  the PRNG sequence or Float32 octave rounding.
- Upload-only meshes draw one indexed triangle until acknowledged. The
  full attributes, index and byte charges stay intact. Reordering unchanged
  tiles and seam masks no longer triggers a three-frame dissolve.
- The renderer skips patches wholly behind the closed terrain cover using
  tangent distances and a conservative lower bound on every stitched
  facet. This test switches off when the near plane could intersect relief.

## Results

| CPU workload                                 |   Control | Candidate | Speedup |
| -------------------------------------------- | --------: | --------: | ------: |
| Two-lane lunar descent, 10 m turn and climb  |  2,801 ms |  1,855 ms |   1.51× |
| Cold lunar selection and 534 generated tiles |  2,261 ms |  1,357 ms |   1.67× |
| Ground material creation                     |  17.66 ms |   4.78 ms |   3.69× |
| Moving selection per pose                    |  73.37 µs |  50.37 µs |   1.46× |
| Held terrain frame at 10 m                   | 177.82 µs |   5.46 µs |   32.6× |
| Held selection alone at 10 m                 | 129.81 µs |  0.167 µs |    775× |

Only the small, repeated selection operation exceeded 50× in CPU time.
The held result requires unchanged inputs. Normal flight changes the pose,
and the moving selection is the more representative measure for it.
The CPU workloads exclude GPU time, browser scheduling and worker messaging.

Both cold cuts produced identical tile and texture hashes. The 402 published
patches still contain 202,528 triangles and cost 5,882,064 upload bytes.
Triangles submitted solely for staging dropped from 202,528 to 402.
The moving plans contained the same total of 112,158 tile entries across
the 385 poses, including repeats. The held view kept 405
active patches, 34 drawn patches and level 18 in both runs.

## Checks

The release build, type checks, scoped ESLint and Prettier checks passed.
All 83 focused tests passed across 15 files. They include changes to the
pose and camera roll, missed acknowledgements, retries, hysteresis, stitched
seams, the seeded texture, ocean contact and the lunar replay.

Additional checks saved under the ignored `artifacts/perf50/terrain/` directory
used the same terrain sources on Boat.

- All 2,215 tile payloads across the six terrain types matched the control
  byte for byte, as did three independent detail texture seeds.
- A second comparison across all six terrain types covered 4,680 updates,
  including repeated poses, rapid changes of position, interrupted delivery,
  retries and cancellations. The ordered plans, priorities, leaves and queue
  counters matched the control.
- A synthetic 20 s lunar pass at 12 km with a 1,670 m/s velocity input and
  immediate tile delivery produced the same ten changes in tile membership.
  Published covers fell from 57 to 10 and transition frames from 168 to 27.
  This workload checks scheduling only and uses placeholder tile data.
- Chromium 160.0.8195.19 with SwiftShader rendered six fixed lunar poses
  plus repeated frames and changes of light at 640 × 360. All 20 candidate
  PNGs matched their controls byte for byte across WebGPU and WebGL2.
  The 640 km view needed 27 terrain draws instead of 36. The 13.95 km
  view needed 29 instead of 43. All 62 draws remained at 10 m.
- Both production WebGL2 runs passed the interruption, complete traverse
  and scene retirement checks. Each measured 415 frames over the same
  385 clearances, reached level 18 at 10 m and peaked at 6,392,540 terrain
  GPU bytes. Terrain draws fell from 14,940 to 12,688 (15.1%). The four
  2560 × 1440 PNGs were byte-identical. The control frames were 0, 30,
  213 and 410. The candidate frames were 0, 33, 216 and 410 because
  asynchronous delivery shifted some waits.

The software WebGL2 captures took 1,060.1 s and 1,004.6 s respectively,
including stalls for PNG readback. Other jobs shared the sandbox during
parts of each visual run. The captures check drawing and cleanup only.
Native GPU frame time and device-specific performance remain unmeasured.

## How to reproduce on Boat

Use the same Node and locked dependencies on both source trees. Copy
`tools/perf/terrain50/measure.mjs` to the control at the same path. Run
the following from each tree, keeping the timing runs isolated.

```sh
node tools/perf/terrain50/measure.mjs
pnpm exec vitest run --maxWorkers=1 tests/m8-terrain/replay.test.ts --reporter=verbose
pnpm run build
OUT="$HOME/terrain-stills" STILLS=1 node tests/m8-terrain/capture.mjs
```

Use a fresh output directory for each visual run. For an archive without
Git metadata set `RAILWAY_GIT_COMMIT_SHA` to the full control commit before
building. This is a local comparison only. The uncommitted candidate build
reports its base commit.

The local evidence includes `before/` and `after/` for the production runs,
`fixed-before/` and `fixed-after/` for the backend probes, and
`summary-cpu.txt` and `visual-comparison.log` for the results. The terrain
runtime diff used for the candidate is identified by `production-patch.sha256`.

The isolated script uses five measured batches after one warmup batch per
operation. Tile generation uses the actual terrain handler in one local
lane. The held terrain frame includes pose conversion, visibility, material
updates, draw callbacks and acknowledgement. The moving selector visits
385 descent and ascent poses with worker delivery blocked. The separate
two-lane Vitest replay executes the handler sequentially in-process, with
simulated GPU acknowledgements. Its figure is the median test duration of
three runs per tree.

For the auxiliary checks, copy the scripts from the local evidence directory
`repro/` into each source root. Run `node digest.mjs`, `node plans.mjs`,
`node moving.mjs` and `OUT="$HOME/terrain-fixed" node terrain-static.mjs`.
The static probe uses the adjoining `terrain-static.js` entry. Compare the
hashes, draw counts and cover transitions. Its timings are incidental.
