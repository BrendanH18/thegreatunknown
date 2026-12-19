# How much faster is the game?

**The whole game did not reach 50×.** With 10 ms polling, median time
from opening the game to resuming flight improved by 1.51–5.18×
against the original and 1.22–2.95× against the previous pass.
The existing automation measured 1.74–3.95× and 1.46–2.27×,
respectively. The biggest difference was how quickly controls took
effect on a slow renderer. Sustained WebGL2 rendering improved
1.46–1.65× against the original and changed little this round.

We compared three production versions on Boat's software graphics.
Every build used the same frozen dependencies. All runs kept the
requested settings, scale 1, unmodified game controls, fixed 60 Hz
simulation, normal time warp and the same device criteria.

| Build | Git revision |
| --- | --- |
| Original | `1d4c80302094dbb777f11f4a331d0afe69cdf2db` |
| Previous | `c9b0e49254a99924245ca04e599e3af657da6a94` |
| Current | `2af85fddb4fa802ba2f6ff253b0f62e7f8bee490` |

## Opening the game and flying

Each cold browser loaded a local production site, fired the engine,
verified fuel use, cut thrust, entered the cockpit, returned to chase,
opened the system chart, clicked back to flight, paused and resumed.

### Checking controls every 10 ms

The [second driver](pilot.mjs) requests checks at 10 ms intervals.
It also records the game's own `flight-ready` mark independently of
the automation clock. A busy page can delay the checks. Returning
from the chart uses a mouse click at the centre of the header button.
This series ran on a different worker, with three rotated blocks per
setting and 45 launches. The totals include automation. They end at
the 1× instrument reading after resume, before waiting for a new image.

| Browser and preset | Original | Previous | Current | Current range | vs original | vs previous |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chromium WebGL2 High | 10.647 s | 3.498 s | 2.055 s | 1.770–3.367 s | 5.18× | 1.70× |
| Chromium WebGL2 Low | 5.384 s | 3.721 s | 1.997 s | 1.345–3.538 s | 2.70× | 1.86× |
| Chromium WebGPU High | 7.421 s | 6.045 s | 2.052 s | 1.512–2.687 s | 3.62× | 2.95× |
| Chromium WebGPU Low | 7.614 s | 5.101 s | 1.759 s | 1.534–2.109 s | 4.33× | 2.90× |
| WebKit WebGL2 Low | 6.533 s | 5.263 s | 4.313 s | 2.245–5.958 s | 1.51× | 1.22× |

The current build finished first in 14 of 15 blocks and ahead of the
original in all 15. In one WebKit block the previous build finished
in 5.263 s against the current 5.958 s. WebKit's median interval
from observed readiness to resume was also longer, 1.142 s against
1.040 s. WebGL2 High's median in-page readiness time fell from 2.179 s
originally and 2.582 s previously to 1.512 s. Even this startup step
alone exceeds a 50× budget for the complete original route of 213 ms.
See the [pilot measurements](results/pilot.csv) and
[order](results/pilot-order.csv). Keep the two driver series separate.
Their absolute times differ substantially. The change in polling,
interaction and worker means the difference cannot be attributed to
one factor.

### Existing automation

The [existing control route](../perf50/journey.mjs) ends when the
instruments show 1×. It includes browser automation and polling.
The screenshot is taken afterwards. These are automation wall times.
Playwright can wait about half a second between checks for readiness
or a label. The same backoff applies to the chart. A late observation
can also shift work from the action interval into startup. Treat small
differences as uncertain. All original-to-current route differences
in the table exceed one second.

These are medians of six fresh launches per version and setting,
90 launches in total. All six permutations of the three builds ran
once per setting. The current build finished ahead of each earlier
build in all 30 comparisons. Ratios use the unrounded medians.
See the [individual timings](results/ordinary.csv) and
[order, worker, version and exclusions](results/ordinary-order.csv).

| Browser and preset | Original | Previous | Current | vs original | vs previous |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chromium WebGL2 High | 5.757 s | 2.120 s | 1.456 s | 3.95× | 1.46× |
| Chromium WebGL2 Low | 4.714 s | 2.768 s | 1.394 s | 3.38× | 1.99× |
| Chromium WebGPU High | 5.431 s | 4.040 s | 2.234 s | 2.43× | 1.81× |
| Chromium WebGPU Low | 4.793 s | 3.771 s | 1.658 s | 2.89× | 2.27× |
| WebKit WebGL2 Low | 3.099 s | 3.151 s | 1.783 s | 1.74× | 1.77× |

The High viewport was 960 × 600. Low used 390 × 844. Chromium ran
SwiftShader. Linux WebKit is a separate browser and is not a Safari
device result. The 50× target on WebGL2 High would require finishing
the entire trip in 115 ms. Reaching active flight alone took 1,023 ms
on the updated build. Subtracting activation within each run, the
remaining actions took 382 ms, down from 4,383 ms originally and
804 ms previously. Those control times exclude the wait for pixels.

## Waiting for the graphics

The [draw test](route.mjs) repeats the route and waits for six
separate graphics completions, on ignition, cutoff, both camera
changes, pause and resume. Each observation requires the corresponding
trusted key event, matching instruments and a subsequent draw. Chart
entry and exit still use the actual dialog and return button.
WebGL2 uses a fence after the canvas triangle. WebGPU uses completion
of the queue submission following canvas texture acquisition. Browser
dispatch delays count. These are observations of submitted work.
Neither the scanout nor the content of individual pixels is timed.
The key intervals start in the page's input handler, so time queued
before dispatch is excluded. A quicker HUD update also lets an earlier
draw qualify. The complete automation times include navigation, chart
interaction and Playwright waits, with the same polling caveat above.

| Browser and preset | Original | Previous | Current | Current range | vs original |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chromium WebGL2 High | 68.614 s | 9.232 s | 7.971 s | 7.962–7.989 s | 8.61× |
| Chromium WebGL2 Low | 40.420 s | 7.662 s | 5.714 s | 5.572–5.954 s | 7.07× |
| Chromium WebGPU High | 16.571 s | 11.408 s | 9.271 s | 8.978–9.315 s | 1.79× |
| Chromium WebGPU Low | 12.460 s | 8.026 s | 5.364 s | 4.961–5.732 s | 2.32× |
| WebKit WebGL2 Low | 4.569 s | 4.450 s | 3.079 s | 2.858–3.738 s | 1.48× |

These are medians of three runs per build per setting. The original
WebGL2 High route can queue multiple seconds of obsolete frames. On
that setting cutoff took 12.57 seconds to reach a completed draw
originally and 0.85 seconds now.

WebGL2 High finished the full route faster than the previous build
in all three blocks. **Resume was slower by median**, rising from
352 ms (349–727) to 675 ms (666–703). The new build won one of three
resume comparisons. Cockpit entry was slower in all three blocks,
with medians of 512 and 544 ms. Three runs cannot explain the cause.
WebGL2 Low return to chase rose from 349 to 368 ms. WebKit pause
rose from 79 to 86 ms. WebKit ignition was 94 ms against 92 ms
previously and 112 ms originally.
See [every measurement](results/timed.csv) and [run order](results/timed-order.csv).

### Sustained rendering in full detail

The [WebGL2 test](../../../tools/perf/flight50/play.mjs) waits for
the requested Earth maps and baked optics. It verifies the requested
viewport and software renderer and uses graphics fences to include
the drain time of 60 completed draws. These are **unpaired** medians
of three measurements on one worker for each setting. After the
display correction, two High samples were replaced at the end of the
series. The corrected game was built while this worker was still
measuring earlier code. Its build finished at 16:20:55 UTC, ten
seconds into the previous build's second High run. That sample
remains in the table. Order and host noise preclude a claim about
small differences.

| Setting | Original draws/s | Previous draws/s | Current draws/s | vs original |
| --- | ---: | ---: | ---: | ---: |
| High | 1.74 (1.59–1.85) | 2.77 (2.57–2.78) | 2.87 (2.72–2.94) | 1.65× |
| Low | 4.41 (4.27–4.46) | 6.40 (6.09–6.54) | 6.42 (5.93–6.84) | 1.46× |

WebGL2 High median submission-to-observed-completion delay fell
from 14.55 s to 350 ms. This upper bound includes waiting for earlier
draws. It is distinct from the cost of drawing one frame. Compared
with the previous release, Low p95 completion worsened from 184 to
201 ms, the first Moon estimate from 284 to 333 ms, and the burn
plan from 5.9 to 8.0 ms. The original plan took 501 ms. Returning
to a cached Moon estimate remained under one millisecond by median
on both recent versions. See [raw timings including all planning
actions](results/played.csv) and [run order](results/played-order.csv).

## Sustained flight

The [burn test](hold.mjs) samples the existing diagnostic counters
from the first observed 100% reading through at least 12 seconds of
continuous thrust at 1×. It verifies fuel consumption, drawing,
trusted events and cutoff. Diagnostic publication is periodic, so
elapsed intervals differ slightly. The relevant measurements are
fixed steps per second of wall time and dropped simulation seconds.
Instrumentation here includes the debug overlay.

Values are medians of three runs. Each cell lists original, previous
and current in that order. The approximately 250 ms telemetry interval
and the exact tick boundaries can produce estimates slightly over 60.

| Browser and preset | Simulation ticks/s | Seconds dropped | Draws submitted/s |
| --- | --- | --- | --- |
| Chromium WebGL2 High | 19.23 / 60.06 / 59.94 | 8.82 / 0 / 0 | 3.72 / 3.10 / 3.26 |
| Chromium WebGL2 Low | 28.11 / 60.03 / 60.01 | 7.03 / 0 / 0 | 5.32 / 5.95 / 6.33 |
| Chromium WebGPU High | 21.27 / 31.63 / 60.04 | 7.82 / 5.82 / 0 | 2.66 / 4.08 / 3.76 |
| Chromium WebGPU Low | 34.81 / 55.94 / 60.01 | 5.15 / 0.83 / 0 | 4.35 / 7.11 / 6.86 |
| WebKit WebGL2 Low | 60.10 / 60.13 / 60.04 | 0 / 0 / 0 | 26.08 / 33.76 / 36.34 |

No time was dropped inside the measured interval of any of the 15
updated burns. WebGPU High submitted fewer frames than the previous
build in all three runs while the clock advanced normally. It used
a median of 571 interim updates per burn. WebGPU Low also fell from
7.11 to 6.86 draws submitted per second, improving in only one of
three runs. Submissions do not certify
completion. WebGL2 High also submitted fewer frames than the original
in this window. The separate full-detail test above includes the cost
of draining outstanding work. See the [burn counters](results/holds.csv)
and [run order](results/holds-order.csv).

## What changed

- [Startup](startup/HANDOFF.md) overlaps the initial map request with
  graphics preparation and yields between capped upload slices. It
  removes a fixed delay when data is already available. The worker
  still owns one decode at a time.
- [Graphics](gpu/HANDOFF.md) shades a small region for the unseen
  cockpit warmup. It then draws the full chase view before adoption.
  The resolved colour survives without storing unused multisample data.
  A slow opening keeps one pending frame until the driver catches up.
- [Earth](earth/HANDOFF.md) skips lookups with zero contribution. The
  isolated 22-sample desktop test measured the globe at 141.69 → 135.78
  ms and the atmosphere at 11.74 → 13.14 ms. All draws together measured
  254.38 → 254.35 ms. No consistent overall gain from this shader change
  was established. Fallback and Low tests favoured the conditional paths.
- [Simulation](sim/HANDOFF.md) avoids redundant solves at identical
  epochs and checks whether a full numerical step is safely clear of
  boundaries. Four CPU transfers ran 1.39–1.56× faster than the previous
  version. One live comparison differed by one planner tick and 5.66 mm.
  Replaying the recorded planning times matched all 195,186 ticks.
- [Instruments](hud/HANDOFF.md) publish camera changes and ignition
  transitions immediately, and reuse text nodes for readings. The
  isolated median key-to-HUD time fell from 64.04 to 7.82 ms.
- [Observatory](observatory/HANDOFF.md) keeps one bounded station sample
  for the flight. Fresh admission checks and graphics teardown run
  every visit. Repeating the Observatory visit was 1.59× faster than
  before this round on software WebGL2. The retained sample cost about
  2.54 MiB in a Node test.

The six isolated investigations used patches over `c9b0e492`.
Their production pages may still report that version. The integrated
measurements above require the matching committed build identifiers.
Individual ratios cannot be multiplied to obtain a game speedup.

## Safety, quality and outstanding checks

On `2af85fdd`, the build, all three TypeScript projects, lint and
format checks passed. Vite retained its chunk-size warning. Vitest
reported 2,206 passed and two skipped. All 372 standard browser tests
passed across HTTP, Chromium, Chrome and WebKit. The three touch phone
scenarios and the two destination journeys passed. The five-browser
delivery harness also passed, including the Chrome missing-map retry.
The Chrome trace again reported an aborted late lights request after
the decoder had received the full response.

The original timing experiment kept moving indefinitely if a visible
page stopped receiving animation frames. After [review](../../../reviews/LOG.md)
the clock stops interim updates when the last frame reaches one second
old. It applies the usual eight-step catch-up on recovery. This limit
also applies at warp. A driver that continues sending callbacks without
displaying the result still relies on the existing context-loss path.
During the [15-second hang test](hang.mjs), fuel dropped by 53 kg,
then stayed at 17,944 kg between the 1.5 and 15 second readings. The
pilot released thrust and recovered normally. The game reported 14.183
seconds dropped. All pre-limit integration runs remain separate.

The stamped desktop and phone comparison used `c9b0e492` and `2af85fdd`.
Ten sets of HUD readings, ten masks, eight full flight screenshots and all
twelve Observatory screenshots matched exactly. Two High coast pixels
and one Low coast pixel differed by one 8-bit level. The
[desktop burn](../../../docs/evidence/flight-performance/desktop-burn.png)
and [emulated phone cockpit](../../../docs/evidence/flight-performance/phone-cockpit.png)
show the updated build. Both matched the earlier capture byte for byte.
The full set and probe sources are under `artifacts/whole/stamped` in the
lead checkout.

### Memory check failed

The stock Chrome endurance control ran on Linux Mesa llvmpipe at
1280 × 800 with 90 seconds of warmup, then one Observatory trip per
minute. All 600 readings were present and timely. The first and last
two minute minima are averaged, and the trend fits all ten minute minima.
The limits remain 2% growth and 0.2% per minute.

| Version | Initial mean | Final mean | Growth | Trend per minute |
| --- | ---: | ---: | ---: | ---: |
| Initial integration 15aaad06 | 17,540,734 B | 18,173,468 B | 3.607% | 0.488% |
| Corrected 2af85fdd | 17,560,168 B | 17,973,226 B | 2.352% | 0.367% |

The current build closed 13 of 14 contexts. Both runs ended with one
canvas, two workers, matching live GL counts, 1× and zero page errors.
The [earlier versions also failed](../perf50/HANDOFF.md#memory-investigation).
Their prior snapshots showed substantial growth in compiled code. These
new runs do not isolate a cause or establish a memory improvement.

No new paid GPU run took place. Prior RTX 4090 measurements belong
to earlier builds. Physical Apple performance, the native memory
threshold and the rest of the M8 release checklist are still open.

## Reproduction

For each revision build a separate production directory on a finite Boat
worker with the project's pinned dependencies. Use `pnpm run build` in
a clean checkout. Throughout this comparison all workers used copies of
the existing pinned dependency tree. Start in the current checkout with
`site` pointing at the build to test, `sha` its full 40-character revision,
`engine` one of `gl`, `gpu`, `webkit`, and `preset` either `high` or `low`.
Use a separate output root per test. A new browser is launched every time.
Use separate workers for the test series and finish all three builds
before starting measurements to avoid the overlap described above.

```sh
node tasks/ops/perf50/journey.mjs "$site" "$sha" "$engine" "$preset" "$ordinary"
node tasks/ops/whole-game/pilot.mjs "$site" "$sha" "$engine" "$preset" "$pilot"
node tasks/ops/whole-game/route.mjs "$site" "$sha" "$engine" "$preset" "$timed.json"
node tasks/ops/whole-game/hold.mjs "$site" "$sha" "$engine" "$preset" "$hold.json"
node tools/perf/flight50/play.mjs "$site" "$glOutput" "$preset" 60
node tasks/ops/whole-game/hang.mjs dist "$(git rev-parse HEAD)"
LIBGL_ALWAYS_SOFTWARE=1 ENDURANCE=control xvfb-run -a node_modules/.bin/playwright test -c tests/m8-endurance/playwright.config.ts --workers=1
```

The [summary script](summary.mjs) reads a directory of results and
their chronological logs. It matches each file with a start and finish,
checks revision, browser, viewport, ordered steps and counters, and
verifies that all three builds ran together in a different order on each
repetition except for the unpaired full-detail test. It recomputes frame
rates and delay percentiles, and checks clock accounting within one
diagnostic sampling gap. This example uses the extracted ordinary
archive as the working directory and the repository in `repo`.

```sh
node "$repo/tasks/ops/whole-game/summary.mjs" ordinary wgame/ordinary \
  2af85fddb4fa802ba2f6ff253b0f62e7f8bee490 bx_ut2g3vey ordinary-order.csv \
  w-bases.log w-pairs.log w-compare.log w-confirmed.log w-six.log > ordinary.csv
```

All timestamps are UTC on December 19. The CSV source numbers are
suffixes in the order logs. The counters for each version started
independently. For example, original 7 and previous 7 shared a block
with current 4. The ordinary data use original and previous 7–12 with
current 4–9. The pilot uses 1–3 for all three builds. The draw test
uses 4–6 with 1–3, except WebGL2 High,
which uses 5–7 with 2–4. Full detail uses 1–3 except for current High
3–5. The burn tests use 4–6 for all builds. The logs mark every
excluded run. Baseline-only trials, results from before the display
correction, and the partial block containing the old High runtime are
excluded. No complete corrected block was omitted for a slow result.
The raw records, including preliminary trials, are in the lead
checkout under `artifacts/whole`. The final summary regenerated the
eight non-pilot CSVs byte for byte from the saved archives. It also
rejected a copy with the corrected build substituted into an excluded
High run. The pilot CSVs were produced directly on their worker.
