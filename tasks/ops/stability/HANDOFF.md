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

At `9337fc33`, the stock `ship1` control passed at 0.8924% growth
and 0.1854% per minute. The two consecutive windows of `final-long`
passed at 0.4547% and 0.4268% growth, with respective slopes of 0.1331%
and 0.0231% per minute. A separate snapshot run found 682,772 bytes of
additional compiled code, 290,504 fewer bytes in arrays and 57,996
fewer bytes in objects. Closure size was unchanged.

## Earth map handover

Two more stock trials on `9337fc33` stopped at the graphics check
after 14 samples each. The first return to flight in `ship2` still
had 117 buffers and 18 textures. In `ship2-repeat` it had 117 and
19. The next three returns in each trial held 114 and 17. Both trials
failed before a heap score was available. Their CSV rows show the last
checkpoint and leave the heap fields empty.

Holding the full 8,192-pixel day map across the first visit reproduced
the compact globe at 370,790,345 bytes. Releasing the request brought
the next two returns to 313,415,250 bytes. The 57,375,095-byte drop
matches the two compact mip chains (55,924,055 bytes) and sphere
geometry (1,451,040 bytes). All these changes preceded the idle timer.

At `5594ec9d` the compact globe can use the transfer path already
available to a paused distant Earth. To isolate this case, hold the
full day map until the flight is paused with compact Earth visible.
Release the request and count scene draws until full detail. The
original build took 56 draws in both trials (4.86 and 4.85 seconds).
The patched build took one draw in both trials (2.90 and 3.31 seconds).
Two clean repeats took one draw each (3.33 and 3.31 seconds). All stayed
under the upload cap. The overlay reports the last draw's allocation
ledger. A camera switch after submission confirmed zero overlap and
313,415,250 bytes in each case. An initial probe that did not change
camera timed out waiting for that ledger to refresh on a frozen view.
Slow delivery can still put the first checkpoint before promotion.

The exploratory `transfer` trial used the renderer patch on `9337fc33`.
It kept 114 buffers and 17 textures through all 13 returns. Two Chrome
responses arrived at 255.012 and 315.234 seconds for sample slots 254
and 314. The original control rejected the incomplete series. All 600
responses are preserved without a score or substituted samples.

The two clean controls on `5594ec9d` passed. Their endpoint changes
were −0.1135% and −0.9396% and their slopes were 0.0574% and 0.1007%
per minute. Both finished with one canvas, two workers and 13 of 14
contexts retired. Each return had the same live WebGL counts. The two
windows of `flight20` passed at 1.4984% and −0.7099% growth, with slopes
of 0.1889% and −0.0332% per minute.

The flight overlay at `967b0f52` now reports the active Voyage's
`cacheTrims` alongside its star count. On desktop and phone, the test
above observed zero retirements after the first visit and one six
minutes later while the reopened Observatory still held its field.
Four more minutes cleared the separate station field. Reopening restored
all 8,281 stars without a second flight retirement.

The longer `trims20` run on the same revision also recorded these
two counters in the flight overlay without advancing the clock. The
flight released its lookup data once, between the seventh and eighth
returns, and stayed at one retirement. All 23 returns showed 8,281
station stars. The two windows passed at 0.3932% and −0.6849% growth
with slopes of 0.0806% and −0.0748% per minute.

### Camera and capture checks

Desktop captures at 1280 × 800 show the compact globe, the first full
globe and the cockpit on `229ea1f6` and `967b0f52`. The flight remained
paused and the controls stayed in place. The paired test measured 56
draws and one draw respectively. On the 390 × 844 layout, both builds
correctly kept the compact globe. The first script timed out expecting
an 8,192-pixel map there. A mobile-specific check confirmed Low quality,
no full-map request, no overlap and a working cockpit switch.

These separate regressions exercise cancelled and completed photographic
zooms from lunar orbit. Both passed on `967b0f52`, with 71 transfer-only
slices on the phone layout and 18 on desktop, zero upload misses and no
map failures.

```sh
xvfb-run -a node tools/perf/flight50/still.mjs dist captures/phone gl low zoom
xvfb-run -a node tools/perf/flight50/still.mjs dist captures/desktop gpu high zoom
```

## Closing an instrument

Three stock runs on `967b0f52` reproduced variability between hosts.
`stock-d` and `stock-e` passed. `stock-c` failed with 7.0787% growth
and a 0.8287% per minute slope. Its tenth minute never went below
19,994,420 bytes. The previous nine minima ranged between 17,379,860
and 18,174,092 bytes. Graphics counts remained stable throughout.

The last checkpoint in `stock-c` had 746 DOM nodes and 384 listeners.
That is about what Chrome reported immediately after each visit. Both
passing runs ended with 563 nodes and 331 listeners. The readings do
not show a growing count per visit or tell us exactly when the browser
collected garbage. A separate allocation sample found substantial
temporary work in the lens atlas and sky. Sampling changes timing and
cannot provide an endurance score.

The closed dialog could still reach the last instrument through its
legend and directly assigned handlers. At `d95ed379` both the opening
and active dialogs detach those handlers on disposal. The deck releases
the legend and children. Once initialization and cleanup settle, the
graphics owner drops the renderer promise, renderer, context, device
and monitor. An old graphics handle rejects a new request. Both desktop
and phone tests held the old dialog and buttons across close and found
no attached dialog, canvas in the retired tree or active click handler.
All four telescope checks passed, including capture and failed-load
recovery.

## Release controls

On `d95ed379`, three fresh runs of the unchanged control passed on
separate Boat machines. They include a repeat on the machine that
failed `stock-c`. Each measured 600 samples with no forced collection.
All three finished with 563 nodes, 331 listeners, one canvas and two
workers. The live WebGL counts stayed constant on each return and 13
of 14 contexts were retired. The [full results](endurance.csv) include
all failed and interrupted trials.

| Run | Heap growth | Trend per minute |
| --- | ---: | ---: |
| closed-a | −0.2039% | 0.0255% |
| closed-b | 0.1145% | 0.0670% |
| closed-c | −0.3103% | 0.0691% |

The first extended attempt on the same production code, `closed20`,
failed. A request at 269.100 seconds took 2.617 seconds. Two responses
landed outside their one-second slots. Over the same minute the
flight's dropped-time counter rose from 0.700 to 3.033 seconds. The
cause of this stall is unknown. The last reading before the stall,
16 seconds earlier, already showed one cache release. There were no
further releases. The run finished all 23 returns with one live
context. Its last 600 readings alone were complete, at 0.3314% growth
and 0.0256% per minute. The CSV marks the entire trial incomplete.

Two fresh 20-minute runs followed, first on the same machine and then
on a second one. All four windows passed. Neither flight missed a
second. The longest heap requests took 20 ms and 17 ms respectively.
The largest rise in dropped time between two returns during sampling
was 0.067 seconds in each flight. The earlier stall did not recur.

| Run | Minutes | Heap growth | Trend per minute |
| --- | --- | ---: | ---: |
| repeat20 | 1–10 | −0.4620% | 0.0050% |
| repeat20 | 11–20 | 0.2192% | −0.0073% |
| verify20 | 1–10 | 0.2431% | 0.0678% |
| verify20 | 11–20 | 0.9492% | 0.1038% |

Both flights released the sky lookup data once and showed 8,281
station stars at all 23 returns. Each retired 23 of 24 contexts and
finished with 563 nodes and 331 listeners. A separate system sampler
recorded the host clock and CPU, memory and I/O pressure from partway
through the second and first minutes respectively. It did not change
the browser, scoring or driver. These Linux software graphics results
cannot establish collection timing or native device performance.

### Automated checks

The release build passed format, lint, type checks, 390 browser tests,
all four telescope tests, graphics recovery and cold starts in Chromium,
Chrome, WebKit, Firefox and Edge on Linux. Two map replacements each
took one scene draw with the current view paused. At `cda97749` the
viewport test also turns away while loading and confirms transfers
stop until Earth becomes visible again. Removing the visibility check
in a scratch run made that assertion fail.

The default unit suite ran 2,264 tests with two optional tests skipped.
The expanded suite passed 2,273 tests across 232 files. It adds seven
lunar departure cases, a rejected-departure test and a read of the
published Earth detail file.

```sh
CORRECTION_SWEEP=1 EARTH_DETAIL=public/earth-detail.bin pnpm run test
```

The HTTPS rehearsal passed on both entry points. A separate Chrome
check flew a short burn, surveyed Earth and visited the black hole
and Sun twice. Each return restored the flight. Chrome's network
events showed the original 200 responses and revalidated 304s for
the catalogue and both lens tables on the local release server.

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

### Public worker revalidation

The deployment of `be12888c` passed the policy check for both documents,
including conditional requests. All four optical files matched the
build byte for byte and carried the expected headers on 200 and 304.
Chrome completed a burn, survey, two visits to the black hole and Sun
and both returns to flight. The gameplay page and its worker passed
the shared-memory check.

The probe failed at the first worker 304. Requests with identity
encoding to the decode, skyBatch, stars and terrain workers reproduced
the same pattern. All four 200 responses had the five policy headers.
Every matching `If-None-Match` request returned a 304 with `x-cache: HIT`
and none of the five. [Railway's conditional requests](https://docs.railway.com/networking/cdn#conditional-requests)
explain why an edge hit skips Caddy and returns only cache metadata.

The follow-up uses a [Caddy substring matcher](https://caddyserver.com/docs/caddyfile/matchers#path)
for Vite's `.worker-` names. Private caching keeps these versioned
scripts in the browser while Caddy answers conditional requests.
ST-4 found that the first rule could cache a missing worker. The
[response matcher](https://caddyserver.com/docs/caddyfile/directives/header)
now limits the rule to 2xx and 304. The static check failed on the
unguarded rule and all 29 server tests passed after the change. The
expanded suite passed 2,274 tests. On a temporary HTTPS fixture the
browser probe passed the intended policy and rejected both a missing
private directive and an immutable 404. This fixture tests the probe.
Railway runs the actual Caddy configuration.

Rerun the HTTPS probe against the deployed commit. Check a fresh GET
and matching conditional GET for each emitted worker with identity and
gzip encoding. Both responses must carry the policy and allow private
caching. The missing worker must return 404 without a long lifetime.
The worker URLs are unchanged, so a pre-deployment edge entry may
answer until it expires. Verify the original URLs after expiry.
The worker change leaves the gameplay bundle, optical revalidation and
endurance driver untouched.

Railway served `589e10ae` on 20 December. Its startup log showed Caddy
adapting and serving the configuration without an error. At 12:29 UTC,
the gzip requests passed but the uncompressed requests still hit edge
entries aged 6,432 to 6,447 seconds. Their 304s still lacked the policy.
At 12:42 UTC we repeated the probe on the same URLs without a cache
buster. All 16 worker responses (four names, two encodings, 200 and
304) carried all five headers and private immutable caching. The
responses were dynamic and the bodies matched the build. A missing
worker returned 404 without a long cache lifetime.

Both `/` and `/?selftest` passed on 200 and 304. Each reported the
deployed revision and exchanged the value 42 with an isolated worker
through shared memory. The four catalogue and optical assets also
passed on both statuses. Chrome completed a burn, survey, camera
changes, black hole and Sun observations, and two returns to flight.

### Public flights before the idle catalogue change

Two additional Chrome flights on `be12888c` used the same control with the
Railway origin and no local server. They are separate from the initial 30 local trials.
In the first, the compact Earth retired after the first checkpoint.
Resource use fell by 57,375,095 bytes, from 117 buffers and 18 textures
to 114 and 17. The graphics assertion stopped the run after 14 samples.

The repeat captured 600 on-time readings and 13 visits with stable
graphics counts, one canvas, two workers and no errors. The endpoint
means were 17,913,390 and 18,139,620 bytes, up 1.2629%. The fitted
trend was 36,247.49 bytes per minute, or **0.2023% per minute**.
That misses the 0.2% limit. Keep the result alongside the local passes
and investigate the margin separately from the Railway cache change.

On `589e10ae` the hosting policy changed and the gameplay code stayed
the same. A fresh public flight completed 600 on-time readings and 13
visits with one canvas, two workers and no errors. Endpoint means fell
from 18,174,382 to 18,140,426 bytes (−0.1868%). The fitted trend was
+0.1051% per minute. Both limits passed. The difference between these
flights shows why a single passing result gives limited evidence of
stability. Neither run includes the idle catalogue fix.

## Idle catalogue follow-up

Closing the plan and its cell indexes still left the entire decoded HYG
table in memory. The resolved promise and the source records for the
published stars each held it in part. At `d1257462` an idle Voyage
releases the promise, table and lookup maps. It keeps the immutable,
authenticated 146,332-byte gzip image and can reopen it without another
network transfer. The first subsequent query pays the decode cost.
Concurrent queries share that work. For synchronous system formation,
retain the private component and spectrum evidence only for possible
observed dwarfs. Keep the usual identity check for every star.

On Boat, compare two unscored Chrome flights using the same controls
and graphics backend as the ten-minute run. Make six visits at one-minute
intervals, starting at zero. Collect V8 snapshots 18 seconds after the
scheduled start of visits four, five and six. Count the objects that have
all four properties `spectralClass`, `position`, `hyg` and `estimateBasis`.
This count includes records outside the 4,049-row flight catalogue.

| Revision | 198 s | 258 s | 318 s | JS heap after the last snapshot |
| --- | ---: | ---: | ---: | ---: |
| `589e10ae` | 4,050 | 4,050 | 4,050 | 17,328,112 bytes |
| `d1257462` | 4,050 | 4,050 | 656 | 16,802,036 bytes |

Both flights reported a single idle release at the final checkpoint.
The flight field stayed at 7,152 stars and the station at 8,281 in
both runs. Snapshots affect collection, so these figures describe
retained objects and cannot substitute for a scored flight.

The new checks failed on the previous build and passed after the fix.
They exercise an issued primary and an observation-only binary, reject
a copied star, rebuild from one handover after the input is overwritten,
share concurrent reads, recover from an interrupted decode and dispose
the cell store during another read. The existing ordered field digests and
the comparison of all 4,049 catalogue entries still pass.

A separate Node diagnostic requested the whole catalogue and Ran
concurrently eight times. It retired the store between reads and checked
weak references to the array, Ran and the last record. All eight arrays
had the same digest. All 24 weak references cleared and the transfer
count stayed at one. This diagnostic requested collection explicitly.
The scored Chrome flights leave collection to the browser.

Formatting, lint, the production build, all three TypeScript configurations
and 2,275 expanded tests passed. The four desktop and mobile telescope
checks and four Chromium and WebKit navigation checks passed. The local
HTTPS rehearsal passed on Chromium, Chrome and WebKit.

Three new ten-minute controls at `d1257462` on different Boat machines
passed both original limits. All 1,800 observations arrived in their
one-second slots. The [record](endurance.csv) includes all minute minima.
Each flight kept 114 buffers, 17 textures, one canvas and two workers
through 13 visits. At the end 13 of the 14 contexts had retired.

| Trial | Endpoint change | Fitted trend per minute |
| --- | ---: | ---: |
| catalogue-a | −3.0149% | −0.3381% |
| catalogue-b | −1.9662% | −0.2414% |
| catalogue-c | −2.9231% | −0.4025% |

The continuous 20-minute diagnostic completed 23 visits and 1,200
on-time samples without a page error or change in live graphics counts.
It retired 23 of 24 contexts. The first window measured −2.3636%
at −0.2818% per minute. The second, entirely after the idle release,
measured −0.4862% at −0.0412% per minute. The one-time release lowers
the minima in the first window and can mask later growth. The second
window measures steady flight without that benefit.

ST-6 also checked source row lifetimes in isolation. Keeping the issued
field alive retained 655 of the 4,049 rows through five additional cycles,
and disposal released the rest. The follow-up test uses weak references
and [Node's object query](https://nodejs.org/api/v8.html#v8queryobjectsctor-options)
in Vitest only. Node 24 marks that API experimental. Keeping every source
row failed the observation-only assertion. Omitting disposal of the
reopening function failed the image assertion. Restoring the production
code passed the field tests three times.

ST-7 found that a shuffled test order could leave a short-lived
reference through the first V8 query. The lifetime test now allows
up to five event-loop turns, checking the same final counts. On Boat
the revision passed eight runs with shuffled tests (seed 1) and
detected each leak again in that order. Type checks, formatting,
lint and all 2,276 expanded tests passed at `1b948b7a`.
Only this test's timeout changed to 20 seconds. Neither the game nor the
flight measurements use the V8 query.

For release, confirm the deployed revision and rerun the public HTTPS
probe. Run the unchanged Chrome control in two fresh browser sessions
against the public game. Also run the continuous diagnostic so that a
whole window follows the idle release. Replace only the local server
and base URL in the Playwright configuration. Preserve incomplete trials
and report every completed measurement against the original limits.
