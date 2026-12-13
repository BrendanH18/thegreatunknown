TASK: Close the M0 CI graphics gap and verify the newly registered project on Boat
BRANCH: feat/ops/ci-graphics
WORKTREE: ~/thegreatunknown
RUN ON: tgu-perf (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: tests/e2e/isolation.spec.ts, tests/e2e/notices.spec.ts, src/render/probe.mjs, .github/workflows/checks.yml, tests/host-https.ts, PROGRESS.md, ops/SANDBOXES.md, reviews/, tasks/ops/ci-graphics.md, tasks/ops/ci-graphics/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — F011 unchanged production renderer, host and isolated browser fixture
CONTEXT: Taken from the W10 flight-host branch at 3025578 without flight assets or W10's new production service. M000 required a real healthy backend, pixel and lifecycle checks in CI.
DEFINITION OF DONE:
  - Verify the current main and the strengthened candidate on Boat Actions and directly in tgu-perf. Save timings and the checks link. Confirm that pixel probes, license validation, disruption, resume and TLS checks all run.
  - Independently repeat the M0 acceptance check after runner registration. Compare hosted bytes with this candidate. Do not count CI as passing until the successful outcome is visible on GitHub.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/ops/ci-graphics/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
