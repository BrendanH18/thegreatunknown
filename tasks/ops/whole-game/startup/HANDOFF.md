# Whole game startup

Measured the startup patch alone on Boat `bx_jxebgx9s` against the existing
production build of `c9b0e49254a99924245ca04e599e3af657da6a94`. The candidate
used the same checkout, frozen dependency tree and build SHA with just this
assignment's uncommitted edits. Node 24.22.1, pnpm 10.34.5 and Playwright
1.66.0 ran on Linux with software graphics. The lead owns the integrated
comparison and the earlier `1d4c8030` baseline.

## Cold flight

Each of six pairs per configuration used a fresh browser process per launch.
Pairs alternated order and loaded ordinary production bundles from Vite
preview on loopback. The page set only the saved preset and scale 1.
Timings run from navigation start through the existing `flight-ready` mark
in milliseconds. All 72 runs required an active visible flight, the requested
backend, the full canvas, 7,152 stars submitted before readiness, and zero
uncaught page errors. No diagnostic hooks ran in these timing samples.

| Software graphics | Canvas and preset | Previous median | Startup patch median | Ratio | Faster pairs |
| ----------------- | ----------------- | --------------: | -------------------: | ----: | -----------: |
| Chromium WebGL2   | 390 × 844 Low     |         2,292.0 |              1,161.4 | 1.97× |          6/6 |
| Chromium WebGPU   | 390 × 844 Low     |         2,028.9 |                921.0 | 2.20× |          6/6 |
| WebKit WebGL2     | 390 × 844 Low     |         2,645.3 |              1,258.0 | 2.10× |          6/6 |
| Chromium WebGL2   | 960 × 600 High    |         1,537.3 |              1,312.9 | 1.17× |          6/6 |
| Chromium WebGPU   | 960 × 600 High    |         1,315.0 |              1,170.0 | 1.12× |          6/6 |
| WebKit WebGL2     | 960 × 600 High    |         1,670.0 |              1,349.2 | 1.24× |          6/6 |

These launches measure software startup. They do not establish native Apple
performance, sustained frame throughput or a 50× whole-game speedup.
Separate traces showed the serial 16 ms poll between capped transfers was
especially costly at Low. An experiment fetching lights and cloud alongside
the day image gave 0.99× and 1.00× on loopback in three pairs per case.
The patch keeps the single worker and serial transfer accounting.

## Changes and contracts

- `Renderer.pumpHiddenEarth?()` now returns `boolean | Promise<void>`.
  False leaves the entire upload allowance for a normal draw. True or a
  promise consumes a capped slice without presenting. On WebGPU the promise
  reports when validation settles. The flight still checks the current
  owner's status, error, cancellation and timeout before proceeding.
  A busy, empty or declined queue retains the 16 ms interval. A pending
  scope gets a 16 ms polling deadline, so the view can observe disposal
  and the 25-second outer deadline. Each consumed slice yields a browser
  task with `scheduler.yield()` or a one-shot `MessageChannel`, closing
  both ports. Existing byte caps, the last-mip holdback and both full-size
  staging draws remain in force.
- A successful internal Earth lease exposes idempotent `startDay()`.
  A first non-preview viewport can start that worker request immediately
  after scene admission, overlapping initial shader setup. Refused or
  released layers do no work. Other callers keep deferred admission.
- The decoder uses separate loops for red and four-channel images.
  It preserves the original sRGB arithmetic order and thresholds.
  For linear channels the integer sum is at most 1,020, so adding two
  and shifting right by two exactly rounds the four-texel mean. The final
  2 × 1 row still contributes twice. A separate five-pair Node benchmark
  with deterministic inputs measured 1.61–2.43× for mip generation alone.

## Verification

- Production build, all three TypeScript projects, ESLint and Prettier
  passed on the ten isolated files. Vite retained its large-chunk warning.
  359 unit tests passed across the image, flight and rendering suites.
  The new tests cover idle and stalled work, rejected validation,
  scheduler fallback, early worker cancellation and all mip formats.
- All three touch phone tests passed, including the 3.5-second delayed
  catalogue, corrupt craft fallback, cockpit switch and replacement
  flight. Peak recorded upload was 983,040 B under the 1,048,576 B cap.
- Release delivery, screenshots and failed Earth retry passed on the
  release harness. Chromium WebGPU, Chrome, Firefox, WebKit and Edge
  opened in 906–2,370 ms with 1,778,948–3,522,937 wire bytes. Four
  browsers charged the full 8K day promotion to startup. WebKit began
  it after reveal. Chrome reported an aborted later 8K lights request
  after the server and decoder had both recorded its full response.
- Chromium pagehide cancellation after four hidden 4K row writes stopped
  both backends at four. Forcing WebGL context loss or a WebGPU process
  crash during hidden transfers left the retry available and reloaded
  into active flight. All four retired scenes had zero resource, map
  and sky byte counters and published no `flight-ready` mark.
- Real module-worker decodes on Chromium, WebKit and Firefox matched
  the prior build byte for byte by SHA-256 at all 66 levels per engine
  across both 4K and 8K day and light maps plus clouds.
  The initial probe hung on Firefox in a plain-text document. Repeating
  all engines in an isolated empty HTML document with a per-layer deadline
  passed. The production worker and server assets stayed unchanged.
- With the simulation clock held for visual comparison, the settled Low
  Earth PNGs matched byte for byte on Chromium WebGL2, Chromium WebGPU
  and WebKit WebGL2. The normal release and phone screenshots above used
  the live clock.

Local evidence for the reviewer lives in `artifacts/whole/startup/` on
the Pi. It includes the exact isolated patch, bundle digests, probes,
raw measurements, test logs and screenshots. Reproduction on Boat uses
the saved original bundle at `/tmp/start-v6`, the candidate at `dist`
and the copied probe directory at `artifacts/start`.

```sh
pnpm run build
node_modules/.bin/vitest run src/core/images src/flight src/render --maxWorkers 3
node_modules/.bin/playwright test -c tests/m8-craft/playwright.config.ts --workers=1 --output=/tmp/m8-phone
OUT=/tmp/start-delivery node tools/perf/release/browser.ts
node artifacts/start/probe.mjs /tmp/start-v6 dist 6 no gl-low,gl-high,gpu-low,gpu-high,wk-low,wk-high /tmp/boot-final
node artifacts/start/summary.mjs /tmp/boot-final.json
node artifacts/start/parity.mjs /tmp/start-v6 dist /tmp/maps.json
node artifacts/start/interrupt.mjs dist /tmp/interrupt.json
for api in gl gpu webkit
do
  node tools/perf/flight50/still.mjs /tmp/start-v6 "/tmp/start-stills/$api-before" "$api" low
  node tools/perf/flight50/still.mjs dist "/tmp/start-stills/$api-after" "$api" low
  cmp "/tmp/start-stills/$api-before/earth.png" "/tmp/start-stills/$api-after/earth.png"
done
```
