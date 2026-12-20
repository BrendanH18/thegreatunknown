# Orbital light

The [gallery](../../../docs/evidence/orbital-light/README.md) shows
the flight, the new orbits and the downloaded photograph. The initial
Earth campaign and old saves still open where the player left them.
Use Flights to start a **new Sandbox** over the Moon, Mars, Jupiter or
Saturn. This replaces the active journey after confirmation. The
starting orbits are physical states. Jupiter starts 12,000 simulated
seconds later so the storm is sunlit.

## What changed

- [Earth](earth/HANDOFF.md) now has moving cloud shadows, seas,
  city lights and a more detailed limb. The same map chains serve
  nearby and distant views. From the Moon, Earth initially needs
  about 4 MiB of maps on Low. Approach it to promote the textures.
  The worker now sends only those levels to a distant scene or an
  interim view, saving **60 MiB** per set. The encoded source and
  filtering work stay the same. Chromium, Firefox and Linux WebKit
  returned the same retained bytes as a full decode.
- [The Skiff](ship/HANDOFF.md) picks up reflected planet light.
  Its jets respond to ambient pressure and the cockpit has its own
  illumination. A shadow map is reused while its inputs are unchanged.
- [The worlds](worlds/HANDOFF.md) add resolved craters, haze, storms,
  ring shadows and stellar convection. These procedural details are
  artistic. They do not define the altitude, gravity or contact surface.
- [Photograph](photo/HANDOFF.md) provides reversible framing,
  exposure, an option to hide the ship and a full-size PNG. Zooming
  in from lunar orbit can require sharper Earth maps. Keep the last
  scene on screen while transferring those rows. The shutter waits
  for the replacement. Zooming back out cancels a pending replacement
  and leaves the original globe in use.
- The sky accounts for overlapping discs, atmospheric daylight and
  adaptation. A further 8,114 catalogued stars stream after launch
  into the existing draw. The HDR selector prefers half float and
  can trade unused alpha and precision for better antialiasing.
- Start, load or service a Sandbox flight and the chase camera
  keeps the primary in view. Restoring a save retains the selected
  target even when it is a different body.

## Hardware and software rendering

The [RTX 4090 trial](results/HARDWARE.md) used the earlier graphics
revision `f92ccd5c`. At 2560 × 1440 both builds sustained a median
16.67 ms between submitted frames. The update used 4× MSAA where
the original used 2×. This is one WebGL2 run per build. Uploads,
variable GPU timings and fixed order limit any speed comparison.

The [software results](results/software.csv) compare `5b9eecbe`
with each of three successive revisions. Chromium 160.0.8195.19 ran
WebGL2 on SwiftShader at scale 1. Within each comparison a single
Boat worker ran ten pairs per preset, alternating which build went
first. `before` is the original and `after` is the candidate. Each
row gives the UTC start of the run. Compare within a series, since
the worker and its load can change.

These medians are for the approved `5deb2062` against its own original
runs. Values are milliseconds except for completed frames per second.

| Observation | High original | High updated | Low original | Low updated |
| --- | ---: | ---: | ---: | ---: |
| Ready | 893.79 | 929.50 | 840.40 | 815.15 |
| Completed fps | 3.91 | 4.86 | 9.55 | 10.29 |
| Completion p50 | 250.17 | 200.55 | 308.93 | 284.03 |
| Completion p95 | 300.01 | 217.16 | 333.53 | 317.30 |
| First Moon quote | 218.38 | 214.00 | 253.78 | 262.72 |
| Repeat Moon quote | 0.68 | 0.55 | 0.54 | 0.55 |
| Burn plan | 6.87 | 5.10 | 6.39 | 7.01 |
| Space to completed full-thrust frame | 784.76 | 536.23 | 635.25 | 559.59 |

Throughput rose in all ten pairs at each preset. Comparing the
unrounded medians gives **+24.2% on High** at 960 × 600 and
**+7.7% on Low** at 390 × 844. High took 36 ms longer to open.
The Low quotes and burn plan also took longer. The thrust measurement
includes the HUD update interval, queued work and a fence poll. It
cannot isolate simulation response or display latency.

The earlier `772746ab` series measured +21.1% on High and +2.8% on
Low. At `43c5083d` it was +26.1% and +6.3%. Several short timings
changed direction, including the first Moon quote. These software
measurements give no estimate of native frame rates.

Build both revisions with the same installed packages on Boat. For
each pair and preset use [play.mjs](../../../tools/perf/flight50/play.mjs)
on each unmodified output. The driver requires the selected preset,
all six Earth maps and the baked detail, warms eight draws and times
60 completed frames. The observer waits on a GL fence for each final
fullscreen draw. Overlap is possible, so frame latency can exceed
the average interval. The report validates revisions and raw times.

```sh
# Assign site, tier (high or low), pair (1 to 10) and side (before or after).
node tools/perf/flight50/play.mjs "$site" "runs/$tier-$pair-$side" "$tier" 60
# After all forty runs
node tools/perf/flight50/report.mjs runs \
  5deb2062f2ec225dcce15e0f36d3fb81cb0717aa 10 '' \
  5b9eecbee6cffcd2b6bdf605ea593a2de19c698c
```

## Opening, flying and returning

The [route](../whole-game/route.mjs) opens the game, fires the engine,
checks fuel use, cuts thrust, visits the cockpit, returns to chase,
opens and closes the system chart, then pauses and resumes. It waits
for a completed draw at all six input transitions. A separate
[burn](../whole-game/hold.mjs) checks how much simulation time and
how many submitted draws the game reports over at least 12 seconds
of continuous thrust. This includes startup streaming. The burn
counts submissions without waiting for individual completions.

Here are medians from four alternating pairs per profile, original
`5b9eecbe` → approved `5deb2062`. Viewports match the presets above.
The [individual runs](results/routes.csv) also include the earlier two
series. Each row joins a route and a separate burn by build, preset,
backend and pair number. Both use software graphics.

| Browser and renderer | Preset | Open to resume, ms | Burn submissions/s | Simulation ticks/s |
| --- | --- | ---: | ---: | ---: |
| Chromium WebGL2 | High | 7,098 → 6,547 | 2.04 → 2.37 | 60.0 → 60.0 |
| Chromium WebGL2 | Low | 5,795 → 6,291 | 3.68 → 4.00 | 60.0 → 60.0 |
| Chromium WebGPU | High | 7,354 → 6,402 | 2.38 → 2.82 | 56.6 → 58.2 |
| Chromium WebGPU | Low | 5,413 → 5,201 | 4.86 → 4.69 | 59.5 → 59.8 |
| WebKit WebGL2 | Low | 3,134 → 3,149 | 18.20 → 15.75 | 60.2 → 60.1 |

High completed the route sooner on both backends. Low took longer
in both WebGL2 browsers. Low also submitted fewer draws on WebKit
and Chromium WebGPU during the burn. The WebGPU High software runs
still dropped up to 1.27 s of simulation time on the update and
1.08 s on the original. The flight clock still limits advances
during display stalls. A faster completed frame during a settled coast
does not guarantee a quicker flight through all of these transitions.

## Production checks

Opus and Neon [approved](../../../reviews/LOG.md) `5deb2062` after
the lighting, camera and handover fixes. Formatting, lint, type
checks, the production build, assets and notices all passed. The
first run enabled the Earth detail check and passed 2,261 unit tests
with one skip. Enabling the optional lunar correction sweep as well
gave **2,269 passes with no skips**.

```sh
CORRECTION_SWEEP=1 EARTH_DETAIL=public/earth-detail.bin pnpm run test
```

All 390 end-to-end tests passed across Chromium, Chrome and WebKit.
Firefox and Edge passed 24 device checks. Input interruption had 11
passes and one skip for simultaneous contacts outside Chromium.
The editor passed eight checks. The renderer, HTTPS host, warm
revisit, Earth, sky and target probes passed.

All five fresh browsers passed the transfer limit. These individual
software openings were within six seconds. An earlier WebKit run
on `772746ab` took 8.27 s. In a separate alternating check, all six
original and six updated WebKit openings finished within six seconds.
This does not predict native performance on an iPhone, iPad or Mac.

| Browser | Backend | Ready, s | Wire bytes |
| --- | --- | ---: | ---: |
| Chromium 160 | WebGPU | 0.99 | 3,542,720 |
| Chrome 151 | WebGL2 | 0.96 | 3,543,592 |
| WebKit 27.2 | WebGL2 | 2.70 | 1,799,603 |
| Firefox 162 | WebGL2 | 2.52 | 3,542,720 |
| Edge 159 | WebGL2 | 0.92 | 3,543,592 |

Using the same installed dependencies and build on Boat, exercise
the four starts, the camera and the downloaded PNGs with these runs.

```sh
node tools/perf/flight50/still.mjs dist captures/gl gl low sandbox
node tools/perf/flight50/still.mjs dist captures/gpu gpu high sandbox
node tools/perf/flight50/still.mjs dist captures/webkit webkit low sandbox
node tools/perf/flight50/still.mjs dist captures/phone gl low zoom
node tools/perf/flight50/still.mjs dist captures/desktop gpu high zoom
node tools/perf/flight50/still.mjs dist captures/high gpu high 1440p
```

All six passed. The zoom test cancels on the first real map request.
On the second try it holds the request until the pilot presses Capture.
Low used 71 transfer-only slices and High used 18, with zero missed
upload limits. Both returned from the cancelled zoom with the original
map set and exposed the next shot with the sharper maps. At 2560 × 1440
the software WebGPU run retained scale 1, 4× MSAA, a packed HDR target
and the full Earth with 8,114 distant stars.

## Ten-minute memory check

The unchanged [Chrome control](../../../tests/m8-endurance/flight.pw.ts)
runs three Observatory visits in 90 seconds before taking 600
observations in ten minutes, with another visit each minute. On
Boat, Chrome 151.0.7922.108 used llvmpipe at 1280 × 800. Run from
the matching production build on an otherwise idle worker.

```sh
LIBGL_ALWAYS_SOFTWARE=1 ENDURANCE=control xvfb-run -a \
  node_modules/.bin/playwright test -c tests/m8-endurance/playwright.config.ts --workers=1
```

The [per-minute minima](results/endurance.csv) retain all six runs.
The [test](../../../tests/m8-endurance/heap.ts) averages the first
two minima and compares that baseline with the average of the last
two. It allows at most 2% growth and a fitted slope of 0.2% of the
baseline per minute.

| Revision | Growth | Slope per minute | Result |
| --- | ---: | ---: | --- |
| Original `5b9eecbe` | 3.858% | 0.503% | Failed both |
| Approved `5deb2062`, first run | 0.787% | 0.178% | Passed |
| Approved `5deb2062`, repeat | 1.508% | 0.301% | Failed slope |

**Endurance remains open.** The same worker ran the approved build
twice with a fresh browser each time. Every run ended with one canvas,
two workers, 562 DOM nodes, 331 listeners and 13 of 14 WebGL contexts
released. The remaining context belonged to the flight. No page
errors or growth in live WebGL object counts appeared on return.

A separate diagnostic on an earlier build took forced snapshots
after three, eight and thirteen visits. Of 827,488 additional bytes
between the first and last snapshots, 732,376 were classified as
code. The number of closures stayed at 14,760. This suggests compilation
contributes to the trend. Forced collections change the workload and
cannot rule out a leak or replace the stock test.
