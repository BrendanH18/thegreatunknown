# G014 · Stock High at 2560 × 1440

One RTX 4090 ran both production sites, original first. The original
was `5b9eecbe` and the graphics build was `f92ccd5c`. This predates
the additional Sandbox starts, distant Earth handover and final
capture checks. The stock preset, viewport, scale, browser and
observer were the same. The render targets differed.

| Measurement | Original · RGBA16F 2× | Graphics · R11G11B10F 4× |
| --- | ---: | ---: |
| Ready, ms | 2,657.8 | 2,623.8 |
| First ignition, handler to HUD, ms | 20.595 | 23.555 |
| First ignition, event timestamp to HUD, ms | 26.010 | 24.495 |
| First burn, gap p50 / p95 / max, ms | 16.67 / 33.34 / 283.32 | 16.67 / 33.33 / 66.67 |
| First burn, gaps over 17 ms | 12 of 119 | 6 of 119 |
| First burn, observed GPU p50 / p95 / max, ms | 2.138 / 19.977 / 318.616 | 1.963 / 17.985 / 79.961 |
| Coast, gap p50 / p95 / max, ms | 16.67 / 16.67 / 16.67 | 16.67 / 16.67 / 16.67 |
| Coast, observed GPU p50 / p95 / max, ms | 2.125 / 2.201 / 19.665 | 2.101 / 2.195 / 15.757 |
| Warm burn, gap p50 / p95 / max, ms | 16.67 / 16.67 / 16.67 | 16.67 / 16.67 / 50.00 |
| Warm burn, observed GPU p50 / p95 / max, ms | 0.595 / 2.160 / 7.492 | 1.501 / 2.163 / 15.337 |
| Cutoff, gap p50 / p95 / max, ms | 16.67 / 16.67 / 16.67 | 16.67 / 16.67 / 16.67 |
| Cutoff, observed GPU p50 / p95 / max, ms | 2.130 / 2.216 / 16.575 | 1.426 / 2.140 / 16.545 |

Both builds held a 60 Hz median cadence. The update did so with
4× MSAA. The longest observed gap shrank during the first burn and
grew during the warm burn. One key press per build gave opposite
orderings depending on whether timing began at the browser event
timestamp or at the page's listener. This single fixed-order pair
establishes neither a speedup nor a difference in input latency.

**The first burn includes Earth map streaming.** Each trace recorded
223,958,359 bytes of known-size texture uploads across 56 of 121
timed frames and two writes of unknown size. The median GPU readings on those 56
frames were 14.611 and 14.673 ms. On the other 65 frames they were
0.617 and 0.598 ms. The first-burn p95 includes the cost of streaming.

**The warm medians are sensitive to timing variation.** GPU readings
clustered near 0.5, 1.4 and 2.1 ms. Adjacent readings differed by
more than 2× on 37 occasions in the original and 43 in the update.
Draw counts stayed constant throughout that stage at 34 and 32
per frame respectively. The median rose during the warm burn and
fell at cutoff. Both p95s changed little. The cause of the clusters
is unknown. These medians cannot establish a change in rendering cost.

## What was measured

Chromium 160.0.8195.19 on Linux used ANGLE OpenGL WebGL2 and driver
595.112.07. Before the game loaded, a WebGPU probe page found no
adapter and the next configuration gave a blank scene. Hardware
WebGPU performance remains unmeasured. Each build verified the
WebGL2 flight and black hole, including the images. Only the updated
build requested the stellar supplement.

Every sampled interval contained GPU work in both runs. There were
120, 98, 120 and 90 such intervals across the four stages, yielding
119, 97, 119 and 89 within-stage gaps. Gaps use timestamps of callbacks
that submitted work. Each stage has one more callback than intervals.
GPU samples attach directly to the callback that started the query.
Upload times are matched to callback entry on the page clock.
Physical display latency is outside this probe.
The GPU column uses `EXT_disjoint_timer_query_webgl2`. Neither timer
reported disjoint results. The last two cutoff queries in each trace
were still pending at exit, giving 444 of 446 and 443 of 445 observations.
The [verified summary](hardware.json) preserves per-stage counts,
timer coverage, inputs, fuel readings and the two revisions.

## Reproduction

Both packs used the observer from `f92ccd5c`. The original used its
own clean site build. The same observer recorded the single-sample
resolve texture and the 2× or 4× multisampled storage. Both offline
960 × 600 software WebGPU rehearsals resolved RGBA16F at 4×. The
larger production target triggered the new format selection on the GPU.

With the two verified export directories on Boat, repeat the offline
reduction from the repository root.

```sh
node tools/perf/flight50/hardware.mjs before after \
  f92ccd5cbcf8ab9c01c3db183b096037aa428322 hardware \
  5b9eecbee6cffcd2b6bdf605ea593a2de19c698c
```

The [operator log](../../../../ops/RUNPOD.md) records lifecycle and
cost. Only the aggregate report is in the repository.
