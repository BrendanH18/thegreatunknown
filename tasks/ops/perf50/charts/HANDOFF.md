# Paused System and Orbit charts

Compared the chart changes alone with `1d4c80302094dbb777f11f4a331d0afe69cdf2db`
on Boat `bx_qbfgcjsw`. The release and development probes used the existing
locked dependencies. All browser evidence is Linux software rendering.
Boat verified the final snapshot and completed the exact stop at
07:03:02 UTC on 19 December 2026.

## What changed

- System checks the ship and every parent-relative position, including Z,
  at its usual 100 ms deadline. It reuses unchanged paused positions, ranges,
  hit boxes, labels and pixels. Navigation and preset requests still force an
  update. A new target bypasses the deadline.
- Orbit keeps one owned copy of the paused path and the last plotted track.
  It compares sample times, frames, positions and velocities by value. A
  changed plan, displayed leg, zoom, cursor, closest marker, body, palette
  or autopilot ownership redraws the plot. The editor still assesses the
  forecast, processes Moon requests, follows the selected burn and publishes
  lesson state. Unchanged controls avoid redundant DOM writes.
- Both charts recheck CSS and backing dimensions and effective pixel ratio,
  invalidate on font load completion or failure and canvas context loss or
  restoration, and release the event handlers when the HUD closes the panel.
  Neither reuses a live chart across moving flight samples.

The trade-off is a bounded copy of one forecast while Orbit is open, up
to 2,048 points in this predictor, and an extra comparison pass at each
scheduled update. The two lazy panels share a new 0.65 kB module
(0.35 kB compressed in Vite). Dynamic views still pay drawing costs. No timing,
prediction, physics, replay, renderer or quality policy changed.

## Reproduction

Use the same script on both builds. In the baseline checkout copy only
`tools/perf/charts50/measure.mjs` from this change before running the probe.
On a prepared Boat with the pinned dependencies and browsers, run

```sh
pnpm run build
node tools/perf/charts50/measure.mjs /tmp/captures
```

The probe opens ordinary flight, presses N, selects Moon after recording
System, returns to flight, presses M and adds a 10 m/s prograde burn at
T+60 s. It waits for Execute to be enabled before measuring Orbit. The
desktop uses 1280 × 800 at DPR 1 with the default High preference. The
emulated touch phone uses 390 × 844 at DPR 2 and the game's compact Low
setting. Both use Chromium WebGL2 and the standard palette. The first
desktop chart waits 60 s for background Earth work. Other views settle
for 2 s. Chromium reports CPU across its processes, including software
graphics, and renderer main-thread task time via CDP. The probe counts
chart clears without changing any draw or simulation callback.

## Paused production results

Each figure is the median of three consecutive eight-second windows in the
same view. Lower CPU consumption leaves headroom during a pause. These
measurements do not imply an increase in flight frame rate or a faster
forecast calculation.

| Panel | Chart paints | Browser CPU ms | Main thread ms | Browser CPU ratio |
| --- | ---: | ---: | ---: | ---: |
| Desktop System | 73 → 0 | 560 → 130 | 186.2 → 49.8 | 4.31× |
| Desktop Orbit | 38 → 0 | 410 → 180 | 146.6 → 71.7 | 2.28× |
| Phone System | 73 → 0 | 540 → 300 | 256.4 → 129.8 | 1.80× |
| Phone Orbit | 38 → 0 | 440 → 240 | 192.6 → 110.6 | 1.83× |

Across all twelve paired windows, browser CPU fell from 5,640 to 2,490 ms
(2.27×) over approximately 96 s per build. The raw desktop results are in
`evidence/repeat-{before,after}.jsonl` and the phone results in
`evidence/phone-{before,after}.jsonl`.

Desktop measured candidate then baseline. On phone the first baseline run
timed out with Add burn disabled after the System windows. The probe had
allowed input before the first HUD publication. Both phone builds were
repeated from a new browser with the probe waiting for the initial T+60
field, baseline first. Only the phone profile ran on that retry. The desktop
measurements preceded that wait. The incomplete phone attempt is retained in
`evidence/repeat-before.jsonl`.

The single-window rehearsal showed considerable variability. Browser CPU
fell in all four views, but desktop System main-thread time rose from
112.2 to 122.6 ms, and scripting time rose in three views. In an earlier
two-second warm-up experiment, desktop Earth work dominated the charts,
using 18–27 CPU seconds per eight seconds of wall time. That early Orbit
candidate also lacked the final control-write guards. Those trials are
kept separately. Low sample counts and the software GPU limit comparisons.

## Correctness

Production build including the three type checks, scoped ESLint and Prettier
passed. Vitest passed 77 tests in 11 files. All 18 Playwright checks passed
on Chromium, Chrome and WebKit with two workers. Use

```sh
pnpm exec vitest run src/ui tests/m6-lunar-plan tools/orbit-review
pnpm exec playwright test 'tests/e2e/(chart-reuse|flight|orbit-colour|transfers|warm)\.spec\.ts' --grep 'paused charts|real orbit|burn editor|edits a real projection|initial coast' --workers=2
```

The new test exercises both panels with real HUD input and forecasts in
the development fixture. Its font completion and 2D restoration events
are synthetic. It covers panning, the Ship preset, Moon course, Fill draft,
Add burn and resizing. The production tests exercise real control changes,
both palettes, guidance, graphics recovery and the paused 3D background.

The three-burn probe in `evidence/drag.mjs` used the existing
`tools/orbit-review/probe.mjs` checks for desktop and phone, opening
Maps by button on both sizes. Chromium and WebKit passed close-up,
drag, draft reset, follow to the Moon leg, zoom out and updating burn 3.
The drag left the committed T+60 unchanged. The Chromium phone used a
touch sequence. The other three used a pointer.

The separate controlled comparison used the existing Orbit review fixture,
the same paused session with one burn, and a development server that loaded
the four original UI modules from the baseline for the control. All 26 RGBA
hashes matched, including a 1.5× DPR change, palette, resize, pan, wheel,
ship and primary motion, target selection, rename, cursor, changed sample
position and velocity, closest approach and autopilot labels. It also checked
the distance after a Z change and the throttle and message after a control
change. The first probe accidentally deleted the browser's own DPR property
and failed before comparison. Restoring its descriptor fixed the harness.
From the repository root use `node --input-type=module < /path/to/compare.mjs`
with the ignored `evidence/compare.mjs` on the isolated candidate.

After 10 warm-up updates, 101 calls per panel with the same paused input
and deadlines 250 ms apart took a median 90 → 5 µs for System and 260 → 30 µs
for Orbit. The 95th percentiles were 130 → 15 and 340 → 50 µs respectively.
These are isolated synchronous UI submissions. The shortest median is near
the timer's resolution. The test excludes deferred rasterisation and flight.

The ignored evidence directory is `artifacts/perf50/charts/`. The four PNGs
at its root show the candidate's production charts. The phone editor scrolls
to its lower fields, as before. Both sizes show separate Ship and Earth
labels and readable burn and closest-approach markers.
