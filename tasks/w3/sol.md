TASK: Deliver the real Solar System data set and validator.
BRANCH: feat/w3/sol
WORKTREE: ~/tgu-worktrees/w3
RUN ON: tgu-run-w3 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/universe/sol*, src/universe/index.ts, src/universe/data/, adjacent tests, tasks/w3/sol/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — solarSystem(): StarSystem, Elements and Body
CONTEXT: M2. Use total parent and satellite GM for the relative period. JPL SSD and NASA provide sources. Read DECISIONS.md, cite each dataset in a provenance file for integration into CREDITS.md. Reserve sun, earth, moon. Include parentless sun and belt per A003. W4 consumes this with physical gravitational parameters.
DEFINITION OF DONE:
  - Sun, all eight planets, Pluto, major moons including Luna, both Martian moons, Galileans, major Saturnian and Uranian moons, Triton and Charon. Include accurate radii, masses, mu, signed rotation, pole, prime meridian, atmosphere, rings, composition and temperature with units and stated epoch.
  - Use credible J2000 orbital elements and correct orientation transforms, noting approximations, Earth-Moon and Pluto-Charon barycentres. Include independent tests for periods, gravity, escape, valid hierarchy and physical ranges. Return stable order with parents first.
  - Limit this unit to Sol, no stubs exported as working galaxy. Report any needed contract changes immediately.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w3/sol/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
