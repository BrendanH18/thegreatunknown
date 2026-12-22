# Faster Checks

The target is half the elapsed time of the previous Checks workflow on
standard GitHub-hosted runners, including setup and the final `verify`
job. The comparison starts at `04dbae38`. The [first baseline attempt](https://github.com/BrendanH18/thegreatunknown/actions/runs/51105302508/attempts/1)
on the same branch ended after 35m 26s. Chromium reached its job limit
and the final gate failed. This is excluded from successful timings.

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

- The original Playwright list has 671 cases. Comparing sorted project,
  file and test names preserved every case. With the full display matrix
  the twelve browser groups and the HTTP project together collect exactly
  the same 683 entries as one unsharded run.
- The expanded display checks account for the live renderer's 10 MiB
  handoff and 2 MiB shadow reservations. They verify both canvas dimensions,
  the resolution announced by Settings and the saved preference after resize.
- Firefox joins Chromium and WebKit for 42 control cases. It uses a
  390 × 844 touch viewport for the input suite. The simultaneous-contact
  test uses the Chromium DevTools Protocol and runs in Chromium only.
  Scoping Resume sound to Settings prevents a hidden cockpit button from
  intercepting the test as the dialog opens.
- In the [first hosted Firefox job](https://github.com/BrendanH18/thegreatunknown/actions/runs/51113430683/job/157839597146),
  the audio context stayed in the starting phase. Disconnecting the
  sound server reproduced this on Boat. A PulseAudio null sink gives
  Firefox a clock and an output on a headless runner. The tests still
  require a user gesture, running audio, a real signal and a working mute.
- [All four Firefox sound cases passed](https://github.com/BrendanH18/thegreatunknown/actions/runs/51116244589/job/157849573445)
  on the next run. The first Escape case saw the startup recovery screen
  before pressing a key. Its screenshot and error context did not identify
  the cause. Ten new Firefox launches with empty caches passed on Boat.
  The input suite now retains a trace on failure, including console and
  network events. No retries were added.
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
Across three browsers the five control suites passed 124 cases, with two
expected skips. The planner passed eight, and the Firefox and Edge device checks
passed 24. All five cold release probes, loopback HTTPS, the graphics
checks and the warm Observatory visit passed.

| Browser | Original job | Longest of four groups |
| --- | ---: | ---: |
| Chromium | 16m 21s | 7m 29s |
| Chrome | 17m 23s | 18m 11s |
| WebKit | 20m 14s | 7m 23s |

All twelve groups passed. Chrome's third group ran on a host with heavy
CPU contention. It passed again in 8m 44s on a fresh fork with the same
command and in 9m 02s with one worker. Keep two Chrome workers and judge
the elapsed-time target on the actual GitHub workflow.

## Reproduction

See [CONTRIBUTING.md](../../../CONTRIBUTING.md) for the build, database
and browser commands. Compare the output of `pnpm exec playwright test --list`
with the combined lists for each workflow project and shard, using
`TGU_SCREEN_MATRIX=1` for the expanded cases. Ignore source line numbers
and sort without removing duplicates. Keep the original Playwright
worker limits, zero retries and failure traces.

The lead used Boat sandbox `bx_tky2dd98` and isolated forks of the same
stopped snapshot for the browser runs. Boat timings use preinstalled
browsers. The GitHub comparison includes fresh runner setup and queueing.
