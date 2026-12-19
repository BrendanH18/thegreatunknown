# G014 · Stock High at 2560 × 1440

One RTX 4090 ran both production sites, original first. The original
was `5b9eecbe` and the graphics build was `f92ccd5c`. This predates
the additional Sandbox starts, distant Earth handover and final
capture checks. The stock preset, viewport, scale, browser and
observer were the same. The render targets differed.

| Measurement | Original · RGBA16F 2× | Graphics · R11G11B10F 4× |
| --- | ---: | ---: |
| Ready, ms | 2,657.8 | 2,623.8 |
| First ignition to HUD, ms | 20.59 | 23.56 |
| First burn, gap p50 / p95 / max, ms | 16.67 / 33.34 / 283.32 | 16.67 / 33.33 / 66.67 |
| First burn, observed GPU p50 / p95, ms | 2.138 / 19.977 | 1.963 / 17.985 |
| Warm burn, gap p50 / p95 / max, ms | 16.67 / 16.67 / 16.67 | 16.67 / 16.67 / 50.00 |
| Warm burn, observed GPU p50 / p95, ms | 0.595 / 2.160 | 1.501 / 2.163 |
| Cutoff, gap p50 / p95 / max, ms | 16.67 / 16.67 / 16.67 | 16.67 / 16.67 / 16.67 |
| Cutoff, observed GPU p50 / p95, ms | 2.130 / 2.216 | 1.426 / 2.140 |

The first burn had a smaller worst gap. Warm GPU time and the
largest warm gap increased. Neither median cadence moved past the
60 Hz display limit. This single pair cannot establish an overall
speedup, isolate a shader cost, or separate run order from startup.

## What was measured

Chromium 160.0.8195.19 on Linux used ANGLE OpenGL WebGL2 and driver
595.112.07. The first WebGPU probe found no adapter and the second
gave a blank scene. Both hardware results came from the validated
WebGL2 path. Each build verified the flight and black hole, including
the images. Only the updated build requested the stellar supplement.

Every sampled interval contained GPU work in both runs. There were
120, 120 and 90 such intervals across the three stages, yielding
119, 119 and 89 within-stage gaps. Gaps use timestamps of callbacks
that submitted work. Physical display latency is outside this probe.
The GPU column uses `EXT_disjoint_timer_query_webgl2`. Neither timer
reported disjoint results. Two final queries in each trace were still
pending at exit, giving 444 of 446 and 443 of 445 observations.
The [verified summary](hardware.json) preserves per-stage counts,
timer coverage, inputs, fuel readings and the two revisions.

## Reproduction

Both packs used the observer from `f92ccd5c`. The original used its
own clean site build. The same observer recorded the single-sample
resolve texture and the 2× or 4× multisampled storage. Both offline
960 × 600 rehearsals resolved RGBA16F at 4×. The larger production
target triggered the new format selection on the GPU.

With the two verified export directories on Boat, repeat the offline
reduction from the repository root.

```sh
node tools/perf/flight50/hardware.mjs before after \
  f92ccd5cbcf8ab9c01c3db183b096037aa428322 hardware \
  5b9eecbee6cffcd2b6bdf605ea593a2de19c698c
```

The [operator log](../../../../ops/RUNPOD.md) records lifecycle and
cost. Only the aggregate report is in the repository.
