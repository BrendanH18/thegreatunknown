# Ordinary flight and planning performance

Baseline `1d4c80302094dbb777f11f4a331d0afe69cdf2db`. Candidate
`c9b0e49254a99924245ca04e599e3af657da6a94`. Both are production builds
of the same game. The target was a 50× reduction in time for the same
work. The simulation tick, warp rates, precision, scene content, graphics
settings, tests for execution and device thresholds stay in place.

The local `artifacts/perf50/flight-performance.csv` contains 447 paired
measurements with the setting, order, unit and both values. A single
visit supplies several measurements. Each section gives its sample
size. A separate `artifacts/perf50/observatory.csv` contains 397 paired
timings, including the warmups of the short route and the individual
steps of the reversed comparison. Raw records, failed attempts and
screenshots remain in the ignored artifact directory.

For the complete route start with [playing the game](#playing-the-game).
For the main limitations see the [hardware comparison](#hardware-comparison),
[timer failure](#webgl2-follow-up) and [memory investigation](#memory-investigation).
The [production checks](#production-checks) list coverage and gaps.

## Playing the game

The 50× target was reached on repeated burn edits, cached route estimates
and two numerical forecasts. No whole-game 50× speedup was measured.
The time a pilot spends waiting depends strongly on the action and device.

### From opening the game to resuming flight

The pilot fires the engine, cuts thrust, visits the cockpit and returns,
opens and closes the system chart, pauses and resumes. The clock starts
at navigation and stops when the HUD shows 1× again. These are medians
of six pairs per setting, with both builds running on software graphics.
Each of the 60 starts and finishes was checked against the alternating
order in the log. The range is across individual pairs.

| Browser and preset | Original | Updated | Speedup | Range | Faster pairs |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chromium WebGL2 Low | 4.42 s | 2.87 s | 1.54× | 1.25–2.12× | 6/6 |
| Chromium WebGL2 High | 5.81 s | 2.14 s | 2.71× | 2.48–2.84× | 6/6 |
| Chromium WebGPU Low | 5.58 s | 4.36 s | 1.28× | 1.21–1.45× | 6/6 |
| Chromium WebGPU High | 5.49 s | 4.72 s | 1.16× | 1.07–1.43× | 6/6 |
| WebKit WebGL2 Low | 3.31 s | 3.31 s | 1.00× | 0.97–1.57× | 5/6 |

All 24 Chromium pairs improved. WebGL2 High measured 2.74× for pairs
where the original ran first and 2.69× with the order reversed. The
difference between WebKit medians was 2 ms. Including a screenshot
changes the result, especially with queued graphics work. For
example, WebGL2 High takes 12.10 → 3.02 s
through the screenshot, a ratio of 4.00×. The [route](#whole-flight-route)
includes automation, local delivery and browser polling.

### Once the ship is ready

The same 60 journeys captured when flight became active. Subtract
`activeMs` from `resumeMs` within each trip before taking medians.
In the CSV these rows are called “Open to active” and “Open to
resume” under “Whole route”. This removes startup while keeping
the engine, camera, chart and pause controls and their checks.

| Browser and preset | Original | Updated | Speedup | Faster pairs |
| --- | ---: | ---: | ---: | ---: |
| Chromium WebGL2 Low | 2,368 ms | 740 ms | 3.20× | 6/6 |
| Chromium WebGL2 High | 4,518 ms | 779 ms | 5.80× | 6/6 |
| Chromium WebGPU Low | 3,579 ms | 2,329 ms | 1.54× | 6/6 |
| Chromium WebGPU High | 4,000 ms | 3,192 ms | 1.25× | 6/6 |
| WebKit WebGL2 Low | 775 ms | 757 ms | 1.02× | 5/6 |

On WebGL2 High, a 50× reduction from the original 5,807 ms would
require finishing the entire route in 116 ms. The fastest updated
startup alone took 1,285 ms in this test. Once loaded, opening and
closing the system chart took 194 ms at the median, down from 1,624 ms.
There were also slower steps. The two camera changes on WebGL2 Low
took 228 ms, up from 211 ms. Pausing and resuming on WebGPU High
took 456 ms, up from 426 ms. Each step includes the time for the
browser driver to notice the change.

### Flight and planning in Chromium

Each cell gives the original and updated medians and their ratio.
The three pairs per setting used Chromium 160.0.8195.19 with software
WebGL2. Use the completion and ignition times for the slow-driver case.
The GPU timer and a physical screen measure different things.

| Action | High, 960 × 600 | Low, 390 × 844 |
| --- | ---: | ---: |
| Completed draws/s | 2.64 → 3.85 (1.46×) | 5.80 → 8.88 (1.53×) |
| Submission to observed completion | 9,735 → 253 ms (38.45×) | 4,503 → 333 ms (13.53×) |
| 95th percentile completion | 10,496 → 284 ms (37.02×) | 4,826 → 352 ms (13.71×) |
| Ignition to full-thrust draw | 9,264 → 717 ms (12.92×) | 3,634 → 747 ms (4.86×) |
| First Moon estimate | 665 → 216 ms (3.08×) | 564 → 287 ms (1.96×) |
| Return to same estimate | 448 → 0.695 ms (645×) | 563 → 0.690 ms (815×) |
| Apply a burn after flying | 332 → 5.32 ms (62.53×) | 356 → 9.60 ms (37.04×) |
| Nine edits, median per visit | 456 → 4.105 ms (111.09×) | 364 → 2.81 ms (129.51×) |

Reusing a Moon estimate requires a matching, current result in the same
dialog. It does not accelerate a new route by that factor. Edit timings
end at control enablement. They include synchronous work and exclude
the display's scanout. Three pairs give a small sample. The individual
run medians vary. The six paired speedups for successive edits range
from 82.54× to 185.37×. On Low the three first edits took 34.19, 9.60 and
6.72 ms on the candidate. The median flight-ready times for these
sessions rose from 1,192 to 1,260 ms on High and 2,090 to 2,210 ms
on Low. The separate release test takes eight cold pairs per browser.

### How long does a whole edit session take?

The [longer visit](#timing-a-full-visit-to-the-burn-editor) adds
field entry, scrolling, clicking or tapping, browser scheduling and
the checks after each update. It measures a fresh Chromium visit with
SwiftShader. The updated build finished sooner in all six pairs at
each setting.

| Time in the editor workflow | High | Low |
| --- | ---: | ---: |
| From initial forecast through nine changes | 21.50 → 1.49 s (14.46×) | 3.85 → 1.49 s (2.59×) |
| From navigation through nine changes | 24.31 → 3.57 s (6.82×) | 7.07 → 4.01 s (1.76×) |
| From navigation through final screenshot | 24.42 → 5.01 s (4.87×) | 7.16 → 4.39 s (1.63×) |

The screenshots show a forecast covering the 28 m/s burn at 20,000 s.
Execute is enabled. On these small viewports it can be below the
visible portion of the scrolling editor on either build. This test
ends before choosing to execute.

### Checking a second graphics driver

On the same worker, Chrome 151 with Mesa llvmpipe 25.2.8 completed
more draws on both presets. On Low, the median time to a completed
ignition frame rose 6.57 ms. The delay depends on both work and when
the browser reports completion.

| Action | High, 960 × 600 | Low, 390 × 844 |
| --- | ---: | ---: |
| Completed draws/s | 16.56 → 24.22 (1.46×) | 35.22 → 45.84 (1.30×) |
| Submission to observed completion | 179 → 124 ms | 84.8 → 64.6 ms |
| 95th percentile completion | 200 → 133 ms | 92.2 → 71.9 ms |
| Ignition to full-thrust draw | 307 → 230 ms | 170 → 177 ms |
| First Moon estimate | 555 → 209 ms | 448 → 163 ms |
| Return to the same estimate | 543 → 0.835 ms | 462 → 0.735 ms |
| Apply a burn after flying | 348 → 7.88 ms | 348 → 6.57 ms |

This supplemental run used 120 completed frames, three alternating
pairs per setting and copies of the [flight](../../../tools/perf/flight50/play.mjs)
and [report](../../../tools/perf/flight50/report.mjs) scripts. It used
the [endurance configuration](../../../tests/m8-endurance/playwright.config.ts)
with `LIBGL_ALWAYS_SOFTWARE=1` under Xvfb. An identity check stopped the
first attempt when the page reported Intel UHD 620. The repeat retained
the page string but required the browser's own `SystemInfo.getInfo`
renderer to match llvmpipe, as in the endurance test. No Intel hardware
result is claimed.

### Cold startup

The [release test](../../../tools/perf/release/browser.ts) measures from
navigation to flight readiness at 1280 × 800, with software graphics and
a fresh browser. Eight pairs per browser alternated the build run first.
All 80 launches passed delivery and finished within six seconds. The
updated medians were 6–14% shorter in this sample. Startup varied across
tests, including the slower launches in the smaller flight experiment.

| Browser | Graphics | Original | Updated | Speedup | Faster pairs |
| --- | --- | ---: | ---: | ---: | ---: |
| Chromium 160 | WebGPU | 1,256 ms | 1,120 ms | 1.12× | 7/8 |
| Chrome 151 | WebGL2 | 1,488 ms | 1,388 ms | 1.07× | 6/8 |
| WebKit 27.2 | WebGL2 | 1,670 ms | 1,535 ms | 1.09× | 5/8 |
| Firefox 162 | WebGL2 | 1,590 ms | 1,368 ms | 1.16× | 6/8 |
| Edge 159 | WebGL2 | 1,312 ms | 1,229 ms | 1.07× | 7/8 |

The median initial transfer grew by 8,405 bytes in each browser. The
largest was 3,522,630 bytes on Chrome and Edge. The first summary
script rejected all Chrome `ERR_ABORTED` notifications. The game’s
existing release test had already passed. Rechecking the same records
matched every notification (11 per build) to one completed Earth
decoder request with status 200 and the expected body and decoded sizes.
No runs were discarded.

## What changed

- The [physics solver](physics/HANDOFF.md) proves when the next arc
  cannot cross a boundary. It retains the original search for uncertain
  arcs. The [autopilot](autopilot/HANDOFF.md) rules out impossible
  departures before paying for a full transfer simulation.
- The frame solver starts the sum with the first signed vector.
  Adding a finite value to zero gives that value exactly. Later terms
  keep their original order and compensated summation. Validation still
  walks the whole ancestry, even for two identical frames.
- The paused flight computer reuses up to three successful transfers
  within the current dialog. It checks the request, ship, time, engine
  and burn plan. A first estimate still searches, using the frame budget
  plus one slice of available browser idle time.
- The [charts](charts/HANDOFF.md) reuse unchanged work. The editor fills
  its initial values as soon as the lazy import returns. An accepted edit
  can spend one 3 ms forecast slice during the input event. Longer
  projections continue on later frames. The pilot still has to execute
  the plan explicitly.
- [Stars](stars/HANDOFF.md) batch sparse cell reads. The [renderer](render/HANDOFF.md)
  submits fewer star and belt vertices and avoids shading hidden sky.
  [Terrain](terrain/HANDOFF.md) reuses stationary selections and skips
  invisible index ranges without changing the sampled surface.
- The globe and atmosphere use the original spherical grid. Conservative
  horizon and frustum bounds select the index ranges. Flight reserves
  empty textures for the optional atmosphere packet and keeps the compact
  globe through the first full-size draw so Three can reuse its programs.
  The extra peak texture storage was 425,984 bytes during promotion.
- Ordinary play bounds uncompleted draws using WebGL2 fences or WebGPU
  queue completion. Under sustained pressure the next draw uses the
  latest state. Input, fixed ticks, sound and HUD updates continue.
  See the [queue and editor contracts](../../../INTERFACES.md#flight-performance).
- When a late catalogue and the prepared cockpit exceed the mobile
  upload allowance, complete that hidden camera view with the staged
  tables before switching cameras. The player only sees the ready view.

## Integrated physics results

Five runs on `c9b0e492` on the same AMD EPYC Boat worker with Node 24.22.1.
Each forecast uses 60 warmups and 101 timed pairs, each flight 8 warmups
and 31 timed pairs. Each pair changes epoch and alternates order.
The times are medians of five run medians in microseconds. The ratios
are medians and ranges of the five within-run speedups.

| Work | Before (µs) | After (µs) | Speedup | Range |
| --- | ---: | ---: | ---: | ---: |
| Earth orbit | 1,271.20 | 18.55 | 68.51× | 53.80–71.80× |
| Moon selected | 1,434.77 | 56.06 | 25.60× | 20.05–27.31× |
| Lunar flyby | 4,659.20 | 275.94 | 16.93× | 16.12–17.81× |
| Lunar capture | 3,549.93 | 168.01 | 22.09× | 20.14–25.31× |
| Planned burn | 5,916.14 | 63.15 | 93.97× | 89.06–102.36× |
| 250 ticks at 1× | 8,204.72 | 6,666.97 | 1.23× | 1.22–1.29× |
| 250 ticks at 1,000× | 3,221.47 | 1,445.96 | 2.27× | 2.10–2.38× |
| 250 ticks at 100,000× | 12,818.60 | 1,465.91 | 8.54× | 8.48–8.84× |

Each invocation of [the CPU comparison](../../../tools/perf/physics50/compare.mjs)
checked the actual outputs against the original code. The boundary
checks in each run covered 156 forecasts and 312 advances with 14
surface and 44 atmosphere events. The [fixture and steps](physics/HANDOFF.md)
also explain where a general solver is necessary.

## Complete autopilot transfers

The initial isolated benchmark held the rest of the game constant.
Replacing all the original source modules exposed a slowdown on
`a21004c4`. Flying the whole Moon transfer took 2,150 ms against
1,625 ms for the baseline, even though quotes were quicker. The return
also slowed from 1,920 to 2,600 ms. The CPU trace showed a larger
share of time in compensated frame translations. The revised solver
reproduced the original components for 58,320 frame pairs. This included
deep paths, invalid components and cancellation across different scales.

Run the [integrated comparison](../../../tools/perf/autopilot50/compare.ts)
on a clean Boat checkout of the candidate with the baseline object present.

```sh
node tools/perf/autopilot50/compare.ts --full journey 7 moon mars venus moon/earth
```

This completes the game loop from asking for an estimate until the
pilot arrives in orbit. It drives 60 Hz ticks as fast as Node can run
them. It includes the trajectory, ship, fuel, controls and guidance.
It excludes browser input, graphics, audio and waiting for real time.
The simulated clock and attainable warp rates are unchanged.

| Route | Whole transfer, ms | Speedup | Estimate within the transfer, ms |
| --- | ---: | ---: | ---: |
| Earth to Moon | 1,608 → 1,348 | 1.19× | 155 → 87 |
| Earth to Mars | 3,375 → 2,480 | 1.36× | 63 → 31 |
| Earth to Venus | 2,627 → 2,011 | 1.31× | 98 → 48 |
| Moon to Earth | 1,870 → 1,628 | 1.15× | 33 → 24 |

One warmup on each side preceded seven alternating pairs per route.
All 28 improved. The quotes matched exactly. Arrival orbits as displayed,
burn counts and ticks agreed. In both lunar directions all measured
fuel, elapsed simulation time and orbit radii matched exactly. Planning
uses a wall-clock budget. Across both builds and all samples the largest
spread on either planetary route was 0.402 ms of simulated time,
0.012 m of apoapsis radius and less than 0.00000001 m/s of Δv used.

The [independent reviewer](../../../reviews/LOG.md) ran another 28 pairs,
all faster with median ratios from 1.16× to 1.38×. Replacing just the
frame routine with the old one restored the regression on seven out of
seven Moon transfers. A separate check of 3.2 million translations on
400,000 trees found no numerical difference.

## Hardware comparison

The first [RunPod comparison](../../../ops/RUNPOD.md#g012--opening-and-burn-comparison)
on `04c408be` caught missed draws on a fast GPU. Across the initial
burn, full-detail burn and cutoff, 13 of 122, six of 121 and three
of 95 browser intervals had no submission. The original had zero
misses in each stage. This prompted the change to queue recovery.

The [second comparison](../../../ops/RUNPOD.md#g013--flight-after-queue-and-frame-changes)
ran the original and `c9b0e492` on one RTX 4090 with driver 595.112.07,
Chromium 160.0.8195.19, WebGL2 and the High preset at 2560 × 1440.
The original ran first. Each profile was fresh. All checksums, backend,
activity, fuel, image and Observatory checks passed on Boat. The
[comparison](../../../tools/perf/flight50/hardware.mjs) uses two
different clocks. The GPU timer spans the rendering callback. Gaps
come from animation callbacks that actually issued rendering commands.
Neither measures the time at which light reaches the screen.

| Stage | Median GPU ms | 95th percentile GPU ms | Intervals with draws | Longest gap in ms |
| --- | ---: | ---: | ---: | ---: |
| First ignition | 0.67 → 2.10 | 5.45 → 4.10 | 125/125 → 125/125 | 266.65 → 199.99 |
| Full-detail burn | 1.05 → 2.11 | 1.12 → 2.26 | 125/125 → 124/124 | 16.67 → 16.67 |
| Final cutoff | 1.10 → 2.12 | 1.18 → 2.16 | 91/91 → 95/95 | 16.67 → 16.67 |

Both builds had median gaps of 16.665 ms in all three stages. The
initial burn averaged 53.19 → 54.35 intervals with work per second,
including stalls while Earth streamed. Coast, full detail and cutoff
held at 60 in both builds. Readiness took 2.044 → 2.069 s. In the
opening stage, 11/11 → 8/11 intervals had work. The update held off
three callbacks while the first visible draw finished. No later
stage missed a submission in this sample.

The hardware probe times key presses to the changed thrust readout.
The two ignitions took 85 → 87 ms and 98 → 82 ms. The two cutoffs
took 82 → 82 ms and 32 → 97 ms. Each is one event. For the different
test from Space through a completed draw, see the [software
measurements](#flight-and-planning-in-chromium), including the 95th
percentile completion delay.

Of 459 GPU timer attempts on each side, 458 and 457 returned usable
times respectively. None reported a disjoint clock. The full-detail
burn included 126 original and 125 updated readings. Median GPU
time more than doubled in that stage while draw rate held steady.
This is a single ordered pair and includes driver scheduling. It does
not establish a gain in hardware frame rate.

The lead verified deletion of both Pods. Together the two supervised
comparisons [cost $0.0652](../../../ops/RUNPOD.md#flight-performance--19-december-2026)
after settlement, including storage.

## Queue recovery

A simulated WebGL2 driver models a serial GPU and a separate fence
reporting delay. Compare draws in seconds 5 and 6 to the first two
seconds, with one 80 or 600 ms stall at the start of second 3. Flag
throughput below 85% of the initial rate. The two builds used the same
synthetic costs, 60 to 240 Hz refresh, 0.5 to 8 ms CPU and both zero
and three preparation draws.

- Across 35,200 simulations with 2 to 44 ms GPU work and 0 to 20 ms
  reporting delay, `b9b6b116` flagged 1,804 fixed and 1,185 variable
  cost cases. The current build flagged zero in both sets.
- A second sweep of 38,400 cases extended GPU work to 147 ms and
  reporting delay to 28 ms. Count only flags with at least 12 draws
  between 1 and 2 seconds. The new build still flagged 101 variable cost
  cases, down from 559. In the worst one, 25 draws over the first two
  seconds fell to 15 over the final two. No fixed cost case was flagged.
  These very slow drivers can trade throughput for fresher inputs.

This models submission opportunities. It cannot certify actual GPU
throughput. The elapsed time test prevents a fast monitor from mistaking
four missed callbacks in a few milliseconds for a prolonged stall.
In a simulation at 60 Hz, the 100 ms policy raised throughput from
12 to 14.5 draws/s at 70 ms of GPU work. Submission latency rose
from 75 to 202 ms relative to `b9b6b116`.

### WebGL2 follow-up

The 4090 timings led to a separate experiment on Boat. The experiment
moved the WebGL flush from each submitted fence to the first wait for
a full queue. A second build used the reviewed code unchanged. It was
important to keep a flush on the first wait since the queue can fill
before the driver has processed the fence. This experiment used the
[profile timer](../../../tools/perf/hardware/timing.mjs) on completed
flight draws. It was separate from both the hardware run and the
unmodified throughput test.

In Chrome with llvmpipe, the median rate on High was 21.39 → 21.38
completed draws/s (three pairs of 156 draws). On Low it was 43.81 →
38.67 (five pairs of 176 draws). Four of five individual Low pairs
favoured the delayed flush, but run-to-run variation was large. The
change gave no consistent benefit and was discarded.

With SwiftShader, one delayed-flush run stopped submitting. A rerun
with additional logging caught a graphics context loss on the reviewed
build too. In a separate twelve-run check at 390 × 844 the original
and the update each passed three of three without the injected GPU
timer. With it, three original runs and two updated runs passed. In
the remaining run Chromium replaced its GPU process, lost the flight
canvas and failed to restart within 44 seconds. This records a real
failure under instrumentation. It does not establish its cause. The
ordinary game never installs that external timer.

A further uninstrumented flight on `c9b0e492` ran for three minutes
on SwiftShader at 390 × 844, with three ignition and cutoff sequences
and three visits to the cockpit. Each returned to chase at 1× with
zero thrust. The GPU process stayed the same across eight checkpoints.
There was no page error, renderer crash or context loss. The short
instrumented failure remains a limit on profiling under SwiftShader.

## How to interpret the numbers

The main flight benchmark uses Linux Chromium and WebGL2 with ANGLE
SwiftShader on Boat.
High is 960 × 600 and Low is 390 × 844, both at scale 1. Low emulates
touch. These runs are useful for detecting a driver backlog. They cannot
predict frame rate on a particular phone.

Each pair uses fresh browser processes. The three pairs alternate which
build runs first. Each flight waits for Earth, the requested map tier
and the verified atmospheric detail. It warms eight submitted frames,
drains old work with a pixel read and times 60 more through completion.
Only actual final passes count. Time to notice a signalled GPU fence is
an upper bound on completion, including polling delay and queued work.
The observer adds the same fence to both builds.

For the Moon, choose it once, visit a refused Jupiter route and choose
the Moon again. Check for the same quote and enabled Engage button.
For a burn, wait for the initial forecast, enter T+20,000 s and 20 m/s
prograde and check the typed values. Require a complete one-burn forecast
and enabled Execute. A separate editing run enters 20 through 28 m/s in
order. These are trusted clicks or taps. Capture starts before the event
handler and ends at the first mutation checkpoint observing the enabled
button. The forecast text is checked afterward. This measures control
readiness. A physical screen can update later. Ignition starts at
trusted Space down and waits for a completed
draw with the HUD at 100% thrust. The probe checks fuel use and cutoff.

### Reproduce the paired browser checks

Use a finite Boat lease prepared as in [BOAT.md](../../../ops/BOAT.md).
Start in a clean disposable checkout containing this handoff, the
baseline and the candidate. The lockfile is unchanged.

```bash
set -eu
base=1d4c80302094dbb777f11f4a331d0afe69cdf2db
candidate=c9b0e49254a99924245ca04e599e3af657da6a94
test -z "$(git status --porcelain)"
work=$(mktemp -d)
git checkout --detach "$base"
sfw pnpm install --frozen-lockfile
pnpm run build
mv dist "$work/original"
git checkout --detach "$candidate"
pnpm run build
tools=tools/perf/flight50
for probe in play edits; do
  for i in 1 2 3; do
    order="before after"
    if [ "$i" = 2 ]; then order="after before"; fi
    for level in high low; do
      for side in $order; do
        dir=dist
        if [ "$side" = before ]; then dir="$work/original"; fi
        node "$tools/$probe.mjs" "$dir" "$work/$probe/$level-$i-$side" "$level"
      done
    done
  done
done
node "$tools/report.mjs" "$work/play" "$candidate" 3 "$work/edits"
```

### Timing a full visit to the burn editor

For an additional end-to-end comparison, keep the same two builds and
repeat the [edit sequence](../../../tools/perf/flight50/edits.mjs)
six times per setting, alternating the order of builds. Start a Node
monotonic timer before `page.goto`. Mark the start of editing when the
first forecast is ready, before the two field fills for the first burn.
Wait for the disabled Execute state after filling the inputs on each
iteration. Use the existing click observer. Confirm the time and velocity,
one covered burn and an enabled Execute control after each change.
Stop the timer after all nine checks. Confirm 28 m/s and save a full
viewport screenshot with Execute still enabled. Record
the time after the screenshot separately.

The wall times include automation, browser scheduling and each field
edit. The benchmark enters the values as soon as the UI allows. A
player's own thinking or typing pace would add time. The first setup
attempt stored both builds outside `dist` and the static preview plugin
stopped before navigation. The paired measurements use the directory
layout in the reproduction steps above.

### Whole flight route

Use [journey.mjs](journey.mjs) from this handoff, with both production
sites and the same dependency versions. It calls the existing
[flight controls](../../../tools/perf/flight-route.ts) in ordinary
play. After launch the pilot thrusts, verifies fuel consumption, cuts
the engine, switches to the cockpit and back, opens and closes the
system chart, pauses and resumes. The final check requires the same
canvas dimensions, renderer, 1× rate and zero throttle. The compact
size also uses a keyboard for this route. The separate burn timing test
uses taps.

Start the wall clock just before navigation. The primary time ends
when the runner sees the HUD return to 1×. A separate time includes
a subsequent screenshot. Both include browser automation and the local
server. The screenshot adds synchronization and encoding work. Neither
time measures a physical display. Browser text checks can wait most of
a second between polls. Use the totals, since the small checkpoints
are sensitive to polling. Run six pairs per configuration, original
first on odd pairs and candidate first on even ones.

```bash
mkdir "$work/route"
for i in 1 2 3 4 5 6; do
  order="before after"
  if [ $((i % 2)) = 0 ]; then order="after before"; fi
  for group in gl-low gl-high gpu-low gpu-high webkit-low; do
    for side in $order; do
      site=dist
      sha=$candidate
      if [ "$side" = before ]; then site="$work/original"; sha=$base; fi
      node tasks/ops/perf50/journey.mjs "$site" "$sha" \
        "${group%-*}" "${group#*-}" "$work/route/$group-$i-$side"
    done
  done
done
node tasks/ops/perf50/journey-report.mjs "$work/route" "$candidate" > "$work/summary.json"
```

### Startup regression caught in the phone checks

The 3.5-second catalogue delay in the paced phone test exposed a
startup failure on `d870691f`. At 390 × 844 and device scale 2, the
stock test failed. Three separate reproductions with a 3,500 ms delay
failed on this revision and three passed on the baseline. A late field
of 7,152 stars and cockpit data required 1,461,068 bytes, over Low's
1,048,576-byte allowance. The first attempt staged 901,120 bytes without
a draw. Switching cameras changed the star order. The next attempt also
staged textures without drawing. Startup correctly refused to claim
the sky was ready.

The trace charged the interrupted chase 870,840 bytes of ship geometry,
65,536 bytes of star order and 262,144 bytes for the 256 × 256 cloud
texture. The fix repeats the same coasting pose once after staging.
This put the cloud allocation in a 559,948-byte cockpit draw, leaving
936,376 bytes for chase. The paced test now requires a positive submitted star count
before the ready mark. Both the upload limit and the refusal remain intact.
Six checks on the final build at device scale 2 passed. WebGL2 covered
1.1, 3.5, 7.5 and another 3.5 seconds, with peak uploads of 950,272 bytes.
WebGPU covered 3.5 and 7.5 seconds, with peak uploads of 936,376 bytes.
The previously approved GPU package for `d870691f` was withdrawn before
launch.

### Earlier attempts

The initial `04c408be` run had one baseline Low planner timeout.
Both sides of the pair were repeated. In a later baseline run the new
input assertion caught `6020000` instead of `20000`. The editor could
insert its 60 s default while receiving a keystroke. A mutation observer
reproduced empty fields on three openings. The fix populated all six
openings on Chromium and WebKit before the next callback.

The first broad timing harness started its clock after the Apply handler.
The independent review caught this after the handler started doing real
forecast work. Exclude those timings. The final harness uses the same
capture listener for both builds and records no next-frame estimate.
It checks the initial forecast and submitted values. The report rejects
the earlier measurement format.

Cold delivery originally rejected mismatched release inventories. The
rerun kept each build with its own manifest. One corrupt-data trial
passed a flag where the fixture needed a filename. The rerun used a
same-size packet with a changed byte. One HTTPS revisit found a prior
output directory and passed on a fresh path. These attempts and the
intermediate builds remain separate from the final samples.

On `d870691f` all 30 full flight pairs improved, with median ratios from
1.06× to 2.82×. All five fixed flight images matched the original bytes,
as did the four lunar descent and climb captures. Eight alternating
cold-start pairs varied by browser, from 0.95× to 1.04×. One WebKit
input case lost its browser while creating a context. The full suite
then passed with the existing skip, as did three separate runs of the
affected case. The slow-catalogue failure above required a runtime fix.

On `a21004c4` the full Chromium flight route improved in all 24 pairs,
and the compact WebKit route in four of six. Repeat edits improved
82.95× on High and 105.35× on Low. First edits measured 43.53× and
51.40×. The next comparison repeated the same workloads on the final
revision after fixing the slower transfer. The sealed pair for
`a21004c4` was never launched.

## Production checks

The reviewed code is on `c9b0e492`. All runtime tests ran on finite
Boat leases. The separate hardware profile uses two offline bundles.

| Check | Result |
| --- | --- |
| Strict TypeScript, production build, ESLint and Prettier | Passed |
| Notices and verification of spacecraft, Earth and lens data | Passed |
| Vitest | 2,177 passed, two skipped, 224 files |
| Chromium and HTTP | 127 passed |
| Chrome | 121 passed |
| WebKit | 121 passed |
| Firefox and Edge device checks | 24 passed |
| Mouse and touch input | 11 passed, one skipped |
| Plan editor | Eight passed |
| Phone with normal, delayed and corrupt data | Three passed |
| Renderer, local HTTPS, revisit, sky submission | Passed |

With the game clock held, the five Earth images matched the original
PNG bytes. Chromium used WebGL2 and WebGPU at 960 × 600 on High and
390 × 844 on Low. WebKit used WebGL2 at 390 × 844 on Low. These checks
cover one camera and pose. On the final build, ordinary orbit and the
Earth return mission both opened with the detailed atmosphere at two
sizes. A corrupt packet selected the fallback on WebGL2 and WebGPU.
This last check ends at the ready screen before deorbit.

The [lunar replay](../../../tests/m8-terrain/capture.mjs) reached the
end of the route and drained at 2560 × 1440 on software WebGL2. The
four PNGs at records 0, 23, 206 and 400 matched the four original
digests exactly. The samples are tied to the terrain crossings. Their
record numbers can differ across runs. Frame readback blocks this
diagnostic, so it is evidence for imagery and clearance only.

The native coverage report still lacks the owner measurements for Mac,
integrated graphics, iPhone and iPad. These results do not close M8.
The earlier `a21004c4` also passed five live HUD checks, two contrast
checks and two telescope checks. Three HUD cases were skipped by design.

### Memory investigation

The stock [endurance control](../../../tests/m8-endurance/flight.pw.ts)
uses Chrome with Mesa llvmpipe. Each ten-minute run follows 90 seconds
of warmup. Compare the first and last pairs of minute minima and fit
the slope over all ten minutes. The unchanged limits are 2% endpoint
growth and 0.2% per minute. All four runs below failed both limits
with 600 timely samples on the same worker.

| Revision | Start mean | End mean | Growth | Slope per min |
| --- | ---: | ---: | ---: | ---: |
| 1d4c8030 | 15,372,446 B | 15,962,864 B | +3.841% | +0.575% |
| d870691f | 15,903,072 B | 16,310,494 B | +2.562% | +0.433% |
| a21004c4 | 15,992,320 B | 16,607,058 B | +3.844% | +0.547% |
| c9b0e492 | 15,949,250 B | 16,355,382 B | +2.546% | +0.436% |

Workers, canvases and live GL counts returned to their warm values.
Each run ended with 13 of 14 graphics contexts released and one live
ship. There were no page errors. Less growth in one run does not prove
that the build will stay within the memory limits on physical devices.

A separate diagnostic on the same software renderer took V8 snapshots
after forced collection at visits 3, 8 and 13 to the Observatory. It
then repeated the exercise with the burn editor, autopilot and system
chart. From visits 3 to 13 the non-native graph changed as follows.

| Build and activity | Total growth | Compiled code | Other |
| --- | ---: | ---: | ---: |
| Original Observatory | 1,363,116 B | 1,327,152 B | 35,964 B |
| d870691f Observatory | 1,256,888 B | 1,228,908 B | 27,980 B |
| Original planning | 755,612 B | 746,768 B | 8,844 B |
| d870691f planning | 772,728 B | 762,304 B | 10,424 B |

At every snapshot, one graphics context was reachable, two workers
were live and the page had 344 listeners. Node counts stayed constant
within each series. Compilation accounts for most of this diagnostic's
growth. The forced collections and different schedule prevent using
these snapshots to replace an endurance result.

### Continuous flight beyond ten minutes

A diagnostic kept the same game and browser open with one Observatory
visit per minute. The original and updated tests both stopped at
the 23rd measured visit, after 1,334 and 1,335 timely readings
respectively. The exact graphics count check failed when resources
fell. Neither run reported a page error or gained a worker, canvas
or live context. Both released 242,659,363 bytes of graphics resources
between the warm reading and that visit. Only complete ten-minute
windows were scored.

| Window | Original growth | Original slope/min | Updated growth | Updated slope/min |
| --- | ---: | ---: | ---: | ---: |
| Minutes 1–10 | +3.990% | +0.614% | +7.694% | +0.959% |
| Minutes 11–20 | +0.798% | +0.110% | −1.265% | −0.022% |

The second window met the two heap limits on both builds. The
variation across first windows means the lower ten-minute figure in
the standard run cannot establish a memory improvement.

For a complete half hour, a copy of the control collected 1,800 samples
and made 30 visits on the same page. It kept the three warm visits and
90-second warmup. Soft assertions on graphics counts and heap trends
recorded each failure and let the flight continue. The test logged
`earthDetail`, `retainedDetails`, `evictions` and graphics bytes at
each return to flight. The unchanged
[trend function](../../../tests/m8-endurance/heap.ts) scored each
consecutive 600 samples after subtracting the window start time.
The checked-in endurance suite and acceptance limits are unchanged.

| Window, original ran first | Original growth | Original slope/min | Updated growth | Updated slope/min |
| --- | ---: | ---: | ---: | ---: |
| Minutes 1–10 | +4.344% | +0.733% | +1.520% | +0.340% |
| Minutes 11–20 | +0.252% | +0.058% | +1.866% | +0.271% |
| Minutes 21–30 | +0.085% | −0.004% | −5.378% | −0.561% |

Both tests failed. The original exceeded the heap limits in the first
window. The update exceeded the slope limit in the first two windows.
Both had one canvas, two workers, 33 retired contexts out of 34 opened,
1,800 timely samples and zero page errors. The final window on each
side included a large change in the scene.

At the 23rd measured return on both builds, the detailed Earth left
the resident set. Its detail changed from full to none, the retained
count fell from one to zero, and the eviction count rose from zero
to one. The original dropped from 314,663,546 to 72,004,183 graphics
bytes. The update dropped from 314,270,146 to 71,610,783. The
[viewport](../../../src/render/viewport.ts) can release a hidden
planet after five seconds on High. Both later showed a compact Earth
at the 26th return. This explains why the fixed graphics counts no
longer matched. The final ten minutes cannot establish a steady heap.

### How long did the Observatory visits take?

The [driver](../../../tests/m8-endurance/control.ts) repeats the survey,
switches to the cockpit and back, opens the Observatory, views the black
hole and Sun, returns to flight and checks the telemetry. For the
spaced visits, each measurement starts at the scheduled time 12 seconds
into that minute and ends at the logged return. It includes any delay
starting the automated controls, polling the UI and collecting counters.
It does not isolate the Observatory renderer. The three warm visits
are excluded from these medians.

| Original ran first | Original | Updated | First ten on original | First ten on update |
| --- | ---: | ---: | ---: | ---: |
| Stock control, 10 visits | 1,452.5 ms | 1,350 ms | 1,452.5 ms | 1,350 ms |
| Stopped at 23 visits | 1,533 ms | 1,817 ms | 1,487.5 ms | 1,773.5 ms |
| Completed 30 visits | 1,712.5 ms | 2,083.5 ms | 1,631 ms | 1,753.5 ms |

In the 30-minute comparison the cumulative clock time dropped by
the simulation was 8.733 s on the original and 14.800 s on the update
at the last recorded visit. The slowest return took 4,163 ms on the
original and 4,638 ms on the update. These figures include the
automatic checks after focus returned to the ship.

The shorter check used eight pairs with alternating order on one Boat
worker. Each flight started a new Chrome 151 process at 1280 × 800 on Mesa
llvmpipe, High. After the same flight setup, the same driver made eight
visits back to back. Time from the survey key to the final canvas check
includes the HUD checks. The driver verified the revision and graphics
backend. On all 128 returns the flight had focus, a 1× rate, chase view,
the original viewport, one canvas, two workers, zero open dialogs and
one remaining context.

| Back-to-back visits | Original | Updated | Speedup | Faster pairs |
| --- | ---: | ---: | ---: | ---: |
| First visit | 2,137 ms | 1,802 ms | 1.19× | 8/8 |
| Median visit after three warmups | 1,497 ms | 1,391 ms | 1.08× | 8/8 |
| Sum of the five measured visits | 7,571 ms | 6,873 ms | 1.10× | 8/8 |

The median of the five times in each process improved 1.08× when
the original ran first and 1.07× when the update ran first. These
quick visits start near the opening orbit. They cannot represent a
half hour in flight.

### Reversing the 30-minute comparison

The update ran first on the same worker as the shorter checks. Each
side used a fresh Chrome 151 process under the original conditions.
The driver recorded monotonic times before the existing mouse clicks
and after the existing UI checks. It added no calls to the page.
Both flights collected 1,800 timely samples and came back from all
33 visits with two workers, one canvas, one live context, zero dialogs
and no page errors. The graphics counts again changed on visit 23 of 30,
with the same Earth release and subsequent return of the compact globe.
Both tests failed the counts and the first ten-minute heap check.

| Window, updated ran first | Original growth | Original slope/min | Updated growth | Updated slope/min |
| --- | ---: | ---: | ---: | ---: |
| Minutes 1–10 | +4.015% | +0.531% | +1.927% | +0.348% |
| Minutes 11–20 | +0.558% | +0.035% | +0.039% | −0.047% |
| Minutes 21–30 | −0.604% | −0.101% | −0.624% | −0.096% |

| Median across 30 visits | Original | Updated |
| --- | ---: | ---: |
| Survey, cockpit, chase | 387 ms | 353 ms |
| Flights to the Observatory button | 12 ms | 13 ms |
| Open the black hole | 698 ms | 718 ms |
| Select the Sun | 196 ms | 197 ms |
| Close to restored flight focus | 82 ms | 90 ms |
| Check and hide telemetry | 83 ms | 75 ms |
| Observatory button to restored flight focus | 1,000 ms | 1,004 ms |
| Scheduled start through logged return | 1,507 ms | 1,494 ms |

The last two rows overlap the earlier steps. Each row has its own
median. The updated route finished sooner in 16 of the 30 corresponding
minutes. The flight clock had dropped 1.833 s on the original and
1.883 s on the update at the last recorded visit. The slower result
in the first pair did not repeat. Worker and run order changed together,
so these runs cannot establish which caused the variation. There is
no consistent speedup on the long Observatory route.
