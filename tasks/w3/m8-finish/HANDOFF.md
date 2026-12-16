# W3 · Reopening the Observatory

Private branch `feat/w3/m8-finish` starts at
`2757a7192dc9fb8e348e4d1ec111c96c0f136a6f`.
The first host and checker pin was `b3cc2e61345aaa9e07b5025bfd9c8d2eae9aded8`.
The host is unchanged since `bc78457efb2b7758f5be70f78d2c94332aea45eb`.
The journey is at `fdc9727015c7f2c4f7fe315ec1d725d29170997f`.
Final source `37d9f49a9b26ac32003ef3c7f1295b2e604a219b` adds only
the requested public proxy checks on top of that journey.

## Release contract

At startup the release server verifies the full inventory and precomputes
a quoted SHA-256 digest of each selected wire representation for
`/catalogue/hyg-4.4.bin`, `/lens.bin` and `/v1.r32f`. Each gets
`Cache-Control: private, no-cache` with `Vary: Accept-Encoding`.
A browser can store the bytes locally and must ask the server before reuse.
A matching GET or HEAD receives 304 with no body. A different representation
or changed content gets 200 with its current tag. A normal HEAD has the
selected length and no body. Tags are public content digests shared by
every client. No user or session inputs enter them.

HTML, all other fixed paths and errors stay no-store. Hashed assets keep
their immutable policy. No client code, device measurement, worker,
Vite, package or deployment changes. The host stays within the existing
staging list. The checker recomputes expected tags with the production
gzip settings and tests both variants after comparing every public file.

## Reproduce on Boat

Run in a clean detached checkout with the preinstalled browser engines.
Use fresh output directories and run the servers sequentially.

```sh
sfw pnpm install --frozen-lockfile
scope="tools/host.ts tools/check-host.ts tests/host.test.ts tests/host-https.ts tests/m8-revisit"
sfw pnpm exec prettier --check $scope
sfw pnpm exec eslint $scope --max-warnings 0
sfw pnpm exec vitest run tests/host.test.ts src/flight/device.test.ts tests/m8-release tests/perf
sfw pnpm run build
OUT="$HOME/revisit" node tests/host-https.ts --local --revisit
node tests/host-https.ts --local
OUT="$HOME/cold" xvfb-run -a node tools/perf/release/browser.ts
```

## Evidence and failed attempts

Originals remain under `/home/user/m8-revisit` on `bx_95c74j8b`.
The release checkout was cloned from the existing read-only `~/tgu`
and detached at the pushed revision. Node 24.22.1 and pnpm 10.34.5.

- `pin/` has the early TLS check and the failed Prettier check on
  `tools/host.ts`. The next pin fixed this wrap. `candidate/format.log`
  flagged two lines in the new journey, fixed at `baad8689`.
- `trial/revisit/` preserves the failed game run on `bc78457e`.
  Playwright's `ignoreHTTPSErrors` allowed navigation but Chromium
  sent all 12 requests without conditions. `trial/cache-probe.log`
  compares two normal fetches per file on that same release. Ignoring
  certificate errors produced 200 each time. Pinning just the local
  fixture's ephemeral public key gave 200 then 304 for each, as did
  loopback HTTP. The new Chromium journey uses the pin without changing
  any trust store. The fixture never writes the key to disk.
- `stable/` contains logs for `fdc97270`. Frozen install, scoped
  Prettier and ESLint, 59 tests across six files, all three strict
  TypeScript checks and the production build passed. Vite retained the
  existing large-chunk warning. Tests cover a same-length replacement
  and an unchanged file across two snapshots, conditional HEAD and GET,
  weak and list inputs, encoding changes, access errors, and device
  and delivery accounting.

## Repeated game downloads

`final/revisit/report.json` and the four original PNGs record a normal
Chromium 160.0.8195.19 session with SwiftShader WebGL2, 1280 × 800 and
the browser cache enabled. Open the real game over loopback HTTPS,
choose Flights → Observatory, switch to Nebula and back to Black hole,
close and reopen, return to the original flight and visit Flight lab.
All four views reached ready with contrast in the centre. The black hole
retained its enhanced colour caption. No page or console errors.

| Step | Catalogue | Rays | Colour | HTTP response bytes |
| --- | --- | --- | --- | ---: |
| Flight | 200 | — | — | 147,115 |
| First black hole | 304 | 200 | 200 | 2,610,040 |
| Nebula | 304 | — | — | 666 |
| Retarget black hole | 304 | 304 | 304 | 1,998 |
| Reopen | 304 | 304 | 304 | 1,998 |
| Flight lab | 304 | — | — | 666 |

Counts cover only the three files. The release socket measured HTTP/1.1
response headers and bodies upstream of TLS. Three full transfers use
2,756,489 bytes. All nine repeats had the original tag and zero body.
Flight lab reported “cold load unverified” on this reused context.
Resource Timing showed 300 transfer bytes for 146,395 encoded bytes
on the catalogue. No fresh-context or network attestations were made.
All 12 origin records matched `stable/revisit/report.json` exactly.
The local CLI waiting for the last run exited with 143. The process
on Boat continued to completion. The shell recorded success in
`final/steps`, the full report was written and a separate assertion
compared both records before shutdown.

## Hosted proxy

At the lead's request the checker at `37d9f49a` ran from the ignored
artifacts directory against the lead's temporary HTTPS preview and a
clean detached build of `34f7b23ed56700868aeff128b23026d4b27a77e7`.
See `proxy/checker1.log` and `combined/artifacts/w10/flight-host/hosted/`.
Chromium, Chrome and WebKit each matched all 58 decoded files over
TLS 1.3. All six stale GETs per engine returned 200 with exact bytes.
All six retries with the received validator returned 304 and no body.

The proxy delivered gzip with the strong gzip digest and identity with
the weak form of that same digest. Only a remote identity response can
use this alternative to the exact strong tag. The checker validates a
200 against the known digests before reusing its tag. A 304 must return
the same tag. Local checks still require distinct strong tags for both
variants. The lead owns deployment and preview lifetime.

## Final release checks

At `37d9f49a` the frozen install, scoped formatting and lint, all 59
focused tests, strict application, worker and Node types, production
build and TLS checks passed again. See `final/` and
`release/artifacts/w10/flight-host/tls/`. The loopback checker matched
all 58 files and verified six cross-variant HEAD responses and six
matching GET responses in each of Chromium, Chrome and WebKit.

The existing five-browser release probe and Chrome touch recovery passed.
Every cold start received one unconditioned 200 for the catalogue
(147,115 HTTP response bytes). Neither optical table loaded by first play.
The measurements include decoder traffic and response headers. The
limit is 15,000,000 bytes. See `final/cold.log` and `final/cold/`.

| Browser | Software backend | Wire bytes | Flight ready, ms |
| --- | --- | ---: | ---: |
| Chromium 160 | WebGPU | 3,473,224 | 1,486.60 |
| Chrome 151 | WebGL2 | 3,474,096 | 2,461.19 |
| WebKit 27.2 | WebGL2 | 1,730,107 | 4,018.58 |
| Firefox 162 | WebGL2 | 3,473,224 | 4,185.54 |
| Edge 159 | WebGL2 | 3,474,096 | 2,953.16 |

Chrome signalled `net::ERR_ABORTED` for the 4096 and 8192 Earth lights.
The existing probe matched each to its unique completed 200 decoder
timing with both sizes verified. Both warnings remain in the log.
No budget or measurement code changed.

These runs establish delivery on software graphics. Native hardware and
timing over a real player connection remain unverified. Eviction, disabled
caching and forced reloads can still require a full response. Normal
revalidation saves bytes while retaining a server round trip and the
existing client verification and decoding work.

## Shutdown

Both detached checkouts and the original repository were clean. No test
browser or server remained. The exact stop of `bx_95c74j8b` completed
unforced at 21:05:54 UTC on 16 December 2026. The latest snapshot
completed and verified at generation 2855
(`b3b37e65-07fd-4196-9fb3-172364d10cd2`). All originals remain on Boat.
