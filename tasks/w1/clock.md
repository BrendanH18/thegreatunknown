TASK: Implement the simulation clock, safe frame transforms and reproducible randomness.
BRANCH: feat/w1/clock
WORKTREE: ~/tgu-worktrees/w1
RUN ON: tgu-run-w1 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/core/ except contracts, colocated tests, tasks/w1/clock/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — createLoop, relativeState, bodyRotation and createRandom per W1 public exports
CONTEXT: M1. Implement shared bodyRotation and frame offsets. W2 owns the private 1 km GPU rebase. W10 supplies root tooling.
DEFINITION OF DONE:
  - 60 Hz schedule with monotonic input, interpolation, robust start/stop, bounded catchup, resume/visibility and callback errors tested. No steady-state allocation.
  - Implement lowest-common-ancestor translation and velocity, disconnected/cycle rejection and nested local precision. Include independent pole and prime meridian oracles. Include deterministic 10 m to 1 AU and return stress tests.
  - Use one documented stateful uint32 PRNG, independently derived forks, published or independent golden vectors, no Math.random. Loop.stats exposes timing. The generator is a value helper.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w1/clock/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
