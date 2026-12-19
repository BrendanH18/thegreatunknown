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
- [The Skiff](ship/HANDOFF.md) picks up reflected planet light.
  Its jets respond to ambient pressure and the cockpit has its own
  illumination. A shadow map is reused while its inputs are unchanged.
- [The worlds](worlds/HANDOFF.md) add resolved craters, haze, storms,
  ring shadows and stellar convection. These procedural details are
  artistic. They do not define the altitude, gravity or contact surface.
- [Photograph](photo/HANDOFF.md) provides reversible framing,
  exposure, an option to hide the ship and a full-size PNG.
- The sky accounts for overlapping discs, atmospheric daylight and
  adaptation. A further 8,114 catalogued stars stream after launch
  into the existing draw. The HDR selector prefers half float and
  can trade unused alpha and precision for better antialiasing.

## Two performance comparisons

The [RTX 4090 trial](results/HARDWARE.md) used the earlier graphics
revision `f92ccd5c`. At 2560 × 1440 both builds sustained a median
16.67 ms between submitted frames. The update used 4× MSAA where
the original used 2×. This is one WebGL2 run per build. Uploads,
variable GPU timings and fixed order limit any speed comparison.

The [software results](results/software.json) compare `5b9eecbe`
with `772746ab`. Chromium 160.0.8195.19 ran WebGL2 on SwiftShader,
scale 1, on one Boat worker. Ten pairs per preset alternated which
build went first. See the [execution order](results/order.txt).
Values are medians of ten runs, with milliseconds except for fps.

| Observation | High original | High updated | Low original | Low updated |
| --- | ---: | ---: | ---: | ---: |
| Ready | 985.44 | 858.30 | 928.40 | 825.83 |
| Completed fps | 3.93 | 4.76 | 9.74 | 10.01 |
| Completion p50 | 250.60 | 206.96 | 299.69 | 283.91 |
| Completion p95 | 284.81 | 237.48 | 333.41 | 308.72 |
| First Moon quote | 209.97 | 209.23 | 293.48 | 272.82 |
| Repeat Moon quote | 0.60 | 0.52 | 0.58 | 0.74 |
| Burn plan | 9.28 | 10.87 | 6.74 | 7.52 |
| Space to completed full-thrust frame | 694.39 | 606.63 | 632.67 | 539.83 |

High at 960 × 600 improved throughput in nine pairs. Low at
390 × 844 improved in eight with a much smaller median gain. Both
burn-plan medians rose, as did the Low repeat quote. The thrust
measurement includes the HUD update interval, queued work and a
fence poll. It cannot isolate simulation response or display latency.
Software rendering here is useful for comparisons only.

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
  772746ab53b4df2471341689a748b31b4831b577 10 '' \
  5b9eecbee6cffcd2b6bdf605ea593a2de19c698c
```

## Release checks

The game built at `772746ab` passed formatting, lint, type checks,
asset and notice verification and 2,251 tests with one skip. The
release probe passed the byte checks in five browsers. Its software
WebKit opening took 8.27 s against the 6 s goal. Firefox and Edge
passed 24 device checks. Input interruption had 11 passes and one
skip. The editor passed eight checks. The release host, revisit,
Earth, sky and target probes passed.

Using the same installed dependencies and build on Boat, exercise
the four starts, the camera and the downloaded PNGs with these runs.

```sh
node tools/perf/flight50/still.mjs dist captures/gl gl low sandbox
node tools/perf/flight50/still.mjs dist captures/gpu gpu high sandbox
node tools/perf/flight50/still.mjs dist captures/webkit webkit low sandbox
```

All three completed. The stock Chrome ten-minute heap check still
exceeded its limits. Native Apple measurements require the owner’s
hosted self-test and remain open.
