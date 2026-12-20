# Long flights and Railway isolation

## Reproduction

Use a clean production build on Boat with the pinned dependencies and
the system Google Chrome. Run the ordinary [control](../../../tests/m8-endurance/flight.pw.ts)
in a fresh browser for each result.

```sh
sfw pnpm install --frozen-lockfile
pnpm run build
LIBGL_ALWAYS_SOFTWARE=1 ENDURANCE=control xvfb-run -a \
  node_modules/.bin/playwright test -c tests/m8-endurance/playwright.config.ts --workers=1
```

Chrome 151.0.7922.108 used Mesa llvmpipe at 1280 × 800, High, WebGL2.
After the survey and burn, three full Observatory visits over 90 seconds
precede 600 main-isolate observations, one each second. Ten more visits
include the camera changes, black hole, Sun and return to flight. The
[existing calculation](../../../tests/m8-endurance/heap.ts) compares the
means of the first and last two minute minima and fits a line through
all ten minima. The limits are 2% growth and 0.2% per minute.

## Diagnosis

The original `229ea1f6` failed both limits on this run. The endpoints
were 17,741,960 and 18,263,146 bytes, up 2.9376%, with a 0.4284% per
minute trend. It finished with the original live GL counts, one canvas,
two workers, 13 of 14 contexts retired and no page errors.

A separate diagnostic took V8 snapshots after the warmup, midway and
at the end. Compiled code grew by 747,424 bytes, ordinary objects by
3,580 bytes and closures by zero bytes. The difference in collection
timing rules out using those numbers to adjust the control. Raw snapshots
stay off the distribution path.

## Changes and trials

The first change, `89acf462`, verifies the SHA-256 of the HYG transfer on
repeat station views without decompressing, indexing and projecting 4,049
rows to throw away. The telescope still checks its other inputs. This
alone failed the control at 3.4640% growth and 0.5444% per minute.

An exploratory build on a local patch of `229ea1f6` also retired idle
cell groups, catalogue indexes and the previous generation plan. It passed
at −0.2285% growth and 0.0344% per minute. The raw revision for this run
is the base of the patch. Only clean builds count towards repeatability.
The integrated version also protects in-flight shared reads. The same
eye can reuse its full, frozen field. A different eye can rebuild the
lookup tables from previously authenticated records without a new fetch.
Unit tests compare the complete ordered field against the opening and
drift digests and exercise a navigation lookup with an earlier star.

The two independent stock runs on `f59e5826` passed, with 1.0625% and
0.3104% growth and slopes of 0.1660% and 0.1317% per minute. Both halves
of the extended `516e7ec4` run passed. The second half followed the cache
release and measured 0.6408% growth at 0.0703% per minute. The
[minute minima](endurance.csv) include the two failed trials and the
exploratory patch. Context and DOM columns describe the end of the
whole flight, including for the two rows of one continuous run.

At `9337fc33` a closed Observatory also gives up its private field after
five idle minutes. The focused desktop and phone tests each checked
8,281 retained stars on a quick return, zero after expiry and a fresh
8,281 on the next visit. The pilot returned to the original Earth flight.
These lifecycle tests advance the browser clock and collect no heap scores.

```sh
xvfb-run -a node_modules/.bin/playwright test \
  -c tests/m8-telescope/playwright.config.ts -g 'closed telescope' --workers=1
```

The continuous diagnostic extends a private copy of the driver to 20
visits over 1,200 seconds and doubles the sampling window. It feeds each
consecutive 600-sample block to the original trend function with a time
origin at the start of that block. No further warmup, navigation, forced
collection or resetting of the flight intervenes between blocks.

## Deployment check

The [Railway probe](../../../tools/check-railway.ts) takes the public
HTTPS origin and the full revision Railway deployed.

```sh
node tools/check-railway.ts https://thegreatunknown.up.railway.app/ "$deployed_sha"
```

The original service omitted the isolation headers. The probe failed on
the document's missing opener policy. It requires the entire preview
policy on both entries, the real worker modules and their 304 responses.
The page and a worker must exchange a shared buffer and read back 42.
The positive loopback rehearsal used an ephemeral HTTPS certificate on
Boat. The public probe uses the normal browser trust store.

Railpack detects this Vite site and accepts the root
[Caddyfile](../../../Caddyfile) in its [static deployment step](https://github.com/railwayapp/railpack/blob/main/core/providers/node/spa.go).
No new runtime dependency is needed. A local attempt to obtain Caddy
with `sfw apt-get download caddy` on Boat returned HTTP 405. APT is
outside Socket Firewall Free coverage. The install stopped there.
