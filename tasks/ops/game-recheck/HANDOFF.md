# Whole-game recheck · 27 December 2026 UTC

The five-browser run and all four timed memory windows passed on the
local game. The [first report](../game-verification/HANDOFF.md) retains the
original failures. The release still needs real device measurements and
completed sign-in with a live identity provider. No build was published.

## Which build ran

The checkout starts at `565a4a6756eef8d13377c2ac502fec06542bb393`.
A local bundle identifies its base commit, so each run also records
the SHA-256 of the source and test diff. The [task card](../game-recheck.md)
lists the separate Boat sandboxes. [Three reviews](../../../reviews/LOG.md#f-r1--flight-controls-targets-and-station-timing)
cover input and flight state, the graphics changes and the independent
recalculation of the timing and coverage results.

| Patch prefix | Scope |
| --- | --- |
| `87706a73` | Earlier save, recovery and gameplay repairs. Both previous failing memory windows are retained. |
| `2b999616` | Intermediate allocation trial. Excluded from the final results. |
| `659876db` | Combined game, regression tests, five-browser matrix, three timed flights and separate diagnostics. |
| `793ec705` | Same game. Only the new two-tab test changed after the full matrix. See the separate replay below. |
| `9821c38b` | PR 41 recovery and mixed-link fixes with their regression checks. |
| `4d95e943` | Same fixes with one assertion wrapped by Prettier. |

To identify the current checkout, compare it with the recorded base.
This includes committed changes and edits to tracked files. To reproduce
the measured `793ec705` result after later updates, use the second
command with both revisions available locally.

```sh
base=565a4a6756eef8d13377c2ac502fec06542bb393
git diff --binary --abbrev=8 "$base" -- src tests tools playwright.extended.config.ts | sha256sum
git diff --binary --abbrev=8 "$base" e82b299a2696ef5c61e445767bd87b310bc0b7b6 -- src tests tools playwright.extended.config.ts | sha256sum
```

## PR 41 review

Both new assertions failed in Chromium on `e82b299a` before the fixes.
Moving the clock back one minute rejected the tab's own checkpoint.
The refresh now checks its previous commit ID. A subsequent write by
another tab still blocks the first tab from refreshing or deleting it.

Opening `/play?mode=sol&seed=42&body=moon` and pausing showed
**Autosaved on this device** without any flight input. Launch now
remembers the rejected location before removing mixed parameters.
The test compares the entire guest archive with the earlier Unknown
flight and checks that ordinary entry resumes it.

All 12 cases in `autosave-race.spec.ts` and `spot-links.spec.ts` passed
on Chromium, Chrome, WebKit and Edge with `9821c38b`. Each repeated
the two regressions and the mixed-link reload on `4d95e943` and passed.
Two Firefox runs stalled at different points in the shared approach
test while browser threads were waiting on filesystem operations.
On a fresh fork, Firefox passed all 12 cases on `4d95e943` twice,
first with its temporary profile on tmpfs and then in the default
directory on disk. No timeout or assertion changed.

On `4d95e943`, formatting, lint, the production build and four Chromium
resume checks passed, including the guest scan and reload that failed on
main. The unit run passed 2,604 tests with one database-only exclusion.
All 50 tests in the PostgreSQL 16 rerun passed, including that exclusion.
Both commands above produced the recorded hashes from a clean checkout
of `6d678d97`.

## The red GitHub check

On [main at 565a4a67](https://github.com/BrendanH18/thegreatunknown/actions/runs/52041509535)
18 jobs passed. [Chromium group 2](https://github.com/BrendanH18/thegreatunknown/actions/runs/52041509535/job/160911070206)
had 82 passes and one failure. The required `verify` job reported that
failure, which held back the Railway deployment. That run predates
the changes in [PR 41](https://github.com/BrendanH18/thegreatunknown/pull/41).

The failing scenario scanned Earth, selected the Moon and reloaded. The
closing page could lose the completion callback for its own IndexedDB
write. The interruption record now identifies that specific write. A
successful write by another tab with a matching revision still requires
a choice. The guest autosave test passed on all five browsers, in the
85-case Chromium group and in six extra repetitions.

One of the first six repetitions of a *different*, newly added two-tab
test timed out. Its injected page close ran on a normal coast save before
the pilot could select the Sun. This was reproducible by waiting 32.5
seconds after installing the hook. In the original fixture the hook fired
31.44 seconds after page start. The flight controls had already closed.

The [updated test](../../../tests/e2e/flight-resume.spec.ts#L307) pauses
both ships and opens the target list before arming the interruption.
During the same long wait the game stayed paused with the controls
present. After selecting the Sun the hook fired at 48.44 seconds. The
other tab saved Mars. Recovery restored the Sun, kept Mars as the backup
and cleared the interruption copy. The standalone case and six matched
pairs passed without retries. Both the interruption and conflicting
revision assertions remain. No game timer or timeout changed.

On `793ec705` all 85 tests in Chromium group 2 passed again. The
save and resume file passed nine tests on each of Chrome, Edge, Firefox
and WebKit with the seven account-fixture exclusions per browser. These
[reruns](reruns.csv) are separate from the full inventory on `659876db`.
All 282 titles in a fresh listing matched the original inventory after
accounting for the changed line numbers. Formatting, lint, type checks,
the 2,605 unit tests and 61 PostgreSQL journeys passed again.

## Browser coverage

The [inventory](cases.csv) matches all 282 names in the Playwright list
once per browser, across 63 suites and 20 groups. All groups exited
successfully, without test retries. The three release projects account
for 827 passes and 19 exclusions. The two extra projects run through
[the extended configuration](../../../playwright.extended.config.ts).

| Project | Passed | Planned exclusions | Failed | Separate pilot or download tests passed |
| --- | ---: | ---: | ---: | ---: |
| Chromium | 282 | 0 | 0 | 0 |
| Chrome | 274 | 8 | 0 | 8 |
| WebKit | 271 | 11 | 0 | 9 |
| Firefox | 271 | 11 | 0 | 9 |
| Edge | 275 | 7 | 0 | 7 |
| Total | 1,373 | 37 | 0 | 33 |

[Group counts](groups.csv), [suite counts](suites.csv) and
[supplemental results](supplemental.csv) keep the runs separate. The
33 additional checks each match one excluded case. The 28 pilot
journeys used local test identities, PostgreSQL 16 and a loopback
redirect into a fresh flight. The other five checks interrupted a
landing download or blocked the contact engine.

The remaining four cases need the Chromium safe-area protocol. In
separate copies on WebKit and Firefox the test substituted 44 px and
34 px for the top and bottom insets. A first diagnostic only reached
stylesheets loaded over the network. The second also reached the inline
landing styles and checked the panel itself, including after the screen
shortened. All ten orbit and landing checks passed across the five
browsers. The Chromium engines used protocol overrides. The
[short WebKit panel](evidence/webkit-insets.png) shows simulated margins.

### Firefox

The original 18 failures came from the input harness and a layout
measurement. With mobile emulation enabled Firefox could report a
mouse click without the matching pointer-down and pointer-up events.
The test settings now preserve the touch screen size and taps while
allowing a held mouse press. Chromium still exercises simultaneous
touch contacts. The extra Firefox and WebKit checks cover a second
pointer and cancellation during Capture and Download.

Two adjacent warp controls produced edge coordinates differing by
about 0.000015 CSS pixels. The layout check compares edges at the same
precision and still detects a deliberate 0.125 px overlap. The live
[Firefox flight](evidence/firefox-warp.png) went from 1× to 2× and back.
No game hit area changed.

## Flight and account journeys

These checks overlap the browser matrix. Their counts are independent.

- All 2,605 tests in 270 files passed with the Earth tables, full lunar
  and correction sweeps and a disposable PostgreSQL 16 database.
  The 61 Chromium account and recovery cases passed against that database.
  The first database sandbox lacked `pg_virtualenv` and exited before
  testing. A prepared PostgreSQL 16 sandbox ran the suite.
- Both Earth Return journeys cleared the station, deorbited, landed,
  held support, [lifted off under power](evidence/earth-return.png) and
  restarted. Four planned finite burns reached the Moon and returned a
  paid survey sample. Both draft tests passed.
- The two binary-system flights and the desktop and phone expeditions
  across all three modes passed. Four journal cases, six pilot settings
  and photo cases, two telescope tours and four Observatory menu
  journeys passed.
- The editor passed eight checks. Linux WebKit's MiniBrowser crashed
  creating a context before one tutorial page opened. The three WebKit
  cases then passed together, the affected case passed in isolation and
  the full CI sequence passed all eight editor and six lesson cases.
  The [touch lesson](evidence/first-burn.png) raised the far side of the
  orbit by 35.4 km, within 0.20 m of its preview.
- Input, sound, landing, docking, mission art and mission panels passed
  136 checks. One simultaneous-touch test uses Chromium's protocol and
  is excluded on Firefox and WebKit. Three software device-lab
  and export journeys passed.
- Four [Observatory](evidence/observatory.png) ownership and recovery
  cases passed with two desktop-only exclusions. A separate run used
  the WebGL2 loss extension on phone-sized Chromium, WebKit, Firefox,
  Chrome and Edge. All five replaced the interrupted canvas, kept the
  same target and pause, then returned focus to 1× flight.
- Formatting, lint, all three TypeScript targets, production build,
  notices, generated tables, eight HTTP checks, the graphics probe,
  loopback HTTPS, 26 device-report checks and warm Observatory reopening
  passed. The five cold starts used software WebGPU on Chromium and
  WebGL2 elsewhere. WebKit took the longest at 2.927 seconds. Firefox
  received the most initial data at 3,934,424 bytes.

## Flight memory

The changes remove avoidable allocations in the Earth draw list, target
menus, renderer budget checks and station sampling. A station pose is
reused only for the same port and instant in its private sampler. The
ship is read again even at the same instant. The flight record and
mission observe the same committed state. Regression tests cover world
changes, interpolation and renamed, removed and reordered targets.

The sky calculation now works in bands of 32 rows. It still accounts
for the whole footprint of each star and preserves catalogue order. At
8,281 stars, temporary typed arrays fell from 6,402,048 to 768,800 bytes
for compact output and from 25,387,008 to 1,272,608 for detail. Both
release textures and both tiers of a 16,384-star boundary test matched
byte for byte. Four cancellation checks produced no texture. The Earth
comparison matched 240 sets of ranges and indices.

In an instrumented 45-second Sol flight the earlier version allocated
about 170.20 KiB per frame and the integrated trial about 96.32 KiB per
frame. A separate rapid Observatory profile estimated 27.56 MB per
visit before and 21.39 MB after the sky and atlas changes. These are
allocation samples. The timed results below measure heap usage.

### Timed results

All runs used Linux Chrome 151.0.7922.108, ANGLE with Mesa llvmpipe,
WebGL2 at 1280 × 800, High detail and the complete Earth map. Each flight
warmed for 90 seconds with three Observatory visits. It then flew at 1×,
visiting the black hole and Sun and returning to flight once per minute.
One heap reading landed in each second. No forced garbage collection,
profiler, interpolation or retries contributed to these scores.

The [scorer](../../../tests/m8-endurance/heap.ts) compares the mean
of the minima in minutes 9 and 10 with the mean for minutes 1 and 2.
The fitted slope uses all ten minima. The limits are 2% growth and
0.2% of the starting value per minute. Identical minima are inconclusive.
A separate driver copy extended the duration to 1,200 seconds, performed
20 cycles, then scored both halves independently with the same function.
The continuous flight never restarted between halves.

| Scored flight | Minutes | Heap change | Slope per minute | Result |
| --- | --- | ---: | ---: | --- |
| Earlier, independent | 1–10 | +7.1007% | +0.7314% | Failed |
| Earlier, continuous | 1–10 | −3.4469% | −0.0165% | Passed |
| Earlier, continuous | 11–20 | +6.2003% | +0.6551% | Failed |
| Current, independent A | 1–10 | −1.8881% | −0.1871% | Passed |
| Current, independent B | 1–10 | −2.9376% | −0.3351% | Passed |
| Current, continuous | 1–10 | −1.4781% | −0.2288% | Passed |
| Current, continuous | 11–20 | +1.0219% | +0.1158% | Passed |

The [raw readings](readings.csv), [window scores](windows.csv) and
[resource checkpoints](resources.csv) include the earlier failures,
one intermediate trial and both diagnostic traces. The three scored
current flights account for 2,400 of the 7,200 readings. All closed
with one live graphics context, one canvas, two workers and the same
graphics object counts. In the 20-minute run Chrome retired 23 of 24
contexts. A weak reference can still resolve after retirement until
the next collection.

### Separate diagnostic runs

The [earlier trace](earlier-collections.csv) and
[updated trace](collection-minutes.csv) used the same flight with
collection tracing enabled. The earlier run happened to pass both
windows too. One-second samples can miss the lows after collection.
The timing results depend on the browser's collection schedule. The
current pass does not guarantee the result of a longer session.

A separate diagnostic forced collection every ten visits and took heap
snapshots. In the [120-visit run](visits120.csv), heap use rose from
18.93 MB to 20.70 MB. In a fresh [240-visit run](visits240.csv) the
reading peaked at 20.94 MB on visit 170, fell to 19.62 MB at 200 and
ended at 19.67 MB. There were 243 retired contexts out of 244 opened.
The live canvas, workers and graphics counts held, and listeners
returned to 379. The snapshots included compiled code, browser network
records and one weak reference per visit created by the test probe.
These diagnostics show no steadily growing set of game graphics objects.

## Repeating the checks

To verify each saved window and its timing with the project's own
scorer, run [the replay script](score.mjs) with
`node tasks/ops/game-recheck/score.mjs` on Boat. It checks
the recorded failures as well as the passes. It exits with an error for
missing seconds, inconsistent scores or a failed current window.
Removing one sample and altering one stored score in two separate
copies both triggered the expected errors.

Use an isolated Boat checkout with the locked dependencies, browser
binaries, PostgreSQL 16, a local production bundle and disposable data.
See [the CI workflow](../../../.github/workflows/checks.yml) for the
browser installation, HTTPS, input and journey commands.

```sh
pnpm run format:check
pnpm run lint
pnpm run build
pg_virtualenv -v 16 bash -eu -c '
  export TGU_TEST_DATABASE_URL="postgresql://127.0.0.1:$PGPORT/$PGDATABASE"
  EARTH_DETAIL=public/earth-detail.bin LUNAR_SWEEP=1 CORRECTION_SWEEP=1 pnpm run test
  xvfb-run -a pnpm exec playwright test tests/e2e/{flight-cloud,flight-resume,flight-sync,browser-transfer,autosave-race,save-safety,mission-flight}.spec.ts --project=chromium --workers=1
'
export TGU_SCREEN_MATRIX=1 PWTEST_SHARD_WEIGHTS=4:5:3:4
pnpm run test:e2e --project=chromium --shard=2/4
pnpm run test:e2e --project=chromium --project=chrome --project=webkit
pnpm exec playwright test -c playwright.extended.config.ts
LIBGL_ALWAYS_SOFTWARE=1 ENDURANCE=control xvfb-run -a pnpm exec playwright test -c tests/m8-endurance/playwright.config.ts --workers=1
```

The browser runs here used four separate groups per project. For a full
run without grouping, omit `--shard`. The independent timing command
above covers ten minutes. The two-window copy and diagnostic scripts
are kept with the local evidence under `artifacts/verify2/`.

## Release boundaries

The [original host checks](../game-verification/HANDOFF.md#release-boundary)
saw `678e2be5` on the public game. The separate Railway Dev instance
showed the Clerk sign-in options. A development test signup returned
without completing a session. The local signed-in checks exercise
the actual save API with test identities. They do not certify email
delivery or a completed Google or GitHub login. No real account or
production save was changed.

Native Safari and Chrome on Mac, iPhone and iPad, integrated graphics
and physical gamepads still need hardware evidence. The built-in
[device test](../../w10/device.md) exports results locally. Only the
owner runs it on the Mac. All measurements here use software graphics
and simulated input.
