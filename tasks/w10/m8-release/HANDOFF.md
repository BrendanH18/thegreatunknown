# M8 W10 · Release checks

Private branch `feat/w10/m8-release`, based on `725f63f7c3dafdaba8b2f49cf81f1b0409d6786c`.
Tested source `10c175530a470be7e954094d381168e40edb655a`.
The final commit adds this handoff. Integration `622d15557721913c04584e4519c484633b4f9007`
has the same W10 code plus the real v2 scene, reader and owner controls.
The W10 branch alone still has the earlier v1 game. Use the integration for native reports.

## Reproduce on Boat

Use a clean checkout at the SHA to be tested. Node 24.22.1, pnpm 10.34.5 and
Socket Firewall Free 1.16.1 on `bx_b9demucm`. Inputs and artifacts stay on Boat.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check .github/workflows/checks.yml tests/device.config.ts tests/m8-release tools/perf/release
sfw pnpm exec eslint tests/device.config.ts tests/m8-release tools/perf/release
sfw pnpm exec vitest run tests/m8-release tests/ci tests/perf
pnpm run build
# Fresh CI runner only. Stop on any firewall failure.
bash tests/ci/install-browsers.sh
sfw pnpm exec playwright install --with-deps firefox msedge
# Use a new OUT for every run, under an existing directory.
OUT="$HOME/cold-$(git rev-parse --short HEAD)" xvfb-run -a node tools/perf/release/browser.ts
xvfb-run -a sfw pnpm exec playwright test -c tests/device.config.ts --project=firefox --project=edge --workers=1
node tools/perf/release/evidence.ts --coverage
```

The VM already had the five engines, Xvfb and system libraries. Frozen installs
took 3.329 s and 1.793 s in the two checkouts, with the same lockfile. No firewall
block or dependency change. Browser CDNs and OS package repositories are outside
Socket Free's npm registry coverage. Fresh runner provisioning and the complete
Actions job were not run here. Existing gates, 50-minute limit, Boat runner,
permissions and action pins remain. The failure artifact adds software
profiles and screenshots from the default W10 output directory. Hardware
packets stay outside that directory.

## Ordinary release probe

Each engine starts in a clean context at `/` over the production loopback
HTTP/1.1 host. Require a matching build, isolated 1280×800 High canvas, Sun
with 7,152 submitted stars, adopted scene and a single `flight-ready` mark in
that order. Opening checks include the 400 km HUD and contrast in the rendered
centre, then a real thrust hold, mass loss from 18,000 kg, release and cockpit.
In a separate 390×844 Chrome touch context, block Earth imagery, require visible
failure with no active HUD, remove the block, tap Retry and switch to cockpit.

Reconcile every host response with Resource Timing from the page and dedicated
workers on the navigation clock. Count full gzip bodies plus HTTP response
headers from the socket for requests begun through the mark, including promotions
that finish later. Separately record browser transferSize, which estimates header
cost. This excludes TLS, lower-level framing and outbound requests. Reject
missing or partial records, cache reuse, wrong sizes, invalid timing, interruptions,
incorrect delivery or >15,000,000 initial bytes. Two requests for one URL are
two charges. A shared Firefox favicon/CSS load requires one matching overlapping
positive timing and one actual response. Chromium worker script timings can report
availability later than response end. The opening still requires completed scripts.

A software observation over 6,000 ms records a timing failure and CI warning.
CI requires usable timing, successful interaction and the real wire budget.
The separate native command enforces both time and byte limits on each qualifying
hardware navigation. All timings here are observations on Linux software graphics.

### Combined production on 16 December 2026

`622d1555/` holds Prettier (3.034 s), ESLint (3.763 s), all 34 tests (5.206 s),
typed build (72.697 s), strict and coverage logs, five cold navigations and compact
recovery (123.024 s). `device.log` records 22/22 Firefox and Edge device tests
in 66.481 s using `--output="$HOME/m8-evidence/622d1555/device-fixtures"`.
All scoped regression checks passed. See `cold/<channel>.json` for
every request, response, clock, browser identity, rendered sample and verdict.
Original PNGs cover the five openings, retry and recovery. Times below are ms
from navigation. Counts separate initial and later responses. Bytes show gzip
body, Resource Timing transferSize and actual HTTP response totals.

| Engine | API | Sky | Adopted | Ready | Initial | Gzip B | Timing B | HTTP B | Later |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chromium 160.0.8195.19 | WebGPU | 3154.84 | 3174.00 | 3357.38 | 17 | 3462055 | 3467155 | 3473134 | 3 |
| Chrome 151.0.7922.108 | WebGL2 | 2921.86 | 2948.58 | 3110.585 | 18 | 3462304 | 3467704 | 3474006 | 3 |
| WebKit 27.2 | WebGL2 | 3210.16 | 3358.16 | 3374.96 | 16 | 1719562 | 1724362 | 1730017 | 4 |
| Firefox 162.0 | WebGL2 | 3366.18 | 3402.52 | 3439.46 | 17 | 3462055 | 3467155 | 3473134 | 3 |
| Edge 159.0.4402.55 | WebGL2 | 3209.95 | 3230.16 | 3434.77 | 18 | 3462304 | 3467704 | 3474006 | 3 |

The 16 common transfers are the document, index, boot JS and CSS, runtime, render,
core, mix, horizon SVG, catalogue module, HYG binary, both worker modules and
three decoder maps (1,112,627 gzip B). Chrome and Edge requested the SVG twice.
The 1,742,493 gzip B day-8192 promotion started before the mark except in
WebKit. Chrome flagged the request as aborted despite verified full delivery.
All five streamed craft.bin (301,897 gzip B), earth-detail.bin (306,293)
and lights-8192.bin (893,324) after the mark. Later asset lifetime and heap
acceptance require separate evidence.

A separate Chromium WebGL2 `/?selftest` Startup used the same combined build.
A passive PerformanceObserver in the worker captured requests before the decoder
cleared timings between jobs. All four early map lengths matched the same
navigation's server log. The actual downloaded report contained the exact
3,253.165 ms mark and 3,468,658 transferSize bytes (612,338 page + 2,856,320
worker). The later lights promotion was excluded. The verified Boat file
remains unknown and strict mode rejected it with exit 1. From the integration
checkout, reproduce the 64.743 s diagnostic with the preserved script and a
new private output directory.

```sh
export OUT="$(mktemp -d)"
xvfb-run -a node --input-type=module < "$HOME/m8-evidence/622d1555/owner/probe.mjs"
node tools/perf/release/evidence.ts "$OUT/software.json"
```

### Standalone verification

`10c17553/` contains scoped Prettier (2.609 s), ESLint (4.544 s),
34 tests (6.500 s), typed production build (73.907 s) and the five browsers
plus touch recovery (143.729 s). All passed. Vite reported the existing
large-chunk warning. In Chromium, Chrome, WebKit, Firefox and Edge order,
wire bytes were 3,471,925 / 3,472,797 / 1,728,808 / 3,471,925 / 3,472,797
and ready times in ms were 3,222.725 / 3,466.685 / 5,594.62 / 5,177.16 /
2,773.76. The final Edge run overlapped the start of integration checks.

## Native release remains open

The owner uses the hosted `/?selftest` with an existing browser. Confirm
device, OS, browser, version and normal power. Save locally. Only if shared
explicitly should the lead put the original files in a private directory on
Boat outside the repository. In a clean checkout of the **served build SHA**,
with W8's v2 reader, the lead runs the strict command below. Use each attempt
once, with either packet or individual downloads.

```sh
node tools/perf/release/evidence.ts "${PRIVATE_REPORT_DIR:?}"/*.json
```

Coverage mode is a warning-only inventory for ordinary CI. With no files,
strict mode exits 1 with all ten checks unknown. The minimum is 24 distinct
passes across five device and browser groups.

- M-series Mac, Safari and Chrome separately, three cold Startup, three High
  and three lunar Terrain in each. Use fresh private contexts and separately
  verify the same host at ≥50 Mbit/s and ≤50 ms RTT for each Startup.
- Integrated graphics including M-series, Chrome, three Low and one complete
  ten-minute Heap.
- iPhone and iPad, Safari, one completed and confirmed native checklist each.
  Only the owner can attest the actions. Mobile performance stays descriptive.

The reader recomputes scores against HEAD and scenario 2. Every submitted
attempt must qualify. Extra failures, ambiguous duplicate readings, mixed
versions in one group, unknown, refresh-limited, absent counters or unsupported
claims cannot produce a green release. Verify provenance, fresh contexts and
distinct physical runs separately. The files deliberately have no stable IDs
or proof of origin. No native evidence was provided or inferred.

## Failure history and originals

All originals remain on `bx_b9demucm` under `/home/user/m8-evidence`. No
public deployment, evidence transfer or paid GPU work. Preserve the snapshot.
Both Boat checkouts were clean and no test or browser process was active.
After `boat stop bx_b9demucm --exact`, Boat reported the completed stop
`stop_c9ed3f5c5ebf78c3` and stopped state at 19:52:40.056 UTC.
`boat snapshot latest bx_b9demucm` and `boat info bx_b9demucm` confirmed
generation 130, `f145f889-1f79-44db-bb91-3c34e45a1fd5`, completed and
verified at 19:52:40.022 UTC on 16 December 2026.

- Root install and baseline logs, browser PNGs and timing records cover the
  initial investigation on `725f63f7`. Xvfb made Firefox WebGL2 available.
  `device-fixtures.log` records 20 passing Firefox and Edge checks in 51.016 s
  on `c06784678a9ba561bc8b11ec8924321a2bb23bbd`.
- `a/` holds the first browser failure on `b3d94db4b0da4eda403d34dbc191f1a0b8ba43df`,
  including `cold/chrome-failure.png` and the JSON record. After
  `sfw pnpm exec vite build` the five-engine command took 74.598 s.
  Chrome reported `net::ERR_ABORTED` for day-8192 despite complete delivery.
  `diag/` and `diag2/` preserve the investigation. The probe only accepts
  this event for a unique verified decoder response with status 200 and
  matching gzip and decoded sizes. It still records the event. No blanket
  suppression. `b/` retains the subsequent 87.401 s run.
- `combined/` retains the initial TS2540 failure with the `813b6f27` test
  over `20f55abb`. Replacing the immutable readings fixed the test.
  `stock/` holds the clean `20f55abb` run. `final/` holds intermediate
  `6ec5b175` checks.
- `5c6d1099/` covers `5c6d10999d3435725af624944717e513715088df`.
  34 tests in 5.809 s, build 50.027 s, five engines and touch recovery in
  99.337 s. Maximum 3,473,956 B and 2,791.1 ms. The first separate
  `owner/probe.mjs` comparison sampled the decoder after it had cleared
  three timings. `owner/verify.mjs` reconciles the missing 1,113,527 B
  against the same build's ordinary transfers. The v2 report contained
  3,468,505 B and 2,827.35 ms, correctly rejected as Boat. The later
  comparison used a live server ledger for the same navigation.
