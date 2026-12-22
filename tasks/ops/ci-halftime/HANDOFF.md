# Faster Checks

The target is half the elapsed time of the previous Checks workflow on
standard GitHub-hosted runners, including setup and the final `verify`
job. The comparison starts at `04dbae38`. The [first baseline attempt](https://github.com/BrendanH18/thegreatunknown/actions/runs/51105302508/attempts/1)
on the same branch ended after 35m 26s. Chromium reached its job limit
and the final gate failed. A [second attempt](https://github.com/BrendanH18/thegreatunknown/actions/runs/51105302508/attempts/2)
failed its WebKit release measurement. Both are excluded from successful
timings.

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

In the [first parallel run](https://github.com/BrendanH18/thegreatunknown/actions/runs/51113430683)
all twelve groups passed. The Chrome tests took 3m 23s in group two
and 11m 26s in group three. Playwright grouped files by test count,
putting several long landings and missions in the same group.
The pinned runner reads `PWTEST_SHARD_WEIGHTS=4:5:3:4` to shift the
journal, jump and landing control files into group two. This is an
internal Playwright setting. Recheck the distribution on upgrades.
Ignoring the setting falls back to ordinary sharding with full coverage.

## Browser setup

One [Chrome job](https://github.com/BrendanH18/thegreatunknown/actions/runs/51015011875/job/157500506216)
spent 13 minutes fetching 21 MB from the Azure mirror and reached the
35-minute timeout. On GitHub-hosted runners with both entries, the
installer now prefers the existing main Ubuntu archive and retains Azure
for fallback. The same package signatures, browser versions and retry
rules apply. An isolated apt check on Boat verified the signed Noble
index and downloaded `fonts-freefont-ttf` through the main archive.

## Coverage

- The full Playwright inventory grew from 787 to 844 entries, including
  the controls, planner and device checks. Comparing project, file, suite
  and title found all 787 original cases exactly once. Of the 57 additions,
  one uses a Chromium-only protocol and skips in Firefox.
- The original Vitest run exercised 2,584 cases. The expanded run exercises
  2,609, and the PostgreSQL pass adds the deletion test that requires
  a real database. The remaining 36 PostgreSQL cases repeat scenarios
  against a different storage implementation. This adds 26 cases overall,
  including 11 lunar trajectories, one Earth data check, three database
  cases, two timing tests and nine tests of the workflow and installer.
- The original Playwright list has 671 cases. Comparing sorted project,
  file and test names preserved every case. With the full display matrix
  the twelve browser groups and the HTTP project together collect exactly
  the same 683 entries as one unsharded run.
- The expanded display checks account for the live renderer's 10 MiB
  handoff and 2 MiB shadow reservations. They verify both canvas dimensions,
  the resolution announced by Settings and the saved preference after resize.
- Firefox joins Chromium and WebKit for 43 control cases. It uses a
  390 × 844 touch viewport for the input suite. The simultaneous-contact
  test uses the Chromium DevTools Protocol and runs in Chromium only.
  Scoping Resume sound to Settings prevents a hidden cockpit button from
  intercepting the test as the dialog opens.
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
  check diagnostics. The original hosted failure remains unexplained.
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

The lead used Boat sandbox `bx_tky2dd98` and isolated forks of the same
stopped snapshot for the browser runs. Boat timings use preinstalled
browsers. The GitHub comparison includes fresh runner setup and queueing.
