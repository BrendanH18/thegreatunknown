TASK: Ship an opt-in hosted device test at /?selftest with local results export.
BRANCH: feat/w10/device
WORKTREE: ~/tgu-worktrees/w10
RUN ON: tgu-run-w10 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: tests/perf/, tests/e2e/device*, tools/perf/, src/diagnostics/, adjacent tests, tasks/w10/device/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — consume the borrowed session and FrameSample counters through the read-only self-test adapter, see tasks/w10/MEASUREMENTS.md
CONTEXT: Await detailed interface approval before dependent implementation. Explicit owner choice for M8. No installs or CLI commands on the Mac, iPhone or iPad. The owner opens the Boat URL. No telemetry service or persistent storage. Export only on request.
DEFINITION OF DONE:
  - Render a comprehensible device-specific checklist and explicit start, progress, abort and local download/share actions. Show settings, actual backing resolution, measured refresh and test duration. Respect Safari user activation for save/share and resume.
  - Measure on the real game. Include cold first-interactive and transfer bytes, repeated 1440p High plus native/Low paths, frame and sim/render quantiles, GPU query availability and disjoint handling, LOD boundary hitches and ten-minute heap samples. Unsupported or interrupted measurements remain unknown, never pass. No UA-based assertions about physical hardware.
  - Export versioned JSON with build SHA, browser family/version, test parameters, validity flags and aggregate numbers. No device IDs, private information, saves or automatic upload. Test export, re-import validation, mobile handling, interrupted runs and missing probes in Chromium, Firefox, Edge, Chrome and WebKit.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w10/device/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
