TASK: Implement fail-closed local measurement aggregation before the hosted self-test UI.
BRANCH: feat/w10/metrics
WORKTREE: ~/tgu-worktrees/w10
RUN ON: tgu-run-w10 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/diagnostics/metrics*, src/diagnostics/report*, tests/perf/metrics*, tasks/w10/metrics/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — FrameSample, DeviceAdapter, Scenario and the fixed criteria in tasks/w10/MEASUREMENTS.md
CONTEXT: Part 1 of tasks/w10/device.md. No UI, network, telemetry or player persistence. Provide library to integrate in W10 device. Require the exact SHA and scenario version for any score.
DEFINITION OF DONE:
  - Bound memory and avoid frame allocations. Account actual frames, repeated intervals, CPU p95, delayed GPU timestamps, invalidation, 10 minute heap trend, terrain crossings, startup and unavailable probes. Missing evidence is never a pass.
  - Keep JSON bounded with a known schema. Sanitize imports. Record attested device category separately from the browser. Reject mismatched builds, unknown versions and malformed or truncated reports.
  - Synthetic time-series tests cover nominal 59.94 Hz, exact target, stutters, wrong dimensions, disjoint, missing frames, interrupted workload, browser matrix and corrupt imports. Describe measurement limitations.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w10/metrics/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
