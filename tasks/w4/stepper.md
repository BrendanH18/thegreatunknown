TASK: Advance a ship under numerical gravity with explicit warp and encounter handling.
BRANCH: feat/w4/stepper
WORKTREE: ~/tgu-worktrees/w4
RUN ON: tgu-run-w4 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/physics/, adjacent tests, tasks/w4/stepper/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — A006 createOrbitStepper, OrbitStepper, StepResult and createEphemeris
CONTEXT: Use the reviewed W1 and W4 maths. Two steps may be separately reviewed if needed. M2. A separate card implements prediction.
DEFINITION OF DONE:
  - Implement stable numerical integration with local acceleration, primary plus the differential gravity of every other massive body once in system order, adaptive accuracy and an explicit rails switch. Support hyperbolic, parabolic and elliptic coasting. Coasting at 100,000× must be efficient and end at the earliest significant encounter. Reject invalid inputs.
  - Retain all forces when allowRails=false. Apply the propulsion accelerationAt trial by elapsed time without charging fuel or rotating the ship. Conserve translation across SOI. Protect atmosphere, approach, surface and thrust boundaries, including a full pass through a sphere inside one trial. Ground height comes from the supplied surface after rotating direction into body axes.
  - Split trials at a finite Propulsion.cutoffSeconds. Preserve fuel ownership in W6. W4 validates the boundary before mutating state. Exercise mid-step cutoff, discontinuity at a stage or endpoint, zero with inactive profile, invalid values, Infinity and omission. Check integrated impulse and post-cutoff coasting against an independent reference.
  - Regression tests include a circular orbit numerically at 1,000× for 100 orbits, max relative energy drift <0.01%, forward comparison with the analytic oracle, thrust, nested press-through, grazing, no repeated zero seconds, drop from 100,000× and pose continuity. Record timing and allocation evidence for all 33 Sol bodies. Re-export createEphemeris from the index.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w4/stepper/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
