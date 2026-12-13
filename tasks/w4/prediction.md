TASK: Generate map-ready patched conics through multiple timed burns and SOI changes.
BRANCH: feat/w4/prediction
WORKTREE: ~/tgu-worktrees/w4
RUN ON: tgu-run-w4 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/physics/, adjacent tests, tasks/w4/prediction/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — A006 createDynamics, Dynamics.predict, Trajectory, Burn, PathPoint
CONTEXT: Use staged OrbitStepper with independent map tree. Supply useful time horizons even for unbound paths and a real Earth to Moon transfer.
DEFINITION OF DONE:
  - Generate bounded time and spatial sampling with paired SOI vertices, closest approach refinement, surface termination, prograde normal and radial burns. Record the reason for truncation if a finite horizon is reached. Avoid effects on simulation even on error.
  - Test multiple nodes, hyperbola, SOI boundaries, sampling density, closest markers, chronological validation, plane changes and state preservation. Include a reproducible Earth–Moon transfer example that uses no teleports, compare with full gravity and describe deviations.
  - Measure end-to-end path cost and memory for typical lunar routes. Provide options for cancellation or incremental integration if a synchronous query exceeds budget.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w4/prediction/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
