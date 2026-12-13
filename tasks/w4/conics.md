TASK: Build analytic double-precision two-body propagation and osculating orbit diagnostics.
BRANCH: feat/w4/conics
WORKTREE: ~/tgu-worktrees/w4
RUN ON: tgu-run-w4 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/physics/, colocated tests, tasks/w4/conics/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — propagate(orbit, mu, time, out), describe(state, mu, out) per W4
CONTEXT: M1/M2 foundation. Use parent plus child GM for relative orbital periods. No numerical ship dynamics until a follow-up. Use parent-relative ecliptic axes and document domains.
DEFINITION OF DONE:
  - Robust elliptic, parabolic and hyperbolic solvers. Validate invalid inputs. Cover eccentricities approaching 1 from either direction, backwards/long propagation and angular orientation.
  - Test against independently known Cartesian states, Earth and lunar periods, conservation of energy and angular momentum. Check no hot-path allocation. Include precision and timing results.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w4/conics/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
