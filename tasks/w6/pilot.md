TASK: Implement telemetry, propulsion and attitude dynamics for a physical explorer.
BRANCH: feat/w6/pilot
WORKTREE: ~/tgu-worktrees/w6
RUN ON: tgu-run-w6 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/ship/, colocated tests, tasks/w6/pilot/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — createShip, createPilot, Pilot, Ship and Controls
CONTEXT: Await detailed interface approval before dependent implementation. M3. Test engine levels via Pilot.plan. +Y up, −Z forward. Defaults should support an Earth parking orbit to Luna with margin and enforce mass conservation. Document human-scale dry mass, fuel, Isp, thrust, RCS arm and inertias. No hidden assists.
DEFINITION OF DONE:
  - Newtonian six-axis action, body torque and angular inertia, finite RCS, normalized quaternion update, one shared propellant pool with distinct main and RCS Isp. Produce a pure time-dependent acceleration profile. Commit fuel only for the accepted interval, no double integration.
  - Explicit damp, prograde, retrograde and target hold with stable near-alignment, antiparallel and zero vectors. Reject invalid dt or control extremes safely. Read out ideal delta-v. Implement Pilot.refresh for explicit propellant or engine-level changes.
  - A006 migration for the follow-up cutoff card. Expose the frozen shared-pool exhaustion time from Pilot.plan as Propulsion.cutoffSeconds before integrating with W4. An empty pool is inactive with zero cutoff. A non-depleting profile may use positive Infinity. Zero all acceleration components at and after exhaustion. The first A003 pilot may retain its private cutoff until that follow-up.
  - Test analytic delta-v, empty tank, partial burn, mass/impulse, free rotation, assists, signed axes and long run norm stability.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w6/pilot/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
