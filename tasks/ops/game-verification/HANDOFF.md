# Game verification · 27 December 2026 UTC

This first pass records the original failures. The
[follow-up report](../game-recheck/HANDOFF.md) covers their fixes,
the repeated browser runs and the longer memory checks.

**Gameplay and recovery passed the retests. Overall verification remains
open.** Chrome exceeded the project's heap limits during longer flights
on the local and public builds. Real Apple devices, integrated graphics,
physical controllers and a live identity-provider login remain unverified.
The [long flight data](#long-flights) and [release boundary](#release-boundary)
explain what these results cover.

The starting revision was `565a4a6756eef8d13377c2ac502fec06542bb393`.
The [assignments](../game-verification.md) cover ten parallel gameplay
checks and separate integration and review runs. Comparisons used clean
Linux Boat profiles, local production bundles and disposable test data.
The build identifier on a patched checkout still names its base commit.
No public build or real pilot account was changed.

The [review log](../../../reviews/LOG.md#v-r1-to-v-r3--interrupted-coast-saves)
records the independent passes. After checking the first edit in a new
flight, we reproduced a second way to lose a backup during an import.
The last review covers both paths. The combined source and test patch
used in the final checks has SHA-256
`87706a7362fe0fd670b7685364d7fcb77015b88a507715b08e6771aadb2d82ee`.

## What failed and what changed

| Reproduction | Result after the correction |
| --- | --- |
| Reload during a coast autosave, including a hide just before flush. [The original checks](https://github.com/BrendanH18/thegreatunknown/actions/runs/52041509535/job/160911070206) stopped on the guest survey and target case. | The page recognises its own completed write. Resume keeps the target, survey and previous flight. Another tab reaching the same revision still requires a choice. |
| Import a real export after moving a docked ship 120 m or moving ship and saved landing altitude up together. Import an impossible burn, orbital position or walk. | Incoming files and guest transfers must pass the same opening checks as flight. A failure leaves the current flight and previous backup intact. |
| Use an older build to accept an impossible flight, start again and change target. | When there is an earlier good backup, the first replacement write sets aside the damaged original for export and keeps the backup. Healthy replacements still rotate once. |
| Import a valid Moon landing over a damaged berth with a playable walk in the backup slot. Repeat by transferring to a pilot. | Both paths retain the walk and store the berth in **Preserved copies**. The landing opens. Retrying a completed account transfer makes no second upload. |
| Start a new flight offline or hold open the download needed to check the old landing. | The first edit saves. Only the optional check of the old position has a four-second limit. The old landing is available through **Preserved copies**. |
| Load a v5 Moon walk with a rounded landing coordinate. Two walkers appear 5.15 m from the filed site. One is inside the actual gear radius of 5.1 m. | Both transfer and flight derive the site from the ship. Chromium and WebKit refused the 4.907 m case and opened and resumed the 5.393 m case. |
| Save an Unknown flight, then pause or coast at a rejected location link. | The untouched fallback stays a preview. An actual edit starts saving, removes the location keys and retains unrelated parameters and the fragment. |
| Open Flights while coasting on autopilot. | The autosave notice explains that autopilot will be off after loading. Active burns still block unsafe saves. |
| At 480 × 320 or 568 × 320 the lesson occupied too much of the flight view. | A simpler Skip treatment keeps the hit area. All 28 measurements were below 15% of the screen. The largest was 14.836%. Both contrast checks passed. |

The original import probe accepted 13 of 15 damaged cases. In the
replay, all 13 valid controls opened and resumed. The 15 damage cases,
a repeated import and two additional 10 cm lifts made 18 refused
attempts. Both distinct saved digests survived each attempt. Nine
preserved copies exported byte for byte. Closing before and after the
first durable replacement preserved the previous Sol survey. The
rounding example and 27-world simulation were repeated after the
walker correction. A second upgrade pass verified all nine exports
as exact JSON. Previously preserved binary rows still export as binary.

With an older docked backup and the network disconnected, Chromium,
Chrome and WebKit saved Mars, resumed it and reimported the original
Moon landing. Each also saved while a landing module request was held
open. In a separate flight, Chromium and WebKit landed on Earth at
45° N, 100° W. With the coastline download held open, the next flight
saved in 4.5 and 5.0 seconds respectively from the request. Reimport
restored the same site and fuel.

If an otherwise healthy flight takes longer than four seconds to
check, it also goes into **Preserved copies**. The notice in Flights
identifies it. **Restore previous local save** still loads the older
backup. To play the separate copy, export it and import it when the
connection is available. Each preserved flight uses space on the device.
An empty backup slot can still take the previous flight. A good flight
can replace a previous backup after passing the same starting checks.
The notice lasts for the current inspection. The file stays available
after restarting. The [independent review](../../../reviews/LOG.md#v-r8--preserved-flights)
covered offline recovery, the transfer correction and the supplied captures.

For a separate conflict check, a second write filled the preserved
slot after the file picker had opened. With a different row at that
key, the import stopped and every IndexedDB row compared equal to
its value before confirmation. With an identical row the save advanced
one revision, with one preserved file and the original backup. This
passed in Chromium, Chrome and WebKit.

The phone captures show the [coast notice](evidence/coast.png),
[powered flight](evidence/powered.png), [refused import](evidence/refused.png),
[resumed Moon walk](evidence/resumed.png) and
[where to find a previous flight](evidence/preserved.png). See also
the [file import](evidence/import-over-berth.png) and
[pilot transfer](evidence/account-transfer.png) with a damaged berth.

The Earth Return and pilot settings tests still expected earlier
restart behaviour. They now check fuel, the retained flight, direct
recovery and the absence of a stale checkpoint. The mobile mission
test uses touch throughout the phone portion. In Firefox the mixed
synthetic mouse and touch sequence failed where real taps worked.
Firefox also exposed a timing error in the new offline recovery test.
It waited for the orbital selector after the Moon landing controls
had already replaced it. The assertion now checks the panel, **Landed**,
**Step outside**, the ship's frame, target and exact fuel.
Four older flight probes now start at the Sol launch URL. The home
page has its own introduction and account controls.

## Player journeys

| Area | Evidence from the verification runs |
| --- | --- |
| Entry and travel | Played and replayed the skippable first lesson by keyboard and touch. Corrected a draft and recovered an aborted burn. Flew all three modes, charged for both interstellar jumps and filed the 3-merit return report once. |
| Flight and surface | Completed Earth Return through supported landing, sunset, powered departure and restart on desktop and phone. Flew three explicit burns into lunar orbit on Chromium and WebKit. Landed, held support, walked, sampled, boarded and lifted off across the 27 practice worlds in simulation. |
| Navigation and stations | Rejected unaffordable manoeuvres, interrupted and rearmed guidance, checked a two-burn orbit raise, and visited all five stations. Recovered a failed station download. Refit, cargo, berth and mission progress survived reloads. |
| Observatory and controls | Tested instrument opening, camera reset, release and recovery. Exported eight views each on Firefox, WebKit and Edge. Exercised touch cancellation, keyboard remapping, simulated pads, focus, sound interruption and resume. |
| Installation and saves | Ten fresh starts in five browsers transferred at most 3,933,809 initial bytes. The slowest was 5.592 s on software WebKit. Installed Chrome launches from both entry points restored the exact guest save after reconnect and restart. |
| Pilot progress | Used a locally signed test identity, the real save API, an isolated PostgreSQL 16 catalogue and in-memory object storage. Checked competing devices, offline edits, interruption, uploads, backup restoration and transfer without overwriting unrelated progress. |

## Automated checks

The [browser inventory](suites.csv) lists the same 280 cases in 63 files
on each project. All 12 release groups completed on the final patch.
Each project lists every case once, including explicit skips. The
focused runs below repeat some cases and should be counted separately.

| Browser | Passed | Skipped | Failed on first run |
| --- | ---: | ---: | ---: |
| Chromium | 280 | 0 | 0 |
| Chrome | 272 | 8 | 0 |
| WebKit | 269 | 11 | 0 |
| Edge, supplemental | 273 | 7 | 0 |
| Firefox, supplemental | 251 | 11 | 18 |

Across the three release projects, 821 cases passed and the other 19
had browser-specific exclusions. The original failing CI group passed
all 84 cases in the first replay. After adding the two transfer tests
and balancing the groups again, it passed all 83 cases assigned to it.

In the extra Firefox run, 17 failures cleared when the test driver
used the same touch setting as the Firefox device checks and followed
the existing WebKit shutter path. Checking the test names exposed two
camera cases missing from the first replay. In the complete replay, 44
of 45 tests across nine files passed. With mobile emulation on,
Firefox delivered a mouse click without pointer-down or pointer-up.
Taps and keyboard activation worked. Retaining the phone viewport and
touch support while turning off mobile emulation restored the missing
pointer events. The shutter test also tried to open a Chromium-only
debugging session. The replay left gameplay and assertion limits unchanged.

One Firefox assertion still reported an overlap in the time-warp
control at 761 × 720. The measured edges differed by 0.000015 CSS
pixels. Both buttons received hits at 10%, 50% and 90% of their width.
Pressing **Faster** sent one command. The [capture](evidence/warp-firefox.png)
shows the controls in the test fixture. The failed assertion remains recorded.

### Other checks

- With a disposable PostgreSQL 16 cluster, Earth tables and full lunar
  sweeps enabled, all 2,603 tests in 269 files passed. That includes
  the case skipped without PostgreSQL. All 61 Chromium journeys using
  the cluster passed, including both ways to replace an old berth.
- All ten checks of offline recovery and a stalled landing download
  passed with the revised surface assertions in Firefox, Edge,
  Chromium, Chrome and WebKit. Both cases also passed with the new
  assertions against a fresh PostgreSQL cluster.
- For additional coverage, the save, recovery, mission and shared link
  suites passed 58 cases each on Firefox and Edge. Each project skipped
  seven cases that normally use the isolated Chromium pilot.
- A separate copy of those seven pilot tests enabled the same assertions
  on Firefox, WebKit, Edge and Chrome with PostgreSQL. The first run
  passed 27 of 28. WebKit rejected the test driver's simulated HTTP 302
  before launching the flight. The local server then issued the actual
  redirect to `/play?mode=sol`. Both WebKit and Firefox passed the same
  upload timing assertions. This extra coverage left the game and the
  standard skips unchanged.
- Formatting, lint, the app, worker and Node type checks, production
  build, credits, all three baked tables, eight HTTP checks and 26
  Firefox and Edge device-report checks passed. The coverage command
  reported the outstanding physical devices.
- Separate control suites passed 136 cases with two engine-specific
  skips across Chromium, WebKit and Firefox. All eight burn-editor
  checks, six tutorial and abort journeys, and three lunar journeys
  passed. WebKit crashed once creating a new browser context before
  the photograph test loaded a page. The complete six-case pilot
  suite passed on a fresh run, including the exact downloaded PNG.
- A signed-in test pilot disconnected twice. On Chromium, WebKit and
  Firefox a new phone-sized profile recovered the full record and
  original date without an extra upload.
- Both map size limits, a corrupt Earth table, a failed return followed
  by a retry, nebula cancellation and reopening, and both orientations
  of the star view passed. The first desktop world-relief run finished
  the visual assertions but lacked a completion event for an HTTP 200
  star-worker request. Two full reruns passed on desktop and phone.
  The four Observatory photo journeys also passed.
- The extended navigation, craft, first lesson, sound and device lab
  suites passed 50 checks with six engine-specific skips. They include
  losing focus while sound is active, returning from a transfer and
  using the device lab in both desktop and touch configurations.
- The campaign checks replayed the three flight modes and binary-star
  campaign on desktop and phone. Four journal checks covered surveying,
  renaming and stale lookups during a purchase. Four flight advice checks,
  three survey and instrument checks, both eight-target Observatory
  tours and all four telescope tests passed. A WebKit process exited
  while creating a context for a desktop-only optical recovery case.
  It had yet to open a page. The complete rerun passed all four
  applicable cases with the two expected exclusions.
- All five fresh HTTPS starts on the revised game passed. Firefox
  transferred the most data at 3,934,288 bytes and was ready in 2.90 s.
  WebKit took the longest at 3.544 s.
  Chromium used software WebGPU. Chrome, Edge, WebKit and Firefox used
  WebGL2. The Observatory also reopened on a warm connection with no
  reported page errors.

## Long flights

**The endurance requirement remains open.** The log of
[ten-minute windows](windows.csv) keeps failed and interrupted trials.
On the final source, the ten-minute control and the second half of a
separate twenty-minute flight exceeded both limits. All 1,800 readings
completed without a page error. The first half of the longer flight
passed, as did earlier local and public ten-minute controls. The
evidence does not establish a persistent leak.

The ten-minute run ended with 13 of 14 graphics contexts retired.
The twenty-minute run retired 23 of 24. Both finished with one canvas,
two workers and no open dialogs. In the longer flight the minute
minimum went from 21.26 MB at minute 8 to 18.90 MB at minute 9.
It was 19.39 MB at minute 19 and 21.48 MB at minute 20.
These are JavaScript heap samples, separate from GPU memory.

| Flight | Minutes | Heap change | Trend per minute | Result |
| --- | --- | ---: | ---: | --- |
| Final local control | 1–10 | +7.1007% | +0.7314% | Exceeded both limits |
| Final local continuous flight | 1–10 | −3.4469% | −0.0165% | Passed |
| Same flight | 11–20 | +6.2003% | +0.6551% | Exceeded both limits |
| Earlier local control | 1–10 | −2.8349% | −0.2861% | Passed |
| Earlier local diagnostic | 1–10 | +0.6077% | +0.1294% | Passed |
| Same flight | 11–20 | +13.8406% | +1.7935% | Exceeded both limits |
| Same flight | 21–30 | −12.7129% | −1.4160% | Passed |
| Public control | 1–10 | −2.1100% | −0.2567% | Passed |
| Public continuous flight | 1–10 | +1.5725% | −0.0503% | Passed |
| Same flight | 11–20 | +4.9503% | +0.4798% | Exceeded both limits |

The Chrome control uses Mesa llvmpipe, High, 1280 × 800 and a real-time
flight. Three complete visits to the Observatory precede the ten-minute
measurement. The test takes one reading per second. It compares the mean
of the first two minute minima with the last two and fits a line through
all ten. The limits are 2% growth and 0.2% per minute. Each consecutive
ten-minute window is scored independently with the original
[calculation](../../../tests/m8-endurance/heap.ts). Longer tests extend
the driver on Boat with no warmup or restart between windows.

Two early runs on the candidate compared a compact Earth with the
finished globe after only 14 readings. Three buffers and one texture
had retired. The control now checks for the full, ready globe before
comparing like views. The ten-minute run passed. A separate twenty-minute
run missed the heap limits in both windows. No thresholds changed.

The first thirty-minute diagnostic stopped at 1,333 readings when Earth
left the view and the live graphics counts fell. The [renderer](../../../src/render/viewport.ts)
retires a fully hidden globe after five seconds. A separate flight
reproduced the change from 314,290,962 to 71,631,599 resource bytes,
then restored all three map layers and 234,881,027 map bytes with
**Frame target**. Three further release and return cycles restored
identical graphics counts in this view.

In the [complete 30-minute diagnostic](views.csv), the driver recorded
changes in the scene instead of stopping when Earth left the camera.
All 1,800 measurements completed with no page errors. The first and
third windows passed. The middle one exceeded both heap limits.
The final minute minimum was 18,622,172 bytes. Of 34 graphics contexts,
33 had been explicitly retired. One canvas and two workers remained.
Only after recording the last sample did the diagnostic request garbage
collection. It then measured 18,760,756 bytes, 654 DOM nodes and 379
listeners. The first three rows of the view log are warmup visits.
Measurement time starts over after warmup.

In a [20-minute trace](collection-minutes.csv) Chrome reported 67 major
and 1,649 minor collections on the page's main thread. No collection
was forced. The second ten minutes exceeded the limits at +3.2427%
and +0.3721% per minute. In minute 19 the lowest one-second reading
was 21,300,744 bytes, while the lowest reading directly after a major
collection was 18,876,392. The one-second samples can miss low points.
This observation explains some variability. It does not establish a
cause for every failure or change a score.

The CSV uses `revision-ten` and `revision-twenty` for the control and
continuous flight on the final source. The `current`, `observed` and
`traced` rows precede the correction for replacing a damaged berth.
The `public-ten` and `public-twenty` rows used the deployed game.
`original` rows refer to the starting revision. The other rows record
intermediate changes, including the incomplete compact-globe attempts.
The base SHA alone cannot identify the applied patch.

A [separate diagnostic](collected.csv) visited the Observatory 120 times
and asked Chrome to collect garbage every ten visits. The heap after
collection went from 18,898,100 bytes to 20,261,672 at visit 40,
20,398,312 at visit 80 and 20,346,716 at visit 120. At each checkpoint
only one graphics context, one canvas, two workers and 379 listeners
remained. Chrome retired 123 of the 124 contexts. Snapshot comparisons
showed 1,394,824 additional bytes of compiled code. This diagnostic
checks what is still reachable after collection. It cannot replace
the timed measurements, which leave collection to the browser.

## Release boundary

The [custom domain](https://thegreatunknown.space) and the
[legacy Railway address](https://thegreatunknown.up.railway.app)
served `678e2be5`. The GitHub run for `565a4a67` had 18 successful
jobs, a failed Chromium group and a failed aggregate check. Railway
skipped that production deployment. These local results leave the CI
and deployment states unchanged.
The separate Dev service served `7e85c8be` with the same tree as
`565a4a67`. A guest on the legacy address exported a flight that opened
and resumed on Dev. Replaying a guest profile from the public game on
the local update kept the survey, Moon target, fuel and exact digest.
After a new edit, Mars survived reload. The Dev sign-in form showed
email, Google and GitHub. In Chrome, phone-sized WebKit and Firefox,
switching between sign-in and registration and then going back and
forward kept the test address in the form on `/account`. The address
stayed out of the URL, local storage and session storage. No form was
submitted and no save request was made. Both social choices produced HTTPS requests
with Clerk callbacks and state. The checks intercepted those requests
before provider login. No real email code or provider session was used.

The installed game saves while the running page is offline. Opening or
reloading the entire app while disconnected needs the network. Chrome
used a browser tab until **Open in window** was selected in the isolated
profile. The dedicated `?sound=check` URL still opens the sound
diagnostic, including when it is all that remains of a mixed location
link. Ordinary `/play` still resumes the saved target. An abrupt
process kill can prevent the last write. The
existing 8 MiB limit still applies to recovery of malformed storage
rows. A structurally verified flight kept separately can be exported
as JSON up to the normal flight limit. These copies stay on the device
and can be reimported after reconnecting. Bulk browser transfer covers
the current flights, previous saves and the interruption record.

These tests used software WebGPU and WebGL2, emulated touch sizes and
simulated controllers. The [device checklist](../../w10/MEASUREMENTS.md)
remains open for Mac, integrated graphics, iPhone and iPad. The verification
did not use RunPod or publish a build.

## Reproduction on Boat

Use the [project environment](../../../ops/BOAT.md), with the matching
source and server build in each sandbox. Keep the browser projects
separate when they use the same local preview port.

```sh
pnpm install --frozen-lockfile
pnpm run format:check
pnpm run lint
pnpm run build
pnpm run test:e2e --project=http
TGU_SCREEN_MATRIX=1 PWTEST_SHARD_WEIGHTS='4:5:3:4' pnpm run test:e2e --project=chromium --shard=2/4
for browser in chromium chrome webkit; do
  TGU_SCREEN_MATRIX=1 xvfb-run -a pnpm exec playwright test --project="$browser"
done
pg_virtualenv -v 16 bash -eu -c '
  export TGU_TEST_DATABASE_URL="postgresql://127.0.0.1:$PGPORT/$PGDATABASE"
  EARTH_DETAIL=public/earth-detail.bin LUNAR_SWEEP=1 CORRECTION_SWEEP=1 pnpm run test
  xvfb-run -a pnpm exec playwright test tests/e2e/{flight-cloud,flight-resume,flight-sync,browser-transfer,autosave-race,save-safety,mission-flight}.spec.ts --project=chromium --workers=1
'
xvfb-run -a pnpm exec playwright test -c tests/m4-flight/playwright.config.ts --workers=1
xvfb-run -a pnpm exec playwright test -c tests/m6-moon/playwright.config.ts --workers=1
xvfb-run -a pnpm exec playwright test -c tests/m7-pilot/playwright.config.ts --workers=1
LIBGL_ALWAYS_SOFTWARE=1 ENDURANCE=control xvfb-run -a pnpm exec playwright test -c tests/m8-endurance/playwright.config.ts --workers=1
```
