# W3 · First orbit and the live catalogue

Production change `42aa6794980f28fa7929487037ffb507c6df7c14` on
`725f63f7c3dafdaba8b2f49cf81f1b0409d6786c`. The tested release
`6d52eb2af918ca08c0ccad66694e14438998635e` adds just the two checks
under tests/m8-sky. The handoff is documentation only.

## What changed

The authenticated catalogue still constructs all 4,049 observations,
including Sol, before publication. The first consumer of byName builds
the normalised aliases once for that catalogue. Flight uses the ID and
cell indexes and the atlas searches projected records. Neither needs
those extra strings or lists. A client that does use byName pays its
one-time cost on that call.

Before hashing the independent key of a two- or four-cell-wide block,
bound its possible cell centres. Skip the draw only if even the closest
is outside the search sphere or the farthest is inside the existing
90 ly exclusion. All surviving keys, the exact per-cell filters, worker
jobs, ranking and order stay the same. The opening makes 2,176 depth
forks, down from 4,941. It still reads 1,611 depth cells, submits
1,404 worker jobs and displays 7,152 stars. The complete ordered
projected records at Sol and the negative HYG edge have the same
SHA-256 as the base, including positions and the inputs to colour
and brightness. No camera, parallax, mark, view readiness, rendering,
travel or worker API change. The Observatory batch worker stays lazy.

## Evidence

All logs, original PNGs, traces and diagnostics remain under
`/home/user/m8-w3` on `bx_95c74j8b`. No public host. Commands below
run in `/home/user/tgu` on Boat with Node 24 and pnpm 10.34.5.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec eslint src/universe/{catalogue,skyDepth}.ts tests/m8-sky --max-warnings 0
sfw pnpm exec prettier --check src/universe/{catalogue,skyDepth}.ts tests/m8-sky
sfw pnpm exec vitest run tests/m8-sky tools/catalogue.test.ts tools/universe/ src/flight/sky.test.ts src/universe/ tests/m5-{travel,route,binary-flight,pairs} tests/m6-destinations tests/m7-{stars,nebula,owner}
sfw pnpm run build
node tests/m8-sky/startup.ts "$HOME/m8-w3/repeat"
```

- Frozen install 0.62 s, scoped lint 0.92 s and formatting 0.88 s.
  The suite passed 176 tests in 18 files in 4.34 s including the
  10,000-seed formation check, signed cells, aliases, cancellation
  of all four pending reads, late results, same-voyage retry,
  disposal, binary flight and Observatory regressions. See
  `{frozen,lint,format,suite}.log`, `base-hashes.log` and `early.log`.
- Strict app, worker and Node TypeScript plus production build passed
  in 19.61 s. See `final-build.log` and `baseline-build.log`.
  Both report the existing Vite large-chunk warning. An earlier test
  helper used ES2024 Promise.withResolvers. Preserved the type error
  in `first-ts2550.log` and replaced the helper with ES2023 promises.
- Browser runner with Playwright 1.66.0 and fresh Chromium processes,
  software WebGL2, cross-origin isolated loopback Vite preview of dist.
  Visit `/` without saved settings. Check the existing sky submission
  before the existing flight-ready mark, full image contrast in the
  centre, and a real click or tap through Flights. The mark's detail
  `ready: false` means the renderer submitted the field during the
  hidden warm-up. No probe code enters the game. Candidate run 65.05 s.
  Original PNGs and JSON are in `base/` and `final/`, with
  `base.log` and `final-cold.log`.

| Fresh start, ms since navigation | Base frame ready | Candidate sky submitted | Candidate frame ready |
| --- | ---: | ---: | ---: |
| Desktop High 1280×720 1 | 1745.18 | 1131.77 | 1180.60 |
| Desktop High 1280×720 2 | 1728.26 | 1131.84 | 1187.07 |
| Desktop High 1280×720 3 | 1230.54 | 1144.77 | 1173.88 |
| Compact Low 390×844 touch emulation | 1952.95 | 1949.43 | 1976.09 |

The ordinary desktop median went from 1728.26 to 1180.60 ms. Touch
was 23.14 ms slower on its single comparison. These runs include
concurrent Earth uploads, compilation and software rendering. The
size of the desktop difference cannot be attributed to the sky alone.

### Where time went

For three separate instrumented desktop starts per revision the
observer recorded Worker posts, replies and calls to terminate. The
base used the same navigation and instrumentation with less strict
post-run assertions. `compare.cjs` checks both sets against the same
counts, revision, nonzero HYG transfer, mark order and worker retirement.
Repeat with the profile leg of the startup script. For additional
pairs, `artifacts/m8-w3/paired.ts` accepts a fresh output path and the
dist path, using only that leg. Additional runs were candidate, base,
base, candidate. See `compare.log`, `base{,2,3}/profile*.json`,
`final{,2,3}/profile*.json` and the retained `base-dist/`.

| Desktop profile, median of three in ms | Base | Candidate |
| --- | ---: | ---: |
| HYG response end to first star job | 44.70 | 27.40 |
| First job to last worker reply | 89.64 | 89.92 |
| HYG response end to last worker reply | 134.33 | 117.32 |
| Last reply to sky submission | 773.55 | 726.96 |

The first interval includes authentication, inflation, indexing,
stencil and plan. Its three values went from 62.96, 42.86, 44.70 ms
to 26.29, 27.40, 32.72 ms. It measures elapsed time across yields.
Worker turnaround stayed similar. Every profile retired the map and
star workers after a synthetic non-persisted pagehide. The largest
remaining gap overlaps Earth and GPU preparation. SwiftShader also
reported long tasks over one second just after flight-ready. A
successful menu action does not establish native input latency.
No native GPU, hosted fast-network, wire budget or device pass is
claimed here. W1 and W10 received timings and the worker paths.

### Travel and generation

```sh
sfw pnpm exec playwright test --config tests/m5-flight/playwright.config.ts --project desktop --output "$HOME/m8-w3/roundtrip"
node tests/m5-canonical/voyage.mjs
node artifacts/m8-w3/neighbourhood.probe.mjs
```

- Desktop production journey passed in 141.19 s. Sandbox seed 0,
  Sol → gen/1/0,10,0/1 → save → reload → Sol. Checked Ran,
  binary preview, cancellation at review, fare, actual jumps,
  cooldown, companion and history. Submitted 7,171 → 8,407 →
  8,407 → 7,171 stars. Fuel display 18,000 → 17,833 → 17,667 kg.
  No page errors. See `roundtrip.log` and `roundtrip/*/receipt.json`
  alongside the original PNGs. No phone round trip was attempted.
- The canonical voyage check passed in 9.57 s across Chromium
  160.0.8195.19, WebKit 27.2 and Firefox 162.0 on Linux. The
  neighbourhood probe passed in 6.98 s on the same engines, including
  reversed visits, 4,049 observed records, 656 destinations and hidden
  navigation cancellation with zero jobs running, queued or failed.
  These are module tests. The latter exercises the local stencil.
  The production test and new field hashes exercise the deep search.
  See `canonical.log`, `neighbourhood.log` and `neighbourhood/`.
  The sandbox copy of tools/universe/neighbourhood.probe.mjs changes
  only the screenshot destination to preserve older evidence.
