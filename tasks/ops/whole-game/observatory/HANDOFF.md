# Observatory visits in normal play

The isolated build on Boat `bx_uqns3jws` starts at `c9b0e492` and includes
only this assignment's changes. The production HTML still reports that
base revision. All six source files and three test files on Boat match
the Git blobs in the lead's `98483c33`. The integrated build needs its
own comparison.

## What changed

The deck requests the selected instrument module during the Sandbox
lookup. After the exact black-hole record passes the existing checks it
starts the two optical transfers and sky sampling together. Those inputs
can arrive while the GPU finishes drawing the ship. A replacement
selection can proceed without waiting for that work to obtain a renderer.

The flight keeps one frozen sample of the fixed Sandbox 0 station. The
cache holds the eye and 8,281 stellar rows in this release, with a limit
of 16,384. The first verified telescope preparation publishes it. A fresh
Voyage must verify the catalogue again and the station must match the
generator, primary and all three eye coordinates. The telescope still
verifies the ray table, resolves the independent route and compares it
with the new selection. Each visit builds new textures. Disposing the
flight clears the sample. The debug row reports `stationStars`.

On WebGL2 the owner polls a fence after the first moving image of each
instrument. It defers automatic animation until that draw completes.
Input, resize, capture and changing targets bypass the wait. Playback
uses elapsed time. The owner deletes the fence on completion, retarget
or shutdown. Each closed deck releases its own renderer and context.

## Measurement

The comparison uses Chrome 151, Mesa llvmpipe 25.2.8, WebGL2 High at
1280 × 800 under Xvfb. Each side launches a fresh process, starts Sol,
flies silent, fires and cuts the engine and surveys Earth. The driver
then repeats the [ordinary endurance controls](../../../../tests/m8-endurance/control.ts).
Each visit surveys, switches to cockpit and back, opens Flights, views
Black hole and Sun, closes, confirms focus and 1× and checks telemetry.

The driver records monotonic times just before its existing mouse
clicks and after its existing checks. Optical timings end when the
driver sees ready after a successful draw. They include the driver's
polling interval and exclude screenshot readback. The Observatory
interval runs from its menu button through restored flight focus. The
full visit runs from the survey key through the final canvas check.

Each comparison alternates which build starts first across four pairs.
Each process makes six consecutive visits. The first visit is reported
separately. Repeated times use the median of visits 3–6 per process,
then the median of the four process medians. Ratios divide these two
medians. The original build uses a clean archive of `1d4c8030`. The
recent baseline uses the supplied production output of `c9b0e492`.

## Change from the recent build

| Interval | c9b0e492 | Candidate | Speedup | Faster pairs |
| --- | ---: | ---: | ---: | ---: |
| First Black hole | 3,165 ms | 2,818 ms | 1.12× | 3/4 |
| First Observatory visit | 3,875 ms | 3,287 ms | 1.18× | 3/4 |
| First full visit | 5,082 ms | 4,429 ms | 1.15× | 3/4 |
| Repeat Black hole | 1,475 ms | 999 ms | 1.48× | 4/4 |
| Select Sun | 362 ms | 128 ms | 2.83× | 4/4 |
| Close to restored focus | 146 ms | 93 ms | 1.58× | 4/4 |
| Repeat Observatory visit | 1,946 ms | 1,226 ms | 1.59× | 4/4 |
| Repeat full visit | 2,452 ms | 1,737 ms | 1.41× | 4/4 |

The repeat Observatory ratio ranged from 1.45× to 1.90× across pairs.
Individual interval medians do not add up to the median of the visit.
Use the paired measurements here for the comparison. The absolute
times differ from the previous perf50 run. In pair 3 a short,
low-priority format and unit check ran on the same sandbox while the
candidate browser started. The trial remains included.

## Change from the original build

| Interval | 1d4c8030 | Candidate | Speedup | Faster pairs |
| --- | ---: | ---: | ---: | ---: |
| First Black hole | 3,569 ms | 2,886 ms | 1.24× | 2/4 |
| First Observatory visit | 4,352 ms | 3,242 ms | 1.34× | 4/4 |
| First full visit | 5,469 ms | 4,249 ms | 1.29× | 3/4 |
| Repeat Black hole | 1,681 ms | 1,018 ms | 1.65× | 4/4 |
| Select Sun | 342 ms | 128 ms | 2.67× | 4/4 |
| Close to restored focus | 147 ms | 93 ms | 1.58× | 4/4 |
| Repeat Observatory visit | 2,215 ms | 1,253 ms | 1.77× | 4/4 |
| Repeat full visit | 2,846 ms | 1,713 ms | 1.66× | 4/4 |

The two comparisons used separate candidate launches. Every one of
the 96 recorded returns had one live context and canvas, two workers,
the same live GL object counts as the first return of that flight,
chase view, no open dialog and no page or shader errors.
Flight telemetry always reported `storageOverBudget false` and Earth
ready. Two of the eight candidate launches reported 372,071,225 bytes
of flight resources on their first return. Both fell to 314,270,146
bytes on the next return, matching every other candidate return and
the recent baseline.

## Correctness

With OS reduced motion enabled, the entire 1280 × 800 Chrome WebGL2
PNG matched the recent baseline byte for byte at all six stops. See
`artifacts/whole-game/observatory/pictures/` on the Pi. Files are named
`before-` and `after-` followed by `hole.png`, `dark.png`, `sun.png`,
`corona.png`, `retarget.png` and `reopened.png`. The report records the
image digests and requests. The first, retargeted and reopened black
hole were identical within each build. No optical assets loaded before
the first request. Each black-hole visit requested the catalogue and
both tables.

The production build, all three TypeScript checks, scoped ESLint and
Prettier passed. All 57 focused tests passed across 12 suites. A first
draft of the new test incorrectly looked for the ray table in the
public source tree. The corrected test uses the production generator.
The cold and warm paths both reproduce
the reference 1024 × 512 sky texture digest. Tests cover corrupt inputs
on warm visits, changed eyes and seeds, aborted publication, a delayed
first frame, capture and the release of a GL context whose initialization
finishes after dismissal.

Both full eight-target Playwright journeys passed in Chromium 160 on
SwiftShader. The desktop used WebGPU High at 1280 × 800. The touch phone
used WebGL2 Low at 390 × 844. Each cancelled a held optical request,
toured the instruments, exported a photograph and resumed the original
ship. The receipts, saves and screenshots on the Pi are under
`artifacts/whole-game/observatory/tour/journey/` in
`journey.ts-cancel-an-acqui-73297-s-and-fly-the-original-ship-desktop/`
and `journey.ts-cancel-an-acqui-73297-s-and-fly-the-original-ship-phone/`.
See `hole.png`, `dark-sky.png`, `sun-alternate.png` and `returned.png`.

The desktop owner test passed opening cancellation, a 503 response
on the required ray table, retry, switching targets during loading and
restoring the manually paused flight. Its screenshots and `journey.json`
are under `artifacts/whole-game/observatory/ownership/` in
`flight.pw.ts-Flights-owns--ee9ae-e-retarget-and-manual-pause-desktop/`.
The second test forced WebGL loss and verified a fresh Sun canvas,
reduced motion, pause, resize and return to 1×. It passed. See
`context-lost.png` and `context-restored.png` under the same parent
in `flight.pw.ts-the-optical-c-9644a-ithout-unpausing-the-flight-desktop/`.

## Cache cost

An isolated Node 24.22.1 process prepared and disposed a telescope
without a draw, then measured the change in heap used on deleting the
station field. The median decrease over five rounds after one warm-up
was 2,658,024 bytes (2.54 MiB). The field serializes to 1,479,614 bytes
in V8. Every row and position was frozen. This estimate uses the
production star generator in process and explicitly collects before
and after deletion in Node only. See `cache.log`. The game, browser
timings and endurance checks have no such collection calls.

## Evidence and reproduction

The Pi checkout keeps raw evidence under
`artifacts/whole-game/observatory/`. See `visits.csv` for all 96 timings
and `original/` and `recent/` for individual counters and summaries.
The test commands and exit codes are in `check.sh` and `checks.log`.
To reproduce on Boat, copy that directory to `artifacts/whole-obs`
in a checkout with the installed project dependencies. The scripts
use paths relative to that location.
Use the original build at `/tmp/orig/dist` and the recent build at
`/tmp/base-dist`. For the isolated candidate at `dist`, start with
`c9b0e492` and copy the versions of `src/observatory/` and
`src/flight/observatory.ts` from `98483c33` into that fresh checkout.
Use new output directories. The driver checks both base revision
markers, the actual GPU renderer, the preset, flight focus, the returned camera, the
worker and context counts, the GL resource ledger and browser errors.

```sh
node_modules/.bin/vite build
node --expose-gc artifacts/whole-obs/cache.mjs
for base in recent orig; do
  mkdir "/tmp/obs-$base"
  LIBGL_ALWAYS_SOFTWARE=1 OUT="/tmp/obs-$base" BASE="$base" PAIRS=4 N=6 WARM=2 \
    xvfb-run -a node artifacts/whole-obs/compare.mjs
done
LIBGL_ALWAYS_SOFTWARE=1 OUT=/tmp/obs-images xvfb-run -a node artifacts/whole-obs/pictures.mjs
```

The times are software results. This shorter route cannot resolve the
previous ten-minute heap failure, the Earth eviction during long flights
or performance on a physical GPU. The cache trades one bounded set of
CPU rows for less work on later visits. It adds no GPU residency between
visits. These results do not establish a 50× gain for the whole game.

Boat confirmed the exact stop of `bx_uqns3jws` at 16:24:48 UTC on
19 December 2026 after the logs and 61 screenshots reached the Pi.
