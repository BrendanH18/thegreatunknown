TASK: Prepare flight dynamics, planetary materials and isolated test replay boundaries.
BRANCH: feat/ops/navigation
WORKTREE: ~/thegreatunknown
RUN ON: tgu-perf (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/core/contracts, tests/types/navigation.browser.ts, INTERFACES.md, DECISIONS.md, tasks/w4/stepper.md, tasks/w6/pilot.md (migration requirement only), tasks/w4/ephemeris.md, tasks/w4/prediction.md, tasks/w5/worlds.md, tasks/w10/MEASUREMENTS.md and reviews/, tasks/ops/navigation.md, tasks/ops/navigation/HANDOFF.md
MUST NOT TOUCH: all other paths, especially other workers’ implementation files
INTERFACES: INTERFACES.md and src/core/contracts/ — OrbitStepper, Dynamics and DeviceAction
CONTEXT: A003 review follow-ups before numerical integration and diagnostic wiring.
DEFINITION OF DONE:
  - Maintain assignability of Dynamics as an OrbitStepper. Do not introduce runtime code or change existing delivered exports. Review planned handoffs and reproduce all tests.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/ops/navigation/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
