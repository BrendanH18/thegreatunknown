# M8 · Cold delivery through the cockpit

W10 branch `feat/w10/m8-finish` starts at
`3e80dd55db9d65277f756a61a1cdd1b7469bd429`.
The tested source is `fe419ef1bc34018cdc4aa71f26bc42c7322999c2`.
The following commit adds only this handoff.

## Collection boundary

On the ordinary 1280 × 800 High flight the Earth decoder handles one job
at a time. Finishing the two document downloads does not establish that
the decoder has even requested the lights map. The probe now waits for
the host to see both 8K requests and finish every outstanding response
before inspecting workers. The lights request follows the day mip chain.

The 30 s collection deadline covers the host check and fresh reads of
the document, all live workers and the interruption flag. A growing
ledger or an unpaired response requires another complete read on the
same navigation. One positive completed timing covers one response.
Earth maps must come from the decoder. The entire final sample, including
shared uses and extra entries, goes to the unchanged cold profile checks.
The original navigation clock, opening mark, byte and time budgets,
cockpit controls, contrast checks and compact retry route are unchanged.
An interruption, crash or failed evaluation fails the run. No browser
restart or second navigation recovers a failed sample.

## Reproduction

On `bx_myeykjbm`, the exact pushed source was fetched into a fresh local
clone of the read-only `~/tgu`, checked out detached at
`~/w10-finish-verified` and checked for a clean tree. Node 24.22.1 and
Playwright 1.66.0 used the five preinstalled browsers. No browser CDN
or system package install was needed. Those downloads fall outside
Socket Firewall Free's npm registry coverage.

```sh
sfw pnpm install --frozen-lockfile
sfw pnpm exec prettier --check tools/perf/release/browser.ts tests/m8-release
sfw pnpm exec eslint tools/perf/release/browser.ts tests/m8-release --max-warnings 0
sfw pnpm exec vitest run tests/m8-release
sfw pnpm run typecheck
sfw pnpm exec vite build
export OUT="$(mktemp -d)/cold"
timeout --kill-after=12s 600s xvfb-run -a node tools/perf/release/browser.ts
```

The frozen install, formatting, lint, 10 focused tests, three strict
TypeScript projects and production build passed in 0.897, 0.733, 1.074,
1.999, 23.554 and 1.670 seconds respectively. Vite repeated its chunk
size warning. Four collection regressions cover an absent or unfinished
map, late timing publication, ledger growth during collection, decoder
ownership, repeated URLs with a shared use, failed reads and interruption.

## One production run on 16 December 2026

The command finished in 68.794 s with exit 0. Each clean context opened
`/` on the isolated production host at `127.0.0.1:4173`. All five submitted
7,152 stars, adopted the High scene, showed the 400 km HUD, consumed
fuel under thrust, cut thrust and switched to cockpit. The separate
390 × 844 Chrome touch context showed a visible failure when the imagery
was blocked and reached the cockpit after Retry.

Times below are milliseconds from navigation, rounded to 0.001 ms.
Early and later count actual HTTP responses. Wire bytes cover the early
set, including headers and promotions begun through the original mark.

| Engine | Backend | Ready | 8K day start | 8K lights start | Early | Later | Wire bytes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chromium 160.0.8195.19 | WebGPU | 1,236.080 | 1,173.815 | 1,803.605 | 17 | 3 | 3,473,894 |
| Chrome 151.0.7922.108 | WebGL2 | 2,039.825 | 1,976.075 | 4,439.545 | 18 | 3 | 3,474,766 |
| WebKit 27.2 | WebGL2 | 3,451.540 | 4,167.360 | 5,102.320 | 16 | 4 | 1,730,777 |
| Firefox 162.0 | WebGL2 | 2,153.900 | 2,144.340 | 2,903.940 | 17 | 3 | 3,473,894 |
| Edge 159.0.4402.55 | WebGL2 | 1,256.280 | 1,210.095 | 2,506.070 | 18 | 3 | 3,474,766 |

Recomputing all five profiles from the saved records matched the
originals. All 102 responses were unconditional gzip 200s. The 103
timings include a shared Firefox use. Each run recorded all five Earth
maps in the decoder. WebKit began both 8K requests after the mark.
Chrome reported `net::ERR_ABORTED` on day-4096.webp and lights-8192.bin.
Each had one decoder timing with status 200 and exact encoded/decoded
lengths of 440,225/446,838 and 893,324/911,601 bytes respectively.
The existing exception requires this proof and retains both events.
There were no page or console errors.

## Originals and limitations

All originals stay on this Boat under `~/w10-finish-evidence/`, with
separate directories named for the full source SHAs. The first pin
`a6663396e522bd14d44559871dd4d0d731f482c3` passed lint and nine tests.
Prettier flagged the indented expected-length expression. The follow-up
reused the request path, added the deadline regression and returned
interruptions immediately. The intermediate format and focused checks
are in `preflight/`.

The lead's earlier `34f7b23e` Firefox crash during worker evaluation and
WebKit's missing lights timing remain recorded in the task card at
`de4daba4d3021bc504e59f374362ffe83e0187df`. The collection order avoids
inspecting a worker still decoding the large day texture. It does not
establish the cause of that Firefox crash. These are Linux software
graphics checks. Native hardware acceptance remains open.

The final SHA directory holds the command logs, `browser.exit`,
`audit.mjs`, `audit.log`, `SHA256SUMS` and `cold/`. The audit runs via
`node --input-type=module < "$logs/audit.mjs"` from the verified clone,
with `logs` set to that directory, `PIN` exported as the tested SHA and
`OUT` exported as `$logs/cold`. All five JSON files and seven
native-resolution PNGs passed checksum verification. No evidence was
transferred. The original clone and both detached checkouts were clean.
No active test or browser process or listener on port 4173 remained.

`boat stop bx_myeykjbm --exact` completed without force at
21:15:46.117 UTC under `stop_b545c28e5b4282a6`. Boat reported stopped.
`boat snapshot latest bx_myeykjbm` and `boat info bx_myeykjbm` confirmed
generation 370, `1b2bf1db-1abd-430f-9e2d-30c494c2afb3`, completed and
verified at 21:15:46.077 UTC.
