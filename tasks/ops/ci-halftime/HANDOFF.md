# Faster Checks

The target is half the elapsed time of the previous Checks workflow on
standard GitHub-hosted runners, including setup and the final `verify`
job. The comparison starts at `04dbae38`. The [baseline run](https://github.com/BrendanH18/thegreatunknown/actions/runs/51105302508)
uses the original workflow on the same feature branch.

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
- The normal unit pass includes the packaged Earth tables and both
  extended Moon transfer sweeps. A second pass uses PostgreSQL 16 for
  the save and archive suites. Two clients upload different flights
  against one parent before either can publish. Only one becomes
  readable, and retrying that request avoids another upload.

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
