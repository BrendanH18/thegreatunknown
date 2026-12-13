TASK: Record the accepted milestone and actual CI evidence
BRANCH: feat/ops/m0-close
WORKTREE: ~/thegreatunknown
RUN ON: tgu-perf (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: PLAN.md, PROGRESS.md, ops/SANDBOXES.md, reviews/LOG.md, reviews/QUEUE.md, reviews/requests/M001.md, tasks/ops/m0-close.md, tasks/ops/m0-close/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — No contract or implementation changes.
CONTEXT: F012 and M0 approved for unchanged ff5ad42.
DEFINITION OF DONE:
  - Record SHA and the four screenshots, public origin, CI results and next milestone. Check the exact approved base and rerun the suites.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/ops/m0-close/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
