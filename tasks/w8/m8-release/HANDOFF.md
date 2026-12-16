# W8 · Local device measurements for M8

## Integration

Private branch `feat/w8/m8-release` started at
`725f63f7c3dafdaba8b2f49cf81f1b0409d6786c`. Pins in order are
`c8673ce4` (v2 reader), `7f227848` (owner flow) and
`c25e5cad10280e673d1e6764d78eaf202a51d3c4` (owner directions, archive
display, canvas retirement, formatted browser exercise). Integrate with the
M8 W1 adapter. The M7 adapter on the branch base emits v1 and cannot supply
this workload. The lead approved fixture and manual-evidence helper changes.

The owner instructions are in [MEASUREMENTS.md](../../w10/MEASUREMENTS.md).
No install, terminal, account or automatic upload. Use the hosted
`/?selftest` on the candidate. Start with one Startup per fresh private
session. Add another test keeps earlier attempts. Download the packet,
including interruptions, before leaving the tab. Combine separate files
locally with the file picker on the same build. Sharing needs a gesture.
A schema 1 file can display an unverified summary only.

W10 consumes `importPacket(json, {sha, scenarioVersion: 2})` and
`score(data)` from `src/diagnostics/report.ts`. No IDs or timestamps are
needed to join sessions. Recomputed scores detect inconsistent reports.
The format cannot prove authenticity, physical device, browser, power
state, cold contexts, independent repeats or actual manual actions.
Review those separately. A software GPU cannot fill a hardware slot.

W5 supplies the actual submitted lunar cover. The globe is −1 and the
seed 1 turnaround requires level 18. The Earth HUD stays frozen. This
controlled camera traverse records every change, including jumps and
returns, with both adjacent frames, overlapping tasks and raw intervals.
Missing task coverage cannot give a pass. Supported misses survive
incomplete routes. The packet reader bounds counts, checks overlapping
intervals, and refuses stale builds, noncanonical files and changed verdicts.
W2 samples are matched once to measured source frames through drain.
Unavailable and disjoint timings remain unknown. The two callbacks before
unloaded calibration give the old canvas time to retire. All five seconds
are sampled and all workload frames still count.

## Reproduction on Boat

Only `bx_7necnryg`, checkout `/home/user/m8`, original files under
`/home/user/w8logs`. No credentials or external hosting. The initial
non-login SSH shell could not find sfw, so no install ran there
(`frozen.log`). In the Boat execution environment
`sfw pnpm install --frozen-lockfile` reused all 141 packages in 9.31 s
with pnpm 10.34.5 (`install.log`). No dependency changes or firewall block.

For the first combined exercise below, apply `c25e5cad` alone to
the lead's `5c6d10999d3435725af624944717e513715088df` which already
includes W8 through `7f227848`. Boat's local cherry-pick produced
`d557bd55c8bd98cee7ef8e149f45e3399bf103d1`. The build SHA in local
downloads belongs to that integration only. Use the matched checkout for
the release reader. A fresh integration needs its own owner reports.

```sh
out=/home/user/w8logs
scope="tests/m8-reports tests/perf/metrics.test.ts tests/e2e/device.spec.ts tests/fixtures/device.ts tools/manual-evidence/checks.ts"
sfw pnpm exec vitest run tests/perf/metrics.test.ts tests/perf/flight-bridge.test.ts tests/m8-reports tests/m8-release tests/m8-terrain
sfw pnpm exec eslint src/diagnostics/*.ts $scope --max-warnings 0
sfw pnpm exec prettier --check src/diagnostics $scope tasks/w10/MEASUREMENTS.md
sfw pnpm run build
node tests/m8-reports/owner.ts "$out/pin3-touch" --touch
node tests/m8-reports/owner.ts "$out/pin3-keys"
node tools/perf/release/evidence.ts "$out/pin3-touch/local.json"
sfw pnpm exec playwright test --config tests/device.config.ts --workers=1 --output="$out/pin3-fixtures"
```

- `prep.log` on the same tree before the local commit. All 26 metrics,
  bridge, packet, release, cold and real terrain worker tests passed in
  3.29 s. Scoped ESLint passed in 1.52 s.
- `pin3.log` on the clean combined commit. Formatting passed in 1.31 s.
  All three strict TypeScript configs and the Vite build passed in 26.66 s
  with the existing large render chunk warning.
- `pin3-fixtures.log` and `pin3-fixtures/`. 55/55 checks in 96.72 s
  on Chromium 160.0.8195.19, Chrome 151.0.7922.108, WebKit 27.2,
  Firefox 162.0 and Edge 159.0.4402.55. These are UI and validator
  fixtures with one genuine refresh sample per browser.
- The phone attempt in `pin3-touch` saved and re-imported the two reports
  in 31.06 s. Calibration covered 301 intervals in 5016.465 ms, then
  invalid frame interrupted the manual test before the intended owner
  stop. The test failed its last assertion. The release reader parsed
  that original download, rejected both software attempts and reported
  all ten hardware slots unknown with exit 1 (`negative.log`).
- `pin3-keys.log` reached the same interruption and exposed a Playwright
  locator matching both a hidden toggle and a visible download after
  24.11 s. The final browser exercise limits that locator to visible
  toggles, downloads using Enter or touch, and explicitly asserts that
  the software attempts remain unknown.
- A temporary read-only subscriber in `probe.ts` recorded two valid
  callbacks at the same timestamp, 27387.759 ms (`probe/events.json`).
  With only the first scheduling boundary changed in a private browser
  response, `probeStart.ts` observed 29603.715, 29620.380 and 29637.045 ms.
  It reached pause and resume, then timed out on software graphics. The
  two diagnostics took 30.11 s and 64.52 s. Neither run is release
  evidence. Both scripts and logs remain on Boat. W1 aligned activation
  before the first submitted frame in `52338a9a`.

## Final production exercise

The lead's `622d15557721913c04584e4519c484633b4f9007` includes the W1
activation fix. The only local difference was the Playwright driver
`tests/m8-reports/owner.ts` from `1eb53016c630b7c3b9a1ef760e1e386c8f6d8638`.
The served production bundle, renderer, callbacks, counters and user
controls were unmodified. Use the commands above with `final-touch`
and `final-keys` as fresh output directories.

- `final.log`. The updated test directory passed scoped ESLint in 1.37 s
  and Prettier in 0.86 s. The strict build passed in 29.66 s.
- Chromium 160.0.8195.19 at 390×844, WebGL2 SwiftShader, passed the
  production flow in 46.43 s. Startup reported 2369.39 ms and 1,736,801
  bytes. The unloaded sample covered 301 intervals in 5016.465 ms.
  The touch driver launched manual flight, opened the checklist,
  paused, resumed and deliberately stopped without attesting actions.
  Touch download and local re-import preserved both attempts. There
  was no page error, storage read, off-origin request, socket, non-GET
  request, horizontal overflow, undersized tested control or overlap
  between the Test button and visible flight controls in those checks.
- `final-negative.log`. The matched W10 reader accepted the file format,
  rejected the two Boat observations with exit 1 as expected and left
  all ten native slots open. No owner device or hardware gate was tested.
- `final-keys.log`. Chromium 1280×800 WebGPU SwiftShader, 45.68 s.
  Startup reported 2100.39 ms and 3,519,335 bytes. Calibration covered
  301 intervals in 5016.47 ms. The keyboard exercise reached flight,
  but a real timeout occurred before the Resume control was observed.
  Enter downloaded the packet and the local checker read both attempts.
  The final owner-stop assertion correctly failed on the timeout.
  Removing live flight and checklist screenshot calls alone reproduced
  the timeout in 43.09 s (`keyboard-no-png.log`, `keyboard.ts`).
- `narrow-keys.log`. A separate keyboard accessibility check passed in
  45.91 s on WebGL2 SwiftShader at 390×844 with touch and mobile emulation
  off. It reached pause, resume, intended abort, Enter download and
  re-import. To reproduce, place `narrow.ts` from the logs beside the
  driver and run it without `--touch`. Only the viewport and graphics
  launch arguments differ from the desktop exercise. The desktop timeout
  remains open. No clock, frame, route or acceptance rule changed.

## Earlier evidence and first failures

- `first-metrics.log` retains the failing old globe baseline in a terrain
  fixture. The first v2 pin corrected the fixture to start on −1.
  `early.log` then passed 13 metrics and 10 Chromium checks.
- `first-prod.log` covers the real Chromium opt-in startup on
  `c06784678a9ba561bc8b11ec8924321a2bb23bbd` in 36.43 s.
- `5e4f07634609bcb118d9900641cb0ead7092b86d` with developing W8 UI.
  `pre-typecheck.log` recorded W2's subsequent fixed TS2339. The initial
  390×844 attempt found four undersized labels (`owner-first` and its
  log). The next pin gives those labels at least 44 CSS pixels in height.
  `owner-2`, `owner-3` and `owner-wk` retain interruption evidence from
  Linux Chromium and WebKit. A live scene could time out while the test
  waited on a control that was no longer visible.
- `combined.log` on `2027d42f1b77caa61c2730fecd98843d99495006`, the
  local integration of `7f227848` on `20f55abb`. Chromium WebGL2
  SwiftShader at 390×844 reached pause, resume, deliberate abort, packet
  download and re-import in 41.45 s. Startup measured 2473.53 ms and
  1,736,650 bytes. Calibration unavailable. The 1280×800 keyboard flow
  reached the checklist but timed out before the intended abort in 97.06 s.
  Both interruptions and startup remained unknown. Original PNGs and JSON
  are in `combined-touch` and `combined-keys`.

## Open work

- Preserve normal browser settings for actual owner checks. The software
  launch flags in the test driver are confined to Boat. The automatic
  hardware routes still need eligible real runs. In particular Safari
  may omit long-task or GPU probes. Page-reported transfers depend on
  complete timing entries and are separate from W10's server tally.
- Screenshots, logs and original local downloads stay in the assigned
  Boat snapshot. No visual sign-off, hardware result, hosting or external
  upload is claimed.

## Shutdown

`boat stop bx_7necnryg --exact` completed without force on 16 December
2026 at 19:50:32.188 UTC. Boat reported stopped. Snapshot generation 2921,
`0e7fc789-d15c-4fb0-ab88-cd611257219a`, completed and verified at
19:50:32.148 UTC. The integration checkout was clean before shutdown.
