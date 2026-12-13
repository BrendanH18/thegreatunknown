TASK: Add stable time-stamped dual ephemeris trees and orbital frame transitions.
BRANCH: feat/w4/ephemeris
WORKTREE: ~/tgu-worktrees/w4
RUN ON: tgu-run-w4 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/physics/, adjacent tests, tasks/w4/ephemeris/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — Ephemeris, GravitySource, Body, StarSystem and W4 propagate
CONTEXT: Sol first. Export createEphemeris from src/physics/ephemeris.ts for M1. W4 stepper will re-export it via the index. Keep predictions and presentation independent from simulation.
DEFINITION OF DONE:
  - Validate unique IDs, root and parent references, radii, orbital data and mass parameters. Reject cycles without hanging. Parent plus child mu for relative motion, parent-relative ecliptic axes, infinite root SOI.
  - Measure CPU cost and allocations for a full Sol-sized fixture. Test rotating poles, reversibility, nested Moon velocity, disjoint presentation state and unknown IDs.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w4/ephemeris/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
