# Faster Checks

The [reviewed workflow](https://github.com/BrendanH18/thegreatunknown/actions/runs/51130233076)
passed all 19 jobs in **10m 56s**, down from
[33m 43s](https://github.com/BrendanH18/thegreatunknown/actions/runs/51008486964)
for the original source tree. That saved 22m 47s (68%) while adding 82
passing cases. The trade-off was 10m 19s more combined runner time.

## GitHub timings

Elapsed time includes queueing, setup and the final `verify` job.
Combined runner time adds up the duration of each job, including the
time jobs run together. All jobs use standard `ubuntu-24.04` runners.

| Successful run                                                                                            | Elapsed | Combined runner time |
| --------------------------------------------------------------------------------------------------------- | ------: | -------------------: |
| [Original tree, `1b9498ba`](https://github.com/BrendanH18/thegreatunknown/actions/runs/51008486964)       | 33m 43s |              95m 30s |
| Recent main median                                                                                        | 28m 51s |              90m 43s |
| [First parallel pass, `2abf741b`](https://github.com/BrendanH18/thegreatunknown/actions/runs/51119233294) | 14m 09s |             120m 50s |
| [Reviewed changes, `16509c6a`](https://github.com/BrendanH18/thegreatunknown/actions/runs/51130233076)    | 10m 56s |             105m 49s |

The successful original run came from a pull request. All eight jobs
that checked out the repository used `1b9498ba`, which has the same Git
tree (`47cbda99039bdd28da2ece41658868c40467cdaa`) as the starting
commit `04dbae38`. The parallel runs were manual dispatches on the
feature branch. Each of these comparisons uses a successful first attempt.
The first parallel pass preceded the three restart cases and the clock
correction.

All jobs except `verify` had started after 1m 36s on the original run,
2m 15s on the first parallel pass and 7s on the reviewed run. The
longest job fell from 31m 58s to 10m 38s even excluding queueing.
Runner availability and speed vary.

Across jobs, the original run spent 4m 33s on eight full builds. The
reviewed run spent 1m 08s on one full build and 17 browser bundles.
The browser installer ran on ten more machines, taking 13m 39s combined,
up from 5m 51s. That accounts for most of the extra runner time.

For historical context, the five latest main runs that succeeded on their
first attempt before the change took [28m 51s](https://github.com/BrendanH18/thegreatunknown/actions/runs/50932734682),
[21m 45s](https://github.com/BrendanH18/thegreatunknown/actions/runs/50926327429),
[26m 53s](https://github.com/BrendanH18/thegreatunknown/actions/runs/50914060351),
[32m 16s](https://github.com/BrendanH18/thegreatunknown/actions/runs/50906302663)
and [32m 06s](https://github.com/BrendanH18/thegreatunknown/actions/runs/50892427934).
Those earlier commits had fewer tests than the feature-branch baseline.

All three manual replays of `04dbae38` on the feature branch failed.
The [first attempt](https://github.com/BrendanH18/thegreatunknown/actions/runs/51105302508/attempts/1)
ended after 35m 26s when Chromium reached its job limit. The
[second attempt](https://github.com/BrendanH18/thegreatunknown/actions/runs/51105302508/attempts/2)
ended after 35m 30s. Chromium timed out again and the WebKit release
measurement failed. The [third attempt](https://github.com/BrendanH18/thegreatunknown/actions/runs/51105302508/attempts/3)
ended after 24m 01s. All 671 main browser cases had the same outcomes
as the successful original run, but the separate [Chromium sound test](https://github.com/BrendanH18/thegreatunknown/actions/runs/51105302508/job/157907491890)
selected a hidden Resume button. The final gate rejected the run.
All three failures are excluded from the timings above.

## WebKit release measurement

The [failed release probe](https://github.com/BrendanH18/thegreatunknown/actions/runs/51105302508/job/157871255266)
recorded the start of `/play` at −0.02001953125 ms. The server sent a
complete response. Page timings and the flight-ready mark already use
the same clock. Subtracting two readings of the page's time origin
introduced the negative offset. Only worker entries need translation.
The release probe now keeps the page timings unchanged.

Replaying the saved measurements on Boat reproduced all 18 page entries
with the old calculation. Removing the page offset passed the original
transfer checks with all five worker entries unchanged. Removing one
encoded byte failed. Tests also reject a negative navigation start and
check that translating a pending worker fetch keeps its end time at zero.

## Splitting the browser work

In the [first trial](https://github.com/BrendanH18/thegreatunknown/actions/runs/51113430683)
all twelve groups passed but Firefox audio failed. The Chrome tests
took 3m 23s in group two and 11m 26s in group three. Playwright grouped
files by test count, putting several long landings and missions in the
same group.
The pinned runner reads `PWTEST_SHARD_WEIGHTS=4:5:3:4` to shift the
journal, jump and landing control files into group two. This is an
internal Playwright setting. Recheck the distribution on upgrades.
Ignoring the setting falls back to ordinary sharding with full coverage.
In the reviewed run the four Chrome groups took between 6m 08s and
6m 53s to run their tests. Chromium group one finished last.

## Browser setup

One [Chrome job](https://github.com/BrendanH18/thegreatunknown/actions/runs/51015011875/job/157500506216)
spent 13 minutes fetching 21 MB from the Azure mirror and reached the
35-minute timeout. On GitHub-hosted runners with both entries, the
installer now prefers the existing main Ubuntu archive and retains Azure
for fallback. The same package signatures, browser versions and retry
rules apply. An isolated apt check on Boat verified the signed Noble
index and downloaded `fonts-freefont-ttf` through the main archive.

## Coverage

The original and reviewed runs passed 3,361 and 3,443 cases respectively.
That counts each browser project separately and each save scenario once
across storage implementations. The increase includes existing tests that
CI now runs, such as the lunar sweeps.

- Playwright grew from 777 passes and 10 skips to 833 passes and 11 skips.
  Comparing project, file, suite and title found all 787 original entries
  exactly once among the 844. One new case uses a Chromium-only protocol
  and skips in Firefox.
- The original Vitest run exercised 2,584 cases. The expanded run exercises
  2,609, and the PostgreSQL pass adds the deletion test that requires
  a real database. The remaining 36 PostgreSQL cases repeat scenarios
  against a different storage implementation. The 26 additional Vitest
  cases include 11 lunar trajectories, one Earth data check, two save
  races, one deletion, two timing tests and nine tests of the workflow
  and installer.
- The main end-to-end suite grew from 671 cases to 683. The twelve
  browser groups and the HTTP project together match the unsharded list.
  The remaining 161 cases cover controls, the planner and device reporting.
- The expanded display checks account for the live renderer's 10 MiB
  handoff and 2 MiB shadow reservations. They verify both canvas dimensions,
  the resolution announced by Settings and the saved preference after resize.
- Firefox joins Chromium and WebKit for 43 control cases. It uses a
  390 × 844 touch viewport for the input suite. The simultaneous-contact
  test uses the Chromium DevTools Protocol and runs in Chromium only.
  Scoping Resume sound to Settings prevents a hidden cockpit button from
  intercepting the test as the dialog opens. The [reviewed Chromium job](https://github.com/BrendanH18/thegreatunknown/actions/runs/51130233076/job/157898736060)
  passed all 43 cases.
- In the [first hosted Firefox job](https://github.com/BrendanH18/thegreatunknown/actions/runs/51113430683/job/157839597146),
  the audio context stayed in the starting phase. Disconnecting the
  sound server reproduced this on Boat. A PulseAudio null sink gives
  Firefox a clock and an output on a headless runner. The tests still
  require a user gesture, running audio, a real signal and a working mute.
- In the [next Firefox job](https://github.com/BrendanH18/thegreatunknown/actions/runs/51116244589/job/157849573445)
  all four sound cases passed. The job failed on the Escape case, which
  saw the startup recovery screen before pressing a key. Its screenshot
  and error context did not identify the cause. Ten new Firefox launches
  with empty caches passed on Boat.
  The input suite now retains a trace on failure, including console and
  network events. No retries were added. The [next Firefox run](https://github.com/BrendanH18/thegreatunknown/actions/runs/51119233294/job/157860113293)
  passed Escape, the sound checks and all four other control suites.
- With graphics deliberately unavailable on Boat, the trace recorded
  the underlying error as `JSHandle@object`. The input tests now read
  the error from the browser when the recovery screen appears. The same
  fault reported the missing graphics context in 1.2 seconds instead of
  waiting for the 60-second startup timeout. This fault was injected to
  check diagnostics. The first Escape failure had no trace to confirm
  its cause.
- The [PR's Firefox trace](https://github.com/BrendanH18/thegreatunknown/actions/runs/51149063553/job/157964422995)
  showed `AllowWebgl2:false` before the first key press. Firefox refused
  the WebGL2 context even though the next browser launched successfully.
  Only the Firefox input project on GitHub-hosted runners now sets
  `webgl.force-enabled`. The release and device probes retain their defaults.
  On Boat, blocking WebGL2 in a fresh Firefox profile reproduced the exact
  warning and Escape failure. With the new setting the same test passed
  and a separate pixel readback confirmed working software rendering.
  Disabling WebGL entirely still failed the test.
- The added recovery case blocks Earth imagery and verifies the startup
  failure. After the pilot taps Restart, the new flight still needs sound
  consent. No audio context exists until the pilot enables sound, and a
  meter checks the signal after the tap.
- The normal unit pass includes the packaged Earth tables and both
  extended Moon transfer sweeps. A second pass uses PostgreSQL 16 for
  the save and archive suites. Two clients upload different flights
  before either can publish, first into an empty slot and then with a
  shared parent. Only one new flight becomes readable. Retrying either
  request preserves the result without another upload.
- For an occupied PostgreSQL slot, a separate transaction holds the row
  until both writes are waiting. In a disposable checkout the occupied
  case passed five times with the production lock and failed five times
  without it. Both clients reported success when the lock was missing.
  The production storage code is unchanged.
- Injecting a rejected write while the occupied-slot test waited for
  both writers originally produced a lock timeout and an unhandled
  rejection. The helper now reports the write error, releases any waiting
  upload and waits for both clients to finish before closing storage.
  The same injection on Boat failed just the affected test with the
  original error.

## Boat verification

The full build and the browser-only bundle produced 98 identical files.
The eight HTTP tests passed with an empty browser install directory.
The five control suites passed 127 cases across three browsers, with two
expected skips. The planner passed eight. The Firefox and Edge device
checks passed 24. All five cold release probes, loopback HTTPS, the
graphics checks and the warm Observatory visit passed.

| Browser  | Original job | Longest initial group | Longest weighted group |
| -------- | -----------: | --------------------: | ---------------------: |
| Chromium |      16m 21s |                7m 29s |                10m 39s |
| Chrome   |      17m 23s |               18m 11s |                14m 36s |
| WebKit   |      20m 14s |                7m 23s |                 7m 23s |

All twelve groups passed. Only groups two and three changed. All six
changed groups passed on fresh forks. The initial Chrome group three ran
on a host with heavy CPU contention. It passed again in 8m 44s on a fresh
fork with the same command and in 9m 02s with one worker. Keep two Chrome
workers and judge the elapsed-time target on the actual GitHub workflow.

## Reproduction

See [CONTRIBUTING.md](../../../CONTRIBUTING.md) for the build, database
and browser commands. Compare the output of `pnpm exec playwright test --list`
with the combined lists for each workflow project and shard, using
`TGU_SCREEN_MATRIX=1` for the expanded cases and `PWTEST_SHARD_WEIGHTS=4:5:3:4`
for each shard. Ignore source line numbers and sort without removing
duplicates. Keep the original Playwright worker limits, zero retries and
failure traces.

For Vitest, use `pnpm exec vitest list --no-staticParse --json` with each
job's environment to expand the parameterized cases. Compare the file and
test name, retaining repeated names and accounting for the renamed test
of the locked build in `tests/ci/verify.test.ts`. Only count a case from
the PostgreSQL pass if the in-memory run didn't already include it.

The lead used Boat sandbox `bx_tky2dd98` and isolated forks of the same
stopped snapshot for the browser runs. Boat timings use preinstalled
browsers. The GitHub comparison includes fresh runner setup and queueing.
