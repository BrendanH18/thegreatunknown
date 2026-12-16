# W8 · Full lunar traverse reports

For M8-R1-3, start from the reviewed `f6f7ebf84336da31104d1f6eace2ebc7b92e814c`
on `feat/ops/m8-flight`. The tested source on `feat/w8/m8-terrain-report`
is `a63a5fa92c16e2d465116bd35a4c74f3f65075d9`. The assignment came
from `239dfcc1`. The lead approved the terrain-only fields and the
additional strict-reader fixture in `tests/m8-release/evidence.test.ts`.

## Scope and result

The v2 lab now applies the 50 ms limit to every measured interval, the
last measured frame through the first drain, all synchronous frame work
and every overlapping long task. The level can stay unchanged throughout
the stall. Drain work and intervals between drain callbacks do not count.
Early termination can bound observed tasks but cannot supply a missing
interval. The report keeps any observed peak even with an incomplete
observer, missing synchronous times, an interruption or overflow.

The [measurement protocol](../../w10/MEASUREMENTS.md) describes the
four required fields under `result.traverse`. The reader verifies these
against frame counts, task coverage, timing and the retained crossing
windows. The existing `crossings` verdict covers the whole route. The
release reader already uses the production importer and scorer. No
change to the game, frame contract, scenario version, other scenarios'
files or release thresholds. Use new reports from the exact integrated
build. The reader cannot authenticate hardware or independent repeats.

## Reproduction

Only Boat `bx_7necnryg`, in a clean detached clone at
`/home/user/m8-terrain-report`. Originals, logs and the diagnostic
drivers are under `/home/user/w8-report`. Keep fresh output directories
for any rerun. No external hosting or transfers.

```sh
cd "$HOME/m8-terrain-report"
out="$HOME/w8-report"
scope="tests/perf tests/m8-reports tests/m8-release/evidence.test.ts tests/e2e/device.spec.ts tests/fixtures/device.ts"
sfw pnpm install --frozen-lockfile
sfw pnpm exec vitest run tests/perf tests/m8-reports tests/m8-terrain tests/m8-release --maxWorkers=1
sfw pnpm exec eslint src/diagnostics/*.ts $scope --max-warnings 0
sfw pnpm exec prettier --check src/diagnostics $scope tasks/w10/MEASUREMENTS.md
sfw pnpm run build
node "$out/reproduce.mjs"
node "$out/level-six.mjs"
sfw pnpm exec unshare -Urn sh -ec 'ip link set lo up; ip -brief addr; exec playwright test --config tests/device.config.ts --workers=1 "$@"' loop --output "$out/repeat-devices"
```

- `install.log` records the clean frozen install with pnpm 10.34.5.
  All 141 packages were reused. No firewall failure or other registry.
- `reproduce-f6f7ebf8.log` records the original false passes at 60, 400
  and 950 ms and an unknown verdict at 7,824 ms with an interruption.
  The same synthetic inputs in `reproduce-bd584ee3.log` and
  `reproduce-a63a5fa9.log` failed all four. The exact 50 ms boundary
  passed. Missing work or a missing drain alone stayed unknown.
  `level-six-a63a5fa9.log` repeats the boundary test at steady level 6
  on frame 66, four frames before the next change. These are synthetic
  counter tests only. They do not reproduce a physical device profile.
- `early-code.log` records 30 passing tests and all three strict type
  checks on `bd584ee3`. On `f7262875` all 34 tests and lint passed.
  `pin2-format.log` retains the Prettier wrap warning and `pin2-build.log`
  retains TS2345 in the new fixture. `9ce2a4da` corrected the wrap and
  `a63a5fa9` applied fixture changes to the existing typed frame.
- On `a63a5fa9`, `pin4-units.log` records 34/34 tests in six files,
  including the strict reader's complete synthetic matrix, additional
  failing submissions, forged verdicts, incomplete coverage and both
  real terrain worker lanes. `pin4-lint.log` and `pin4-format.log`
  passed. `pin4-build.log` records all three strict TypeScript checks
  and the production Vite build in 39.39 s. The existing large render
  chunk warning remains.
- `pin4-devices.log` records 60/60 browser checks in 149.86 s, one
  worker, isolated loopback, Chromium 160.0.8195.19, Chrome 151.0.7922.108,
  WebKit 27.2, Firefox 162.0 and Edge 159.0.4402.55. Each exercised the
  bundled device UI with synthetic timings and a separate real refresh
  sample. Each preserved a 400 ms mid-route miss on local re-import,
  rejected a changed sample count and reported over-budget work and
  the final interval at 390×844 with no horizontal panel overflow.
  See `pin4-devices/device-synthetic-*/synthetic-traverse.png` and the
  matching fixture downloads. Simulated eligibility in these tests
  is for the scorer only. Never submit a fixture as owner evidence.

## Production exercise

The following isolated command uses an unmodified build on 127.0.0.1,
one server on port 4198. The browser and server shut down in the driver.
The strict release reader should exit 1 for this software report.

```sh
export OUT="$out/repeat-prod"
sfw pnpm exec unshare -Urn sh -ec 'ip link set lo up; ip -brief addr; exec node --input-type=module' < "$out/production.mjs"
node tools/perf/release/evidence.ts "$OUT/boat-terrain.json"
```

On the exact tested pin the real terrain flight timed out before the
intended early stop. Chromium 160.0.8195.19 on Linux ran WebGL2
SwiftShader at 390×844 with touch emulation and a 2560×1440 High buffer.
The unmodified refresh sample recorded 301 intervals in 5,016.465 ms.
There were two measured frames and **zero** level changes. The report
retained a 1,199.949 ms interval, 1,201.49 ms peak synchronous work and a
1,213 ms task. The final drain was unavailable. All three measured
overruns were visible on screen. The hardware verdict stayed unknown.

The exercise completed in 30.44 s, including touch download and exact
local display comparison after re-import. The panel had zero horizontal
overflow. There were no page errors, unexpected requests or sockets.
`pin4-prod.log` and `pin4-prod/` contain the original failure, JSON
and start, result and re-import screenshots. `pin4-prod-reader.log`
records the expected rejection of the unsupported Boat observation
with all ten native slots open. `receipts.sha256` verified the production
download, screenshots, five synthetic terrain captures, logs and drivers.
This is evidence of interruption handling only. The remaining hardware
runs, sustained performance and independent approval stay with the lead.

## Shutdown

The detached clone was clean. No project server, browser or test process
remained. Ports 4173, 4198 and 5173 were closed.
`boat stop bx_7necnryg --exact` completed without force at 22:07:15.039
UTC on December 16, 2026. `boat info` confirmed the stopped state and
the verified snapshot at 22:07:14.998 UTC. `boat snapshot latest`
confirmed completed generation 2973, `3d563fe3-780d-4171-ab17-14f7301c5262`.
Only this handoff was added after testing.
