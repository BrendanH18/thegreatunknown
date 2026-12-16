# M8 · Flight and device evidence

Use the [release checklist](../m8-release.md) to build and reproduce
the integration. The ordinary route starts at `/`. The independent
measurement route starts at `/?selftest`. Each uses the same packaged
ship and flight renderer. The lab does not use a player's saved flight.
Its downloads stay local to the browser. The device tests are opt-in.

## Current decision

Ready for integration review. Performance acceptance remains open.
The controlled Linux observations below use software graphics. The
strict report reader requires evidence for ten device and test pairs
on one build. No native results or exceptions have been supplied.
Do not use a successful packaging or coverage command to claim a pass.
See [how to test a device](../../w10/MEASUREMENTS.md).

## Player and observer

- In ordinary flight, begin a survey with the lesson invitation still
  visible. At short heights the new information has priority. Start
  and Skip keep their hit areas. The status remains accessible. The
  practice burn explains its effect on the stock Moon course before
  the pilot arms it. A touch on a sound decision works while the mouse
  holds thrust. Escape during the first frame of a menu request can
  withdraw it. These are fixes to M6 observations.
- Opening Sol still submits the same 7,152 stars. The sky uses fewer
  irrelevant depth forks. Ordered sample hashes matched. The median
  from the catalogue response to the first worker request changed from
  44.70 to 27.40 ms in the W3 comparisons. The phone ready time went
  from 1,953 to 1,976 ms. The small differences in whole-flight times
  cannot establish a general speedup.
- The lab owns its renderer, ship, workers and control lifetimes.
  It retires the previous attempt before taking the next one. The
  calibration runs without a loaded flight. A native manual run begins
  on a fresh animation callback following preparation. It keeps every
  submitted interval. An interruption or invalid measurement is kept
  with its outcome. The reader checks the version, build, duplicate
  runs, actual workload, device description and available observations.
  A locally generated file is a report to inspect. Its device
  identity still needs separate verification.
- The scripted terrain test approaches the Moon from orbit and returns.
  It submits the actual quadtree and records changes in either direction.
  Earth Return exercises drag, support and landing separately.
- Renderer timestamps arrive asynchronously. The W2 flight probe
  collected 12 results from 36 WebGPU passes and 12 GL results. Hiding
  the GL timing extension yielded zero. Missing observations remain
  unknown. Lighting, atmosphere, sky, terrain, HUD and interaction
  costs remain present in the scene.
- The image worker reports the navigation-relative starts of map
  requests. Count the whole delivered response if started by the
  interactive mark, even for the higher-resolution promotion. The
  server counts wire bytes including headers. Timing transferSize is
  a distinct observation. Chromium on `622d1555` exported 3,468,658
  bytes, matching the observed 612,338 page and 2,856,320 worker bytes.
  CI exercises five browsers, measures timing and reports coverage.
  The native release command requires original reports.

## Lead evidence

- `e6f5203b` on bx_7tj4xc49, `~/m8-prove2-e6f5203b-logs`.
  Frozen install, formatting, lint, build, types, 1,672 unit tests
  with two skips, and 345 browser tests in 16.7 minutes passed.
  Inventory contained 58 files. Strict app and Node projects, notices,
  rendering and loopback HTTPS passed. The earlier `622d1555` run on
  bx_3dkm7mas exposed overlapping lesson geometry and slow browser
  timeouts. The 335 passes, three compact failures and seven Chrome timeouts
  remain in `~/m8-prove1-622d1555-logs`.
  The brief's one-pixel accessibility box now lies outside Start.
- The [flight evidence](../../../docs/evidence/m8-flight/README.md)
  identifies every image. On `94e1307e` a 390 × 844 manual run reached
  its deadline on the first host. It passed unchanged on bx_myeykjbm
  in 46.4 seconds, exported a v2 report and left no flight workers.
  The separate touch test stopped and restarted the exercise, then
  downloaded and re-imported both attempts. The high desktop mask
  exceeded the old 240 s suite timer. W7 completed the same assertions
  with the longer overall capture deadline in 266.9 seconds.
  Seven states per size all stayed below 15%. Peak coverage was
  14.588% at 480 × 320, 13.841% at 568 × 320, 10.264% at
  390 × 844 and 7.034% at 1280 × 800.
- `5a38dce1` on bx_c6syq6tv, `~/m8-optics-5a38dce1-logs`.
  The independent M7 optical review identified distracting dots
  off Jupiter's limb. The perfectly edge-on, zero-thickness mesh
  now skips drawing at exactly zero projected area. Oblique views
  and the ring shadow stay intact. The black hole caption identifies
  enhanced colour. Seven focused tests, desktop and touch stellar
  motion, both eight-target Observatory journeys and all five cold
  delivery profiles passed. The lead inspected five native-size
  captures. The callout wraps clearly on the phone. No stray ring
  dots are visible. Jupiter's sheared cloud texture remains stylised.

| Fresh browser | Backend | Wire bytes | Ready, ms |
| --- | --- | ---: | ---: |
| Chromium 160 | WebGPU | 3,473,149 | 1,323.36 |
| Chrome 151 | WebGL2 | 3,474,021 | 1,598.02 |
| WebKit 27.2 | WebGL2 | 1,730,032 | 1,685.24 |
| Firefox 162 | WebGL2 | 3,473,149 | 2,821.78 |
| Edge 159 | WebGL2 | 3,474,021 | 1,512.32 |

The table covers loopback delivery in the preceding build. WebKit
began its 8K promotion later. A fast connection on an actual product
device remains a separate test. Chrome events indicating a cancelled
map are reconciled against successful server delivery and the worker's
completed response, including the encoded and decoded sizes.

## Performance risks

On the raw software traverse, SwiftShader exceeded 50 ms at 32 of 33
changes over 406 measured frames. The worst adjacent submission gap
was 6.62 s and reported GL work had a median of 852 ms. The UI could
also reject an unstable refresh before the test. A separate graphics
run covered 422 frames, reached level 18 at 10 m with 34 of 34 patches
drawn, and retired all tracked resources on both visits. The two
2560 × 1440 originals inspected by the lead show distinct craters
from orbit and a continuous but soft close surface. This provides
no evidence that the physical Apple device target has been met.

On `622d1555` the ordinary Mesa endurance control with tests
`4223604e` missed both heap limits. After 90 seconds of fixed warm-up,
600 timely samples over 600.023 s gave means of 15,182,902 and
15,906,260 bytes in the first and last pairs of minute minima, a
4.764% increase. The fitted slope rose 125,459 B per minute, or 0.826%
of baseline. Limits are 2% and 0.2% per minute. An earlier Mesa run
measured 7.64% and 0.887% per minute. The SwiftShader sample series
also had late readings. All are retained. No forced collections,
interpolation or changes to either threshold were used.

Backing storage held steady. The final control released all 13
retired graphics contexts by natural collection. Two workers, 270
connected elements and one 315,104,978 byte live scene remained.
A separate V8 inspection observed 1,016,192 bytes of code growth
and 124,780 bytes of old space growth. This suggests an effect from
compilation. It does not explain every byte. No accumulating game
owner was identified. Treat this as a failed software observation
and an open risk for native endurance. The device protocol uses its
own prescribed workload and warm-up.

## Provenance and remaining work

The M7 material, spectral and Earth tables keep their original SHA-256
checks and credits. There are no new game assets or packages. The
offline NVIDIA package is a disposable diagnostic. It never goes in
the web bundle. It requires a separate lead rehearsal, review, hardware
evidence and billing verification. Its results cannot substitute for
any missing Apple or integrated graphics session. No device identifiers,
saves or owner records are required for packaging.

Use the exact release build for the [owner checks](../../w10/MEASUREMENTS.md).
Record missing coverage as unknown. Check the build shown in Flight lab
before combining results. Independent main approval, full release tests,
the public comparison and real hosted flights are recorded in
[progress](../../../PROGRESS.md) and the [review log](../../../reviews/LOG.md).
The owner still needs to judge M7's art and audible balance on their devices.

## Worker handoffs

- [Device flight](../../w1/m8-release/HANDOFF.md) at `f0387edcb0dd`
- [GPU timing](../../w2/m8-release/HANDOFF.md) at `4aea88e1989e`
- [Star catalogue](../../w3/m8-release/HANDOFF.md) at `bcc95880d16f`
- [Hardware rehearsal](../../w4/m8-release/HANDOFF.md) at `aa75b6aa7e46`
- [Terrain](../../w5/m8-release/HANDOFF.md) at `51513182756c`
- [Memory](../../w6/m8-release/HANDOFF.md) at `75f9984346c1`
- [Compact HUD](../../w7/m8-release/HANDOFF.md) at `1685e1bbe9c2`
- [Device reports](../../w8/m8-release/HANDOFF.md) at `956abc264281`
- [Input](../../w9/m8-release/HANDOFF.md) at `570b0cdd7984`
- [CI and browsers](../../w10/m8-release/HANDOFF.md) at `99b385e93968`

## Final integration for review

All ten finishing assignments are included. The following commit
identifiers refer to the corresponding private working branches.
The candidate itself has the reviewed M7 commit as its sole parent.
The new [original frames and captions](../../../docs/evidence/m8-flight/README.md)
identify their build and rendering tier.

- [Telescope input, deadlines and recovery](../../w1/m8-finish/HANDOFF.md) at `43abbbeb`
- [Optical textures and allocation](../../w2/m8-finish/HANDOFF.md) at `3365b89f`
- [Catalogue, lens and ray table revalidation](../../w3/m8-finish/HANDOFF.md) at `ef68561c`
- [Meadow, sunset and departure](../../w4/m8-finish/HANDOFF.md) at `9018d6f1`
- [Relief at the ringed world's terminator](../../w5/m8-finish/HANDOFF.md) at `0d6ba275`
- [Orbital propagation and heap control](../../w6/m8-finish/HANDOFF.md) at `7e0e298e`
- [Ship geometry and deferred material uploads](../../w7/m8-finish/HANDOFF.md) at `d13f8b7e`
- [Cockpit legibility in sunlight and umbra](../../w8/m8-finish/HANDOFF.md) at `1e684f56`
- [Moon draft and planner legibility](../../w9/m8-finish/HANDOFF.md) at `11c5a735`
- [Five-browser delivery and worker observations](../../w10/m8-finish/HANDOFF.md) at `eaab86a8`

### Flight and delivery

- The original integration at `2757a719` passed 345 browser tests,
  1,673 unit tests with two skips, strict types, build, format, lint,
  the renderer probe, notices, all three baked-file verifiers, inventory,
  TLS and both hosted tours. Recheck every gate on the new candidate.
- An earlier Firefox run on `34f7b23e` crashed. A second run sampled
  WebKit before its last worker entry arrived. The collector now checks
  for completed responses before reading the counters and refreshes
  incomplete snapshots. The Firefox crash has no confirmed cause.
  On `b2c3e249` all five browsers and compact recovery passed. The
  largest initial transfer was 3,474,768 bytes and the longest start
  was 2,522.71 ms. Reopening and revalidating over TLS
  also passed. The separate five-browser run on `fe419ef1`
  also passed. The software timing samples cannot certify a device.
- The three revalidated responses used 1,998 bytes total on HTTP/1.1
  loopback after the first 2,756,489 bytes. A separate hosted opening
  used 2,758,283 bytes and a repeat used 155. Cold delivery is measured
  separately. The earlier proxy check had assumed the origin validator
  would survive unchanged. Compare the actual representation returned.
- A first Observatory export could take longer than 15 s. The pilot now
  gets a progress notice and a further 30 s for completion. In a slow
  desktop WebGL2 run the original-size PNG arrived in 34.617 s. A stale
  capture after exit or retarget is still rejected.
- Both campaign journeys, Moon drafts and the four-burn Moon course
  passed at `bae1bfff`. The latter retained about 2,194 kg. At
  `824fc10e`, the interrupted High run left no valid receipt. The
  completed Slow run held support for 120 ticks, sampled six sunsets,
  restored the ship and climbed to 5.004 m under power, consuming
  46.565 kg. It logged no late requests or page errors.

### Endurance and remaining limits

The complete software run at `6ec15fc1` on bx_b9demucm included
both the optics and propagation fixes. All 600 bins were populated over
600.024 s. Heap minima increased from 15,093,880 to 15,840,158 bytes
(+4.944%). The fitted slope was 104,180 bytes per minute (+0.690%).
All 13 retired contexts were lost and only the live one remained
reachable. See `~/m8-lifetime1-6ec15fc1-logs/control` on that snapshot.

On `3e80dd55` an ordinary High flight stayed in orbit with surveys,
camera movement and ten visits to the cockpit. No panel was opened.
In 600 on-time samples the two-minute endpoint averages were
13,991,198 and 15,250,956 bytes (+9.004%). The slope was 153,305 bytes
per minute (+1.096%). Each check saw 262 connected elements,
two workers, one scene, 370,924,529 renderer bytes and stable GL counts.
Both controls failed the unchanged 2% and 0.2% per minute limits.

A different, shorter diagnostic captured V8 snapshots after cycles
1, 4 and 10. After collection the non-native graph grew by 559,772
bytes from the first to the last snapshot. Compiled code accounted
for 559,900 bytes of change, while retained objects and arrays fell
by 116 and 416 bytes. This supports compilation as a contributor.
It does not identify every allocation or change the endurance verdict.
The raw run and diagnostic are separate under
`~/m8-capture1-3e80dd55-logs/{orbit-control,objects}` on bx_b9demucm.

G009's reviewed software rehearsal succeeded on the faster Boat.
The sole live request returned HTTP 400 without a Pod ID. No upload
took place. See [operations](../../../ops/RUNPOD.md). There is no
native NVIDIA profile. Native Apple, integrated graphics, sustained
frame times, real audio and real touch remain unverified. All ten
hardware evidence slots remain open. Keep the review of the product
separate from final performance sign-off.

## M8 lead verification, 16 December, 21:42 UTC

At `f6f7ebf8` the lead's six main checks passed. Unit tests passed
1,706 with two skipped across 203 files. All 345 browser cases passed
in 15.8 minutes without retries. The extra strict TypeScript checks,
local HTTPS, graphics probe, notices and all three binary verifiers
also passed. See `~/m8-gates2-f6f7ebf8-logs` on bx_7tj4xc49.
The ten-lap simulation took 2.991 seconds. The first independent
architecture run timed it at 5.597 seconds against a 5 s default.
The next two independent suites passed. Keep that first failure.

A second software path finished the touch route on Chrome 151 with
Mesa and WebGL2 in 34.4 s. It kept the player archive closed, released
the scene and exported the packet. Desktop hardware performance and
the original SwiftShader interruptions are separate. The offline
NVIDIA rehearsal checked the full sealed pack. Software WebGPU
passed, but the WebGL2 control saw only three of eight draws before
the ten-second optical cutoff. No paid job used these bytes.

The predeclared ordinary-flight control on bx_b9demucm completed
600 on-time readings over 600.014 s after three visits in 90 s of
warm-up. Both limits failed. Baseline 15,237,244 bytes, end
15,789,366 bytes, change +3.6235% against 2%. The slope was
84,277 bytes per minute (+0.5531% against 0.2%). Maximum sampling
latency was 126.3 ms. The page reported no errors. All 13 returns
had two workers, one canvas, 270 connected elements and equal live
GL counts. Of 14 graphics contexts, 13 had been lost on closure.
Software rendering dropped simulation time. No deductions or
further attempts. Raw observations and the first failure remain
under `~/m8-pilot2-f6f7ebf8-logs/endurance`. The isolated run
also showed external DNS attempts refused at the loopback boundary.
There were no package fetch attempts during that browser run.

### M8 verification scripts, 16 December

At `0c71f386` the optional Chrome 151 path verified Mesa llvmpipe
before the emulated 390 × 844 flight. The original touch route passed
in 23 seconds with the real camera change, input, pilot confirmation
and worker retirement. Download, interruption and local re-import
also passed. Neither invocation saw a real touch screen. Strict types,
production build, formatting, lint and 21 targeted tests passed.
The first lint wrapper also sent the task Markdown to ESLint and
failed on its ignored-file warning. The code-only invocation passed.
Formatting included the Markdown.

The separate sealed pack passed the offline checks. Hardware mode
correctly refused a machine without an NVIDIA driver. The two positive
software controls exercised both burns and the telescope. WebGPU
completed in 137 s and WebGL2 in 99 s. Each saw eight optical draws.
Reject controls completed in 6 and 14 s. The 24 preflight tests passed.
The native optical workload still needs 60 draws in 10 seconds.
The slow CPU rehearsal may take up to 30 seconds for its eight.
Hardware mode allows up to five seconds for the idle sensor to
start, still requires all four readings and keeps the original
175-second overall deadline.

Keep the original evidence on bx_pqvkznck under
`~/m8-delivery-0c71f386-logs/scripts`. The offline account and transport
tests used a fake provider and a sealed development build there.
They made no provider call. A release SHA requires its own sealed bytes,
offline checks and independent review before a supervised profile.

The hosted build at `f6f7ebf8` then went through independent review.
At least one reviewer reproduced a stall outside all scored terrain
events that could leave the route marked as passing. Keep the software
timings and the controlled counterexample distinct. The follow-up
requires full route coverage. Do not use this earlier build to
certify terrain performance.

## December 16 · Review of the release candidate

The first release review covered `f6f7ebf84336da31104d1f6eace2ebc7b92e814c`
over M7 `1a9cccca`. Keep that review attached to its own SHA.
Full reports belong to the [review log](../../reviews/LOG.md).
The integration decision is separate from physical device acceptance.

- M8-R1-3 demonstrated that an unchanged level under the camera could
  hide a stall when the far lunar material changes. The actual route
  had 405 frames and 33 crossings. Frame 66 took 7,824 ms on software
  WebGL2 with the level still at 6. The investigator separately replayed
  the route with 60, 400 and 950 ms gaps there. All escaped the old
  window check. No hardware timing is inferred from those values.
- The [terrain change](../w8/m8-terrain-report/HANDOFF.md) includes
  the first drain boundary, every measured interval and the largest
  observed submission and task. Keep partial observations on interruption.
  `a63a5fa9` passed 34 tests and 60 browser cases in five projects.
  The zero-crossing production interruption retained the 1,199.949 ms
  gap, 1,201.49 ms synchronous peak and 1,213 ms task after re-import.
  It could certify no hardware. A distinct simulated level 6 regression
  rejected all four injected durations, including 7,824 ms.
- M8-R1-5 found a 1.85 s WebKit first-input stall. A manual lab flight
  now leaves audio locked. The ordinary game's consent path is unchanged.
  The owner test watches construction without replacing the audio device.
  It reached the checklist and exported and re-imported the two-attempt
  packet in WebKit and Chromium-based Chrome on `4893f223`.
- The exact same ten heap minima might reflect a rounded counter.
  Preserve baseline, end and slope but leave that result unknown.
  A varying stable series can pass. Keep all original growth failures.
  The owner guidance now covers interruptions and fast-display stalls.
- [The first private CI run](https://github.com/BrendanH18/thegreatunknown/actions/runs/49915430137)
  stopped on one formatting error in `src/diagnostics/metrics.ts`.
  The local check found the same line. Preserve that failure. The corrected
  worker fixture also addressed a node-target type error before integration.
  One guarded command now installs all five browsers. New checks cover
  conditional reloads, mixed input and the editor on small screens.

The combined driver on bx_pqvkznck preserved both manual packets,
58 passing tests, 11 mixed-control passes with one intentional skip
and 8 editor passes in `~/m8-audio-4893f223-logs/checks`. The
`535f6a81` release-reader test expected the correct warning without
its pass number. `3821e522` checks the whole message. Its 48 tests
passed. The reports, original attempts and follow-up checks are on
bx_myeykjbm under `~/m8-traverse-535f6a81-logs` and
`~/m8-traverse2-3821e522-logs`.

### First ten minutes in Chrome

The controls reviewer saw +4.57% growth and +0.642% per minute on
`f6f7ebf8` in the first ten minutes of a separate twenty-minute
software observation. The following ten minutes (-0.40% and
-0.102% per minute) are diagnostic only. In a distinct forced
collection run, compiled code increased 1,407,216 bytes from visit 3
to visit 13 while other non-native heap grew by 27,620 bytes.
This supports browser compilation as a contributor. One of 44 graphics
contexts was reachable at the end. Neither the later samples nor the
forced collections change the failed observation. No owner-device
result is available. See the [M8-R1-6 entry](../../reviews/LOG.md).

### Later first-round observations and test corrections

The lead built `3821e522` on bx_myeykjbm. A clean frozen
installation, format, lint, production type checks, a separate
node check and 48 focused tests passed. All 60 device checks passed
on five browser projects. The production cold exercise using
software graphics measured these initial HTTP response bytes
including workers, and times to the first playable frame.

| Browser | Bytes | Milliseconds |
| --- | ---: | ---: |
| Chromium 160 | 3,473,894 | 2,092.54 |
| Chrome 151 | 3,474,766 | 2,424.68 |
| WebKit 27.2 | 1,730,777 | 4,989.68 |
| Firefox 162 | 3,473,894 | 4,296.06 |
| Edge 159 | 3,474,766 | 2,559.43 |

The wire limit is 15,000,000 bytes. These loopback checks are
descriptive for time. A six-second device decision requires a verified
connection, a cold session and a physical device. Keep the native
checklist open. The [private workflow](https://github.com/BrendanH18/thegreatunknown/actions/runs/49917099021)
covers this intermediate revision. The lead will repeat the release
checks on the final one-commit integration.

That run initially stopped during the subsequent warm-cache test.
The catalogue returned 304, Nebula reached ready and the page
reported no error. The compositor could not supply a full-size
image in 30 seconds. The first PNG, failure PNG, report and
stack remain on bx_myeykjbm in `~/m8-traverse2-3821e522-logs/revisit`
and its sibling log. The separate adjustment at `8bb8ef00` reports
each capture time and leaves the full-resolution image requirement,
readiness checks, TLS and exact HTTP assertions intact.

`8f0ca6b8` passed formatting, lint, 37 tests and the node type check
for the ordinary-flight diagnostics. The independent numeric
assertions remain. A second check holds the result if all ten
minima are identical. The pilot guide explains Chrome compilation
during early flight and a separate optional audio check on iOS.

The same TLS test on `8bb8ef00` captured all four images at
1280 × 800. Black hole, Nebula, Black hole again and the reopened
instrument took 34.321, 43.687, 8.244 and 50.663 seconds respectively
to capture on SwiftShader. Across 12 catalogue and optics requests
the server recorded three 200s and nine 304s. Each repeated Black
hole view transferred 1,998 bytes, including headers. The subsequent
Flight lab navigation on this warm session reported 300 bytes over
a cached 146,395-byte catalogue and 11,291.825 ms. It correctly left
cold startup unverified. The software elapsed time exceeded six
seconds. See `~/m8-revisit3-8bb8ef00-logs/revisit` on bx_myeykjbm.
The cold matrix above remains separate.

The full revisit check exited 0 after 7 minutes 2 seconds on
this sandbox. It retained both the HTTP report and the full-size
PNG for each state. The first failed capture remains available.
